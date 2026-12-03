import { beforeEach, describe, expect, it } from 'vitest';
import { buildSeed, mulberry32 } from '../data/seed';
import { useStore } from '../store/store';
import {
  MIN_CV_BYTES,
  ULTRA_LIMITS,
  UPLOAD_LIMITS,
  checkCvReadable,
  isReadableCv,
  nameFromFileName,
  parseCvFile,
  validateFiles,
} from './parseCv';

const MB = 1024 * 1024;
const f = (name: string, size = 1000) => ({ name, size });

beforeEach(() => useStore.setState(buildSeed()));

describe('validateFiles', () => {
  it('rejects files over 5MB and wrong types', () => {
    const { accepted, rejected } = validateFiles(
      [f('a.pdf'), f('big.pdf', 5 * MB + 1), f('exactly.docx', 5 * MB), f('pic.png'), f('notes.txt'), f('NOEXT')],
      UPLOAD_LIMITS,
    );
    expect(accepted.map((x) => x.name)).toEqual(['a.pdf', 'exactly.docx', 'notes.txt']);
    expect(rejected.map((r) => [r.file.name, r.reason])).toEqual([
      ['big.pdf', 'size'],
      ['pic.png', 'type'],
      ['NOEXT', 'type'],
    ]);
  });

  it('invalid files do not use up the batch limit', () => {
    const files = [f('big.pdf', 6 * 1024 * 1024), f('bad.exe'), ...Array.from({ length: 10 }, (_, i) => f(`cv${i}.pdf`))];
    const { accepted, rejected } = validateFiles(files, UPLOAD_LIMITS);
    expect(accepted).toHaveLength(10);
    expect(rejected.map((r) => r.reason)).toEqual(['size', 'type']);
  });

  it('Bulk (Ultra) takes the same file types as Standard, TXT included', () => {
    expect(ULTRA_LIMITS.extensions).toEqual(UPLOAD_LIMITS.extensions);
    expect(validateFiles([f('a.txt')], ULTRA_LIMITS).accepted).toHaveLength(1);
    expect(validateFiles([f('a.png')], ULTRA_LIMITS).rejected[0].reason).toBe('type');
  });

  it('batch over 10 files rejects extras', () => {
    const files = Array.from({ length: 12 }, (_, i) => f(`cv${i}.pdf`));
    const { accepted, rejected } = validateFiles(files, UPLOAD_LIMITS);
    expect(accepted).toHaveLength(10);
    expect(rejected.map((r) => [r.file.name, r.reason])).toEqual([
      ['cv10.pdf', 'batch'],
      ['cv11.pdf', 'batch'],
    ]);
    expect(validateFiles(files, ULTRA_LIMITS).rejected).toHaveLength(0);
  });
});

describe('parseCvFile', () => {
  it('derives the name from the file name and fills fictional fields', () => {
    const r = parseCvFile(f('Nguyen_Van_A_CV.pdf'), mulberry32(1));
    expect(r.name).toBe('Nguyen Van A');
    expect(r.email).toBe('a.nguyen@example.com');
    expect(r.skills!.length).toBeGreaterThanOrEqual(3);
    expect(r.seniority).toBeTruthy();
    expect(r.english).toBeTruthy();
  });

  it('falls back to a generated name and is deterministic per rng', () => {
    const a = parseCvFile(f('12345.pdf'), mulberry32(7));
    expect(a.name.split(' ')).toHaveLength(3);
    expect(a.email).toMatch(/@example\.com$/);
    expect(parseCvFile(f('12345.pdf'), mulberry32(7))).toEqual(a);
  });

  it('parsed duplicate merges instead of creating', () => {
    const fileFor = (name: string) => f(`${name.replace(/ /g, '_')}_CV.pdf`);
    const existing = useStore
      .getState()
      .candidates.find((c) => parseCvFile(fileFor(c.name), mulberry32(1)).email === c.email)!;
    expect(existing).toBeDefined();
    const before = useStore.getState().candidates.length;
    const input = parseCvFile(fileFor(existing.name), mulberry32(2));
    const res = useStore.getState().upsertCandidate(input, { source: 'CV Upload', by: 'u-admin' });
    expect(res.created).toBe(false);
    expect(res.candidate.id).toBe(existing.id);
    expect(useStore.getState().candidates).toHaveLength(before);
    expect(res.candidate.source).toBe(existing.source);
  });
});

describe('isReadableCv / checkCvReadable', () => {
  const bytes = (s: string) => new TextEncoder().encode(s);
  const pdf = `%PDF-1.7\n${'x'.repeat(200)}`;
  const docx = `PK\x03\x04${'x'.repeat(200)}`;

  it('accepts a PDF with a %PDF- header and a DOCX with a zip header', () => {
    expect(isReadableCv('a.pdf', 4000, bytes(pdf.slice(0, 8)))).toBe(true);
    expect(isReadableCv('a.docx', 4000, bytes(docx.slice(0, 8)))).toBe(true);
  });

  it('rejects garbage content, a PDF named .docx and vice versa', () => {
    expect(isReadableCv('a.pdf', 4000, bytes('garbage!'))).toBe(false);
    expect(isReadableCv('a.docx', 4000, bytes('garbage!'))).toBe(false);
    expect(isReadableCv('a.docx', 4000, bytes(pdf.slice(0, 8)))).toBe(false);
    expect(isReadableCv('a.pdf', 4000, bytes(docx.slice(0, 8)))).toBe(false);
  });

  it('rejects tiny PDF/DOCX files even with a valid header', () => {
    expect(isReadableCv('a.pdf', 16, bytes('%PDF-1.4'))).toBe(false);
    expect(isReadableCv('a.pdf', MIN_CV_BYTES - 1, bytes('%PDF-1.4'))).toBe(false);
    expect(isReadableCv('a.pdf', MIN_CV_BYTES, bytes('%PDF-1.4'))).toBe(true);
  });

  it('needs real text in a TXT: empty, whitespace, binary and too short fail', () => {
    expect(isReadableCv('a.txt', 0, bytes(''))).toBe(false);
    expect(isReadableCv('a.txt', 40, bytes(' \n\t '.repeat(10)))).toBe(false);
    expect(isReadableCv('a.txt', 10, bytes('Nguyen Van'))).toBe(false);
    expect(isReadableCv('a.txt', 4, new Uint8Array([0xff, 0xfe, 0x00, 0x41]))).toBe(false);
    expect(isReadableCv('a.txt', 60, bytes('Nguyễn Văn A, Kỹ sư Frontend, React và TypeScript.'))).toBe(true);
  });

  it('reads real Files; plain { name, size } objects count as readable', async () => {
    expect(await checkCvReadable(new File([pdf], 'ok.pdf'))).toBe(true);
    expect(await checkCvReadable(new File(['0123456789abcdef'], 'Doan_Van_Hong_corrupt.pdf'))).toBe(false);
    expect(await checkCvReadable(new File([docx], 'ok.docx'))).toBe(true);
    expect(await checkCvReadable(new File([''], 'empty.txt'))).toBe(false);
    expect(await checkCvReadable(f('demo.pdf'))).toBe(true);
  });
});

describe('nameFromFileName', () => {
  it('drops noise words and copy counters', () => {
    expect(nameFromFileName('Doan_Van_Hong_corrupt.pdf')).toBe('Doan Van Hong');
    expect(nameFromFileName('Nguyen Van A - CV final (1).pdf')).toBe('Nguyen Van A');
    expect(nameFromFileName('Copy of Le_Thi_B_resume.docx')).toBe('Le Thi B');
  });
});
