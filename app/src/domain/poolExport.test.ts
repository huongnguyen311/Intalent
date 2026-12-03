import { describe, expect, it } from 'vitest';
import { buildSeed } from '../data/seed';
import { translate } from '../i18n/translate';
import { toCsv } from './csv';
import { poolCsvFileName, poolCsvRows } from './poolExport';
import type { TKey } from '../i18n/en';

const seed = buildSeed();
const ctx = (lang: 'en' | 'vi', withPii = false) => ({
  withPii, users: seed.users, jobs: seed.jobs, active: new Map(), t: (k: TKey) => translate(lang, k),
});

describe('pool CSV export', () => {
  const base = seed.candidates[0];
  // 23:30 local on 3 Nov: the column is the local day, not the UTC one.
  const c = { ...base, createdAt: new Date(2026, 10, 3, 23, 30).toISOString(), source: 'LinkedIn' };

  it('adds the added-to-pool day (yyyy-MM-dd, local) and the source', () => {
    const [row] = poolCsvRows([c], ctx('en'));
    expect(row['Added to pool']).toBe('2026-11-03');
    expect(row.Source).toBe('LinkedIn');
  });

  it('labels the headers in the UI language', () => {
    const [row] = poolCsvRows([c], ctx('vi'));
    expect(row['Ngày vào Pool']).toBe('2026-11-03');
    expect(row['Nguồn']).toBe('LinkedIn');
    expect(toCsv([row]).split('\r\n')[0]).toContain('Ngày vào Pool,Nguồn');
  });

  it('includes email and phone only when PII export is allowed', () => {
    expect(Object.keys(poolCsvRows([c], ctx('en'))[0])).not.toContain('Email');
    const [row] = poolCsvRows([c], ctx('en', true));
    expect(row.Email).toBe(c.email);
    expect(row.Phone).toBe(c.phone);
  });
});

describe('pool CSV dates and file name', () => {
  it('writes "CV updated" as yyyy-MM-dd (local day), like "Added to pool"', () => {
    const c = { ...seed.candidates[0], createdAt: new Date(2026, 10, 3, 23, 30).toISOString(), cvVersions: [{ id: 'v', fileName: 'a.pdf', at: new Date(2026, 10, 20, 23, 30).toISOString(), by: 'u' }] };
    const [row] = poolCsvRows([c], ctx('en'));
    expect(row['CV updated']).toBe('2026-11-20');
    expect(row['Added to pool']).toBe('2026-11-03');
  });

  it('names the file after the date range when one is set', () => {
    expect(poolCsvFileName()).toBe('ung-vien.csv');
    expect(poolCsvFileName('2026-11-01', '2026-11-30')).toBe('ung-vien_2026-11-01_2026-11-30.csv');
    expect(poolCsvFileName('2026-11-01')).toBe('ung-vien_from-2026-11-01.csv');
    expect(poolCsvFileName(undefined, '2026-11-30')).toBe('ung-vien_to-2026-11-30.csv');
  });
});
