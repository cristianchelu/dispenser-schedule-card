/**
 * Keys for entries on feeders without ids. Positions shift when the list
 * changes, so an entry is known by its content. Identical ones are numbered.
 */
export function contentKeys(contents: string[]): string[] {
  return contents.map((content, index) => {
    const before = contents.slice(0, index).filter((c) => c === content);
    return `${content}#${before.length}`;
  });
}
