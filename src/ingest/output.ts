// A source that never writes to the output cannot have been accepted
// (ADR-T02-3): bare templates and unfinished attempts.

/** True when the code (comments and string contents ignored) writes output. */
export function hasOutput(code: string, ext: string): boolean {
  void code;
  void ext;
  throw new Error("todo");
}
