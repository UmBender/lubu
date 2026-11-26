/** Tags are matched ignoring case and surrounding spaces. */
export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}
