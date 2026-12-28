const area = (path) => /^src\/([^/]+)\//.exec(path)?.[1];

export async function check({ files: [file] }) {
  const { uses } = await file.uses();
  return (uses ?? [])
    .filter((use) => use.kind === 'file' && area(use.file) && area(use.file) !== 'shared' && area(use.file) !== area(file.path))
    .map((use) => ({ line: use.line, message: `reaches into another area, ${use.file}; meet through a form of src/shared/domain/, or let src/app.ts put the two together` }));
}
