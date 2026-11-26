#!/usr/bin/env node
// The `lubu` command. It runs the TypeScript sources through tsx, so the
// installed command always matches the checked-out code (ADR-0001).
import { register } from "tsx/esm/api";

register();
await import("../src/cli/main.ts");
