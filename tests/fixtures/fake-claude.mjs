import { writeFileSync } from "node:fs";

const mode = process.env["FAKE_CLAUDE_MODE"] ?? "ok";
const argsFile = process.env["FAKE_CLAUDE_ARGS"];
const args = process.argv.slice(2);

if (argsFile) {
  const schemaAt = args.indexOf("--json-schema");
  const schema = schemaAt >= 0 ? JSON.parse(args[schemaAt + 1] ?? "null") : null;
  writeFileSync(argsFile, JSON.stringify({ args, cwd: process.cwd(), schema }));
}

const payload = process.env["FAKE_CLAUDE_OUTPUT"]
  ? JSON.parse(process.env["FAKE_CLAUDE_OUTPUT"])
  : { answer: 5 };

if (mode === "ok") {
  process.stdout.write(
    JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      result: JSON.stringify(payload),
      structured_output: payload,
      usage: { input_tokens: 120, output_tokens: 15 },
    }),
  );
} else if (mode === "result-only") {
  process.stdout.write(
    JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      result: JSON.stringify(payload),
    }),
  );
} else if (mode === "error-envelope") {
  process.stdout.write(
    JSON.stringify({
      type: "result",
      subtype: "error_during_execution",
      is_error: true,
      result: "claude execution failed",
    }),
  );
} else if (mode === "quota") {
  process.stdout.write(
    JSON.stringify({
      type: "result",
      subtype: "error_during_execution",
      is_error: true,
      result: "Usage limit reached for claude",
    }),
  );
} else if (mode === "garbage") {
  process.stdout.write("not json");
} else if (mode === "exit") {
  process.stderr.write("fatal claude error");
  process.exit(2);
}
