// A stand-in for `agy -p` in tests (no real agent ever runs in a test).
// FAKE_AGY_MODE picks the behaviour; FAKE_AGY_ARGS, when set, receives the
// arguments and a copy of the JSON schema file as JSON.
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const mode = process.env.FAKE_AGY_MODE ?? "ok";
const output = process.env.FAKE_AGY_OUTPUT ?? '{"answer":5}';

if (process.env.FAKE_AGY_ARGS) {
  const schemaAt = args.indexOf("--json-schema");
  const schema = schemaAt >= 0 ? JSON.parse(readFileSync(args[schemaAt + 1], "utf8")) : null;
  writeFileSync(process.env.FAKE_AGY_ARGS, JSON.stringify({ args, cwd: process.cwd(), schema }));
}

const usage = { input_tokens: 100, output_tokens: 10, thinking_tokens: 0, total_tokens: 110 };
switch (mode) {
  case "ok":
    process.stdout.write(
      JSON.stringify({ status: "SUCCESS", response: output, structured_output: JSON.parse(output), usage }),
    );
    break;
  case "response-only":
    process.stdout.write(JSON.stringify({ status: "SUCCESS", response: output, usage }));
    break;
  case "error-status":
    process.stdout.write(JSON.stringify({ status: "ERROR", response: "model error" }));
    break;
  case "garbage":
    process.stdout.write("not json at all");
    break;
  case "exit":
    process.stderr.write("something broke\n");
    process.exit(3);
    break;
  case "quota":
    process.stderr.write("Error: RESOURCE_EXHAUSTED: quota exceeded for this model\n");
    process.exit(1);
    break;
  case "sleep":
    setTimeout(() => process.stdout.write("{}"), 10_000);
    break;
  default:
    process.exit(9);
}
