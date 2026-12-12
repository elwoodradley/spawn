/** Is `dir` one of the folders everything ends up in? Trailing separators and case of a drive letter aside. */
export function isCatchAllFolder(dir: string, personal: readonly (string | null)[]): boolean {
  const tidy = (p: string) => p.replace(/[\\/]+$/, "");
  return personal.some((p) => p !== null && tidy(p) === tidy(dir));
}
