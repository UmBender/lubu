#!/usr/bin/env node
// `pnpm install:cli`: puts `lubu` on the PATH by linking
// $LUBU_BIN_DIR (default ~/.local/bin) /lubu to bin/lubu.js of this checkout.
import { existsSync, lstatSync, mkdirSync, readlinkSync, symlinkSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const target = resolve(import.meta.dirname, "..", "bin", "lubu.js");
const dir = process.env.LUBU_BIN_DIR ?? join(homedir(), ".local", "bin");
const link = join(dir, "lubu");

mkdirSync(dir, { recursive: true });
let exists = false;
try {
  lstatSync(link);
  exists = true;
} catch {
  // no file there yet
}
if (exists) {
  const isOurs = lstatSync(link).isSymbolicLink() && readlinkSync(link) === target;
  if (isOurs) {
    console.log(`lubu already linked: ${link} -> ${target}`);
    process.exit(0);
  }
  if (!lstatSync(link).isSymbolicLink()) {
    console.error(`refusing to replace ${link}: it is not a symlink`);
    process.exit(1);
  }
  unlinkSync(link);
}
symlinkSync(target, link);
console.log(`linked ${link} -> ${target}`);
const onPath = (process.env.PATH ?? "").split(":").some((p) => resolve(p) === resolve(dir));
if (!onPath) console.log(`note: ${dir} is not on your PATH; add it to run \`lubu\` anywhere`);
if (!existsSync(target)) process.exit(1);
