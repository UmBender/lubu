// The samples that `lubu listen` saves in a unit, and the output comparison
// (ADR-T18-1, ADR-T07b-1).

export interface Sample {
  /** The file name without its extension ("1"). */
  name: string;
  input: string;
  expected: string;
}

/** The complete samples (`<k>.in` and `<k>.out`) of the problem of a comp file. */
export function readSamples(repo: string, sourceRef: string | null): Sample[] {
  throw new Error(`todo: ${repo} ${sourceRef}`);
}

/**
 * The first differing lines, or null when both outputs have the same lines.
 * Spaces at the end of a line and blank lines at the end do not count.
 */
export function outputDiff(expected: string, actual: string): string | null {
  throw new Error(`todo: ${expected} ${actual}`);
}
