/** Escape `%`, `_` and `\` so text typed into a search box matches literally in LIKE/ILIKE. */
export function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
