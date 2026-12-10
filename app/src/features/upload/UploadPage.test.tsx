import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed, mulberry32 } from '../../data/seed';
import { parseCvFile } from '../../domain/parseCv';
import { useStore } from '../../store/store';
import { UltraUploadPage } from './UltraUploadPage';
import { UploadPage } from './UploadPage';
import { AppRoutes } from '../../routes';

vi.mock('../../components/Toast', () => ({
  toast: vi.fn(),
  Toaster: () => null,
}));

const MB = 1024 * 1024;
/** Body that passes the content check for the file's type (real header bytes, or enough text for a TXT). */
const body = (name: string) => {
  if (name.endsWith('.pdf')) return `%PDF-1.4\n${'x'.repeat(200)}`;
  if (name.endsWith('.docx')) return `PK\x03\x04${'x'.repeat(200)}`;
  if (name.endsWith('.txt')) return 'Nguyen Van A, Senior Frontend Engineer, React and TypeScript.';
  return 'x';
};
const mk = (name: string, size = 1000, content = body(name)) => {
  const file = new File([content], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

/** Renders the page; real sessions open on an empty queue. */
const renderPage = (ui: JSX.Element) => render(<MemoryRouter>{ui}</MemoryRouter>);
/** Renders the page and loads the sample queue from the empty state's "Show an example queue" link. */
const renderShowcase = (ui: JSX.Element) => {
  const r = renderPage(ui);
  fireEvent.click(screen.getByRole('button', { name: 'Show an example queue' }));
  return r;
};
const pick = (container: HTMLElement, files: File[]) => {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files } });
};
/** Async so the file content checks (microtasks) settle between parse ticks. */
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Confirms the Merge dialog (merging is irreversible, so the row's Merge only opens it). */
const confirmMerge = () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Merge' }));

beforeEach(() => {
  vi.useFakeTimers();
  useStore.setState(buildSeed());
  // The latest upload report is kept per session; every test starts from a fresh session.
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  window.history.pushState({}, '', '/');
});

describe('UploadPage', () => {
  it('renders the empty queue like the mockup', () => {
    renderPage(<UploadPage />);
    // Outside fixture mode the title and subtitle live in the page header only (no repeated in-page heading).
    expect(screen.queryByText('Upload Resumes')).toBeNull();
    // The app header shows the page title only; descriptions under it are hidden outside the mockup fixture.
    expect(screen.queryByText('Batch ingestion for candidate pool')).toBeNull();
    expect(screen.getByText('Max 5MB per file • Max 10 files/batch')).toBeInTheDocument();
    expect(screen.getByText('No files in queue')).toBeInTheDocument();
  });

  it('rejects files over 5MB and wrong types with a reason', async () => {
    const { container } = renderPage(<UploadPage />);
    const before = useStore.getState().candidates.length;
    pick(container, [mk('big.pdf', 5 * MB + 1), mk('pic.png')]);
    expect(screen.getByText('File exceeds 5 MB')).toBeInTheDocument();
    expect(screen.getByText('Unsupported file type')).toBeInTheDocument();
    await advance(10_000);
    expect(useStore.getState().candidates).toHaveLength(before);
  });

  it('batch over 10 files rejects extras', async () => {
    const { container } = renderPage(<UploadPage />);
    pick(
      container,
      Array.from({ length: 12 }, (_, i) => mk(`Tran_Van_Cv${String.fromCharCode(97 + i)}.pdf`)),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Upload the first 10 only' }));
    expect(screen.getAllByText('Batch limit exceeded (max 10 files)')).toHaveLength(2);
    await advance(60_000);
    expect(screen.getAllByText('Added to Talent Pool')).toHaveLength(10);
  });

  it('creates a candidate for a new file, attributed to CV Upload', async () => {
    const { container } = renderPage(<UploadPage />);
    const before = useStore.getState().candidates.length;
    pick(container, [mk('Zzz_Qqq_Xx_CV.pdf')]);
    await advance(120);
    expect(screen.getByText('Parsing…')).toBeInTheDocument();
    await advance(5_000);
    const s = useStore.getState();
    expect(s.candidates).toHaveLength(before + 1);
    const created = s.candidates.find((c) => c.name === 'Zzz Qqq Xx')!;
    expect(created.source).toBe('CV Upload');
    expect(created.email).toMatch(/@example\.com$/);
    expect(screen.getByText('Added to Talent Pool')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View profile' })).toHaveAttribute('href', `/candidates/${created.id}`);
  });

  it('a parsed duplicate waits for HR to merge it', async () => {
    const fileFor = (name: string) => `${name.replace(/ /g, '_')}_CV.pdf`;
    const existing = useStore.getState().candidates.find((c) => parseCvFile({ name: fileFor(c.name), size: 1 }, mulberry32(1)).email === c.email)!;
    const { container } = renderPage(<UploadPage />);
    const before = useStore.getState().candidates.length;
    const merges = () => useStore.getState().activities.filter((a) => a.type === 'candidate_merged').length;
    const mergedBefore = merges();
    pick(container, [mk(fileFor(existing.name))]);
    await advance(5_000);
    // The row says what matched, so HR knows why it waits for them.
    expect(screen.getByText(`Possible duplicate of ${existing.name} (same email)`)).toBeInTheDocument();
    expect(merges()).toBe(mergedBefore);
    // Merge asks first; Cancel keeps the row waiting and writes nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
    const dialog = screen.getByRole('dialog', { name: 'Merge into an existing profile?' });
    expect(dialog).toHaveTextContent(`Merge ${fileFor(existing.name)} into ${existing.name}'s profile? They have the same email address.`);
    expect(dialog).toHaveTextContent('The new CV is added as the profile\'s latest CV version.');
    expect(within(dialog).getByRole('link', { name: new RegExp(`View ${existing.name}'s profile`) })).toHaveAttribute('href', `/candidates/${existing.id}`);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(merges()).toBe(mergedBefore);
    expect(screen.getByText(`Possible duplicate of ${existing.name} (same email)`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
    confirmMerge();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(useStore.getState().candidates).toHaveLength(before);
    expect(screen.getByText('Merged into existing profile')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View profile' })).toHaveAttribute('href', `/candidates/${existing.id}`);
    expect(useStore.getState().activities.slice(-1)[0]?.type).toBe('candidate_merged');
  });

  it('a skipped duplicate leaves the existing profile untouched', async () => {
    const fileFor = (name: string) => `${name.replace(/ /g, '_')}_CV.pdf`;
    const existing = useStore.getState().candidates.find((c) => parseCvFile({ name: fileFor(c.name), size: 1 }, mulberry32(1)).email === c.email)!;
    const snapshot = JSON.stringify(existing);
    const { container } = renderPage(<UploadPage />);
    pick(container, [mk(fileFor(existing.name))]);
    await advance(5_000);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    // A skipped row says why: the existing profile was kept.
    expect(screen.getByText(`Skipped: kept the existing profile of ${existing.name}`)).toBeInTheDocument();
    expect(JSON.stringify(useStore.getState().candidates.find((c) => c.id === existing.id))).toBe(snapshot);
  });

  it('files over the batch limit can be retried', async () => {
    const { container } = renderPage(<UploadPage />);
    pick(container, Array.from({ length: 11 }, (_, i) => mk(`Tran_Van_Cv${String.fromCharCode(97 + i)}.pdf`)));
    fireEvent.click(screen.getByRole('button', { name: 'Upload the first 10 only' }));
    await advance(60_000);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await advance(5_000);
    expect(screen.getAllByText('Added to Talent Pool')).toHaveLength(11);
  });

  it('shows a summary of the batch', async () => {
    const { container } = renderPage(<UploadPage />);
    pick(container, [mk('Zzz_Qqq_Xx_CV.pdf'), mk('bad.exe')]);
    await advance(5_000);
    expect(screen.getByLabelText('1 added · 0 merged · 0 possible duplicates · 0 skipped · 1 failed')).toBeInTheDocument();
  });

  it('shows a completion banner with a link to the pool once the batch finishes', async () => {
    const { container } = renderPage(<UploadPage />);
    pick(container, [mk('Zzz_Qqq_Xx_CV.pdf')]);
    expect(screen.queryByText('Upload complete')).toBeNull();
    await advance(5_000);
    expect(screen.getByText('Upload complete')).toBeInTheDocument();
    expect(screen.getByText('1 file(s): 1 new · 0 merged · 0 possible duplicates · 0 skipped · 0 failed')).toBeInTheDocument();
    // The pool link opens the Candidate list filtered to this upload run; the run can be added to a job in one go.
    expect(screen.getByRole('link', { name: /Open Talent Pool/ }).getAttribute('href')).toMatch(/^\/candidates\?batch=ub-/);
    expect(screen.getByRole('button', { name: 'Add this run to a job (1)' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Upload complete')).toBeNull();
  });

  it('an unreadable file (not a real PDF) ends as an error and is not added to the pool', async () => {
    const { container } = renderPage(<UploadPage />);
    const before = useStore.getState().candidates.length;
    const failures = () => useStore.getState().activities.filter((a) => a.type === 'cv_parse_failed').length;
    const failedBefore = failures();
    pick(container, [mk('Doan_Van_Hong_corrupt.pdf', 16, 'not a pdf at all'), mk('Zzz_Qqq_Xx_CV.pdf')]);
    await advance(5_000);
    expect(useStore.getState().candidates).toHaveLength(before + 1);
    expect(useStore.getState().candidates.some((c) => c.name.startsWith('Doan Van Hong'))).toBe(false);
    expect(screen.getByText('Could not extract the CV')).toBeInTheDocument();
    expect(screen.getByText('2 file(s): 1 new · 0 merged · 0 possible duplicates · 0 skipped · 1 failed')).toBeInTheDocument();
    expect(failures()).toBe(failedBefore + 1);
  });

  it('clears its timer on unmount', () => {
    const { container, unmount } = renderPage(<UploadPage />);
    const baseline = vi.getTimerCount();
    pick(container, [mk('Le_Van_B_CV.pdf')]);
    expect(vi.getTimerCount()).toBe(baseline + 1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('UltraUploadPage', () => {
  it('starts empty with Upload & Process disabled', () => {
    renderPage(<UltraUploadPage />);
    expect(screen.getByText('Drop up to 1000 CVs at once')).toBeInTheDocument();
    expect(screen.getByText('PDF, DOCX or TXT • Max 5MB per file • Up to 1000 files')).toBeInTheDocument();
    expect(screen.getByText('No files selected yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload & Process/ })).toBeDisabled();
  });

  it('takes the same types as Standard (TXT too), rejects others, and only parses after Upload & Process', async () => {
    const { container } = renderPage(<UltraUploadPage />);
    const before = useStore.getState().candidates.length;
    pick(container, [mk('Le_Thi_Txt_CV.txt'), mk('Pham_Thi_C_CV.pdf'), mk('Do_Van_D_CV.docx'), mk('photo.png')]);
    expect(screen.getByText('Unsupported file type')).toBeInTheDocument();
    await advance(5_000);
    expect(useStore.getState().candidates).toHaveLength(before);
    expect(screen.getAllByText('Queued')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: /Upload & Process/ }));
    await advance(10_000);
    const s = useStore.getState();
    expect(s.candidates).toHaveLength(before + 3);
    expect(s.candidates.find((c) => c.name === 'Pham Thi C')?.source).toBe('Ultra Upload');
    expect(screen.getAllByText('Added to Talent Pool')).toHaveLength(3);
    // The banner counts the rejected PNG too: every file in the batch is accounted for.
    expect(screen.getByText('4 file(s): 3 new · 0 merged · 0 possible duplicates · 0 skipped · 1 failed')).toBeInTheDocument();
  });

  it('Bulk fails unreadable files the same way (garbage DOCX, empty TXT)', async () => {
    const { container } = renderPage(<UltraUploadPage />);
    const before = useStore.getState().candidates.length;
    pick(container, [mk('Bad_Docx_CV.docx', 4000, 'garbage'.repeat(30)), mk('Empty_CV.txt', 0, ''), mk('Pham_Thi_C_CV.pdf')]);
    fireEvent.click(screen.getByRole('button', { name: /Upload & Process/ }));
    await advance(10_000);
    expect(useStore.getState().candidates).toHaveLength(before + 1);
    expect(screen.getAllByText('Could not extract the CV')).toHaveLength(2);
    expect(screen.getByText('3 file(s): 1 new · 0 merged · 0 possible duplicates · 0 skipped · 2 failed')).toBeInTheDocument();
  });

  it('Clear empties the list and stops the timer', () => {
    const { container } = renderPage(<UltraUploadPage />);
    const baseline = vi.getTimerCount();
    pick(container, [mk('Pham_Thi_C_CV.pdf')]);
    fireEvent.click(screen.getByRole('button', { name: /Upload & Process/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(vi.getTimerCount()).toBe(baseline);
    expect(screen.getByText('No files selected yet')).toBeInTheDocument();
    expect(within(document.body).queryByText('Queued')).toBeNull();
  });
});

describe('Upload mode switch', () => {
  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <AppRoutes />
      </MemoryRouter>,
    );

  it('upload mode switch navigates to ultra and back', () => {
    renderAt('/upload');
    const standard = 'Max 5MB per file • Max 10 files/batch';
    expect(screen.getByText(standard)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Bulk' }));
    expect(screen.queryByText(standard)).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'Standard' }));
    expect(screen.getByText(standard)).toBeInTheDocument();
  });

  it('fixture mode shows no tabs or switch', () => {
    window.history.pushState({}, '', '/?fixture=mockup');
    renderAt('/upload');
    expect(screen.queryByRole('link', { name: 'Bulk' })).toBeNull();
  });

  it('ultra fixture mode renders no switch or wrapper', () => {
    window.history.pushState({}, '', '/?fixture=mockup');
    const { container } = renderAt('/upload-ultra');
    expect(screen.queryByRole('navigation', { name: 'Upload mode' })).toBeNull();
    expect(container.querySelector('.text-center.mb-16')?.firstElementChild?.className).not.toContain('justify-center');
  });
});

describe('Standard over its batch limit', () => {
  const twelve = () => [
    ...Array.from({ length: 10 }, (_, i) => mk(`Tran_Van_Cv${String.fromCharCode(97 + i)}.pdf`)),
    mk('notes_a.txt'),
    mk('notes_b.txt'),
  ];
  const renderAt = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <AppRoutes />
      </MemoryRouter>,
    );

  it('dropping 12 files holds them and offers Bulk instead of rejecting the extras', async () => {
    const { container } = renderPage(<UploadPage />);
    const before = useStore.getState().candidates.length;
    pick(container, twelve());
    expect(screen.getByRole('alert')).toHaveTextContent(
      'You selected 12 files; Standard takes up to 10 files per batch. Switch to Bulk to upload them all.',
    );
    expect(screen.queryByText(/Batch limit exceeded/)).toBeNull();
    expect(screen.getByText('No files in queue')).toBeInTheDocument();
    await advance(10_000);
    expect(useStore.getState().candidates).toHaveLength(before);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('No files in queue')).toBeInTheDocument();
  });

  it('Switch to Bulk carries all 12 files into the Bulk queue', () => {
    const { container } = renderAt('/upload');
    const input = container.querySelector('input[accept=".pdf,.docx,.txt"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: twelve() } });
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Bulk' }));
    expect(screen.getByText('PDF, DOCX or TXT • Max 5MB per file • Up to 1000 files')).toBeInTheDocument();
    // Only the carried files: no sample rows, all 12 listed and queued (Bulk takes TXT like Standard).
    expect(screen.getAllByTitle(/\.(pdf|docx|txt|png)$/)).toHaveLength(12);
    expect(screen.getAllByText('Queued')).toHaveLength(12);
    expect(screen.queryByText('Unsupported file type')).toBeNull();
    expect(screen.getByRole('button', { name: /Upload & Process/ })).toBeEnabled();
  });

  it('a selection within the limit uploads straight away, with a hint pointing to Bulk', () => {
    const { container } = renderPage(<UploadPage />);
    expect(screen.getByText('Need more than 10 CVs?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Use Bulk, up to 1000 files' })).toHaveAttribute('href', '/upload-ultra');
    pick(container, twelve().slice(0, 10));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByText(/Queued|Parsing…/).length).toBeGreaterThan(0);
  });
});

describe('sample queue', () => {
  it('a new session opens on an empty queue, with the sample behind a link', () => {
    renderPage(<UploadPage />);
    expect(screen.getByText('No files in queue')).toBeInTheDocument();
    expect(screen.queryByText('Added to Talent Pool')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Filter the queue' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show an example queue' }));
    expect(screen.getAllByText('Added to Talent Pool')).toHaveLength(3);
    // The sample is not a finished batch: no completion banner.
    expect(screen.queryByText('Upload complete')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear finished' }));
    expect(screen.getByText('No files in queue')).toBeInTheDocument();
  });

  it('Bulk also opens empty', () => {
    renderPage(<UltraUploadPage />);
    expect(screen.queryByRole('group', { name: 'Filter the queue' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show an example queue' })).toBeInTheDocument();
  });

  it('shows every finished state and lets HR resolve the duplicate', () => {
    const [dup, merged] = useStore.getState().candidates;
    const before = useStore.getState().candidates.length;
    renderShowcase(<UploadPage />);
    expect(screen.getAllByText('Added to Talent Pool')).toHaveLength(3);
    expect(screen.getByText('Merged into existing profile')).toBeInTheDocument();
    expect(screen.getByText('Skipped: kept the existing profile of Tran Van Binh')).toBeInTheDocument();
    expect(screen.getByText('Unsupported file type')).toBeInTheDocument();
    expect(screen.getByText('File exceeds 5 MB')).toBeInTheDocument();
    expect(screen.getByText('Could not extract the CV')).toBeInTheDocument();
    expect(screen.getByText((text) => text.startsWith(`Possible duplicate of ${dup.name}`))).toBeInTheDocument();
    // The summary and the legend come from one tally: 3 added + 1 merged, not "4 added" next to "3 added".
    expect(screen.getByLabelText('3 added · 1 merged · 1 possible duplicates · 1 skipped · 3 failed')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'View profile' }).map((a) => a.getAttribute('href'))).toContain(`/candidates/${merged.id}`);
    // Opening the page writes nothing; merging the duplicate updates the existing profile only.
    expect(useStore.getState().candidates).toHaveLength(before);
    fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
    expect(useStore.getState().activities.filter((a) => a.type === 'candidate_merged')).toHaveLength(
      buildSeed().activities.filter((a) => a.type === 'candidate_merged').length,
    );
    confirmMerge();
    expect(screen.getAllByText('Merged into existing profile')).toHaveLength(2);
    expect(useStore.getState().candidates).toHaveLength(before);
  });

  it('Standard and Bulk show the same sample queue', () => {
    const names = () => screen.getAllByTitle(/\.(pdf|docx|png)$/).map((el) => el.getAttribute('title'));
    const standard = renderShowcase(<UploadPage />);
    const std = { files: names(), summary: screen.getByLabelText(/added ·/).getAttribute('aria-label') };
    standard.unmount();
    renderShowcase(<UltraUploadPage />);
    expect(names()).toEqual(std.files);
    expect(std.files).toHaveLength(9);
    expect(screen.getByLabelText(/added ·/).getAttribute('aria-label')).toBe(std.summary);
    expect(screen.queryByText(/Batch limit exceeded/)).toBeNull();
  });

  it('an empty workspace has no sample to show', () => {
    useStore.setState({ candidates: [] });
    renderPage(<UploadPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Show an example queue' }));
    expect(screen.getByText('No files in queue')).toBeInTheDocument();
  });
});

describe('batch result banner', () => {
  const fileFor = (name: string) => `${name.replace(/ /g, '_')}_CV.pdf`;
  const dupes = () =>
    useStore.getState().candidates.filter((c) => parseCvFile({ name: fileFor(c.name), size: 1 }, mulberry32(1)).email === c.email).slice(0, 2);

  it('counts files rejected before the run, and follows Merge / Skip live', async () => {
    const [a, b] = dupes();
    const { container } = renderPage(<UploadPage />);
    pick(container, [mk('Zzz_Qqq_Xx_CV.pdf'), mk(fileFor(a.name)), mk(fileFor(b.name)), mk('pic.png'), mk('big.pdf', 6 * MB)]);
    await advance(10_000);
    expect(screen.getByText('5 file(s): 1 new · 0 merged · 2 possible duplicates · 0 skipped · 2 failed')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Merge' })[0]);
    confirmMerge();
    expect(screen.getByText('5 file(s): 1 new · 1 merged · 1 possible duplicates · 0 skipped · 2 failed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('5 file(s): 1 new · 1 merged · 0 possible duplicates · 1 skipped · 2 failed')).toBeInTheDocument();
    // Skipped files get their own chip in the queue legend.
    expect(screen.getByLabelText('1 added · 1 merged · 0 possible duplicates · 1 skipped · 2 failed')).toBeInTheDocument();
  });

  it('a new batch after a finished run starts its own count', async () => {
    const { container } = renderPage(<UploadPage />);
    pick(container, [mk('Zzz_Qqq_Xx_CV.pdf'), mk('pic.png')]);
    await advance(5_000);
    expect(screen.getByText('2 file(s): 1 new · 0 merged · 0 possible duplicates · 0 skipped · 1 failed')).toBeInTheDocument();
    pick(container, [mk('Yyy_Www_Vv_CV.pdf')]);
    await advance(5_000);
    expect(screen.getByText('1 file(s): 1 new · 0 merged · 0 possible duplicates · 0 skipped · 0 failed')).toBeInTheDocument();
  });
});

describe('queue filter', () => {
  it('narrows the queue to possible duplicates, errors or added files', () => {
    renderShowcase(<UploadPage />);
    const group = screen.getByRole('group', { name: 'Filter the queue' });
    const files = () => screen.getAllByTitle(/\.(pdf|docx|png)$/).length;
    expect(files()).toBe(9);
    fireEvent.click(within(group).getByRole('button', { name: /Possible duplicates/ }));
    expect(files()).toBe(1);
    expect(screen.getByRole('button', { name: 'Merge' })).toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: /Errors/ }));
    expect(files()).toBe(3);
    fireEvent.click(within(group).getByRole('button', { name: /Added/ }));
    expect(files()).toBe(4);
    fireEvent.click(within(group).getByRole('button', { name: /All/ }));
    expect(files()).toBe(9);
  });
});

describe('report survives leaving the page', () => {
  const fileFor = (name: string) => `${name.replace(/ /g, '_')}_CV.pdf`;
  const dupe = () =>
    useStore.getState().candidates.find((c) => parseCvFile({ name: fileFor(c.name), size: 1 }, mulberry32(1)).email === c.email)!;

  it('Standard: rows, banner and a pending duplicate come back, and Merge still works', async () => {
    const existing = dupe();
    const first = renderPage(<UploadPage />);
    pick(first.container, [mk('Zzz_Qqq_Xx_CV.pdf'), mk(fileFor(existing.name)), mk('pic.png')]);
    await advance(10_000);
    const banner = '3 file(s): 1 new · 0 merged · 1 possible duplicates · 0 skipped · 1 failed';
    expect(screen.getByText(banner)).toBeInTheDocument();
    // Leave (e.g. to check the profile in the pool) and come back.
    first.unmount();
    expect(sessionStorage.length).toBe(1);
    // Only row metadata is stored: no parsed CV data (email, phone) of the uploaded files.
    expect(Object.values(sessionStorage).join()).not.toContain('@');
    renderPage(<UploadPage />);
    expect(screen.getByText(banner)).toBeInTheDocument();
    expect(screen.getByText('Added to Talent Pool')).toBeInTheDocument();
    expect(screen.getByText('Unsupported file type')).toBeInTheDocument();
    expect(screen.getByText(`Possible duplicate of ${existing.name} (same email)`)).toBeInTheDocument();
    const before = useStore.getState().candidates.length;
    const versions = existing.cvVersions?.length ?? 0;
    fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
    confirmMerge();
    expect(screen.getByText('3 file(s): 1 new · 1 merged · 0 possible duplicates · 0 skipped · 1 failed')).toBeInTheDocument();
    expect(useStore.getState().candidates).toHaveLength(before);
    expect(useStore.getState().candidates.find((c) => c.id === existing.id)?.cvVersions).toHaveLength(versions + 1);
    expect(useStore.getState().activities.slice(-1)[0]?.type).toBe('candidate_merged');
  });

  it('Standard: files still parsing when HR left come back as interrupted', async () => {
    const first = renderPage(<UploadPage />);
    pick(first.container, [mk('Zzz_Qqq_Xx_CV.pdf'), mk('Yyy_Www_Vv_CV.pdf'), mk('Xxx_Uuu_Tt_CV.pdf')]);
    await advance(120);
    first.unmount();
    renderPage(<UploadPage />);
    expect(screen.getAllByText('Interrupted: you left the page before it finished. Upload this file again.')).toHaveLength(3);
    expect(screen.getByText('3 file(s): 0 new · 0 merged · 0 possible duplicates · 0 skipped · 3 failed')).toBeInTheDocument();
    // Nothing resumes in the background.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('Bulk keeps its own report, separate from Standard', async () => {
    const first = renderPage(<UltraUploadPage />);
    pick(first.container, [mk('Pham_Thi_C_CV.pdf'), mk('Do_Van_D_CV.docx')]);
    fireEvent.click(screen.getByRole('button', { name: /Upload & Process/ }));
    await advance(10_000);
    const banner = '2 file(s): 2 new · 0 merged · 0 possible duplicates · 0 skipped · 0 failed';
    expect(screen.getByText(banner)).toBeInTheDocument();
    first.unmount();
    // Standard has no report of its own yet.
    const std = renderPage(<UploadPage />);
    expect(screen.getByText('No files in queue')).toBeInTheDocument();
    std.unmount();
    renderPage(<UltraUploadPage />);
    expect(screen.getByText(banner)).toBeInTheDocument();
    expect(screen.getAllByText('Added to Talent Pool')).toHaveLength(2);
    // Clear empties the report for good.
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(sessionStorage.length).toBe(0);
  });

  it('Bulk files queued but not started come back as interrupted', () => {
    const first = renderPage(<UltraUploadPage />);
    pick(first.container, [mk('Pham_Thi_C_CV.pdf')]);
    first.unmount();
    renderPage(<UltraUploadPage />);
    expect(screen.getByText('Interrupted: you left the page before it finished. Upload this file again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload & Process/ })).toBeDisabled();
  });

  it('the mockup fixture ignores a stored report', async () => {
    const first = renderPage(<UploadPage />);
    pick(first.container, [mk('Zzz_Qqq_Xx_CV.pdf')]);
    await advance(5_000);
    first.unmount();
    window.history.pushState({}, '', '/?fixture=mockup');
    renderPage(<UploadPage />);
    expect(screen.getByText('No files in queue')).toBeInTheDocument();
  });
});
