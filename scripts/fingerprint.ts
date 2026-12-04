import { createHash } from "node:crypto";
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
const files: string[] = [];
async function collect(directory: string) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) await collect(path);
    else files.push(path);
  }
}
for (const directory of [
  "src",
  "server",
  "scripts",
  "tests",
  "public/templates",
])
  await collect(directory);
files.push(
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "eslint.config.js",
  "index.html",
  ".npmrc",
);
files.sort();
const manifest: Record<string, string> = {};
for (const path of files)
  manifest[path] = createHash("sha256")
    .update(await readFile(path))
    .digest("hex");
const fingerprint = createHash("sha256")
  .update(JSON.stringify(manifest))
  .digest("hex");
await mkdir(".codex/temp/delivery", { recursive: true });
await writeFile(
  ".codex/temp/delivery/version.json",
  JSON.stringify({ fingerprint, files: manifest }, null, 2),
);
console.log(fingerprint);
