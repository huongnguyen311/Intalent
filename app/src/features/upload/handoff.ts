/**
 * Files picked on Standard that are carried over to Bulk (Ultra), so HR does not have to select them again.
 * Module scope is enough: the handoff is set right before navigating and taken once by the Bulk page on mount.
 */
let pending: File[] | null = null;

export function setUploadHandoff(files: File[]) {
  pending = files;
}

export function hasUploadHandoff(): boolean {
  return pending !== null;
}

/** Returns the carried files once and clears them (a second call, e.g. a StrictMode re-run, gets null). */
export function takeUploadHandoff(): File[] | null {
  const files = pending;
  pending = null;
  return files;
}
