/** The working copy a folder lies in and the project that folder names; null when it names none, or could not be asked. */
export type Repositories = { of(folder: string): Promise<{ root: string; project: string } | null> };
