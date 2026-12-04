import { createHash } from "node:crypto";
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
const files: string[] = [];
async function collect(directory: string) {
  for (const entry of await readdir(join(repositoryRoot, directory), {
    withFileTypes: true,
  })) {
    const path = join(directory, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) await collect(path);
    else files.push(path);
  }
}
for (const directory of [
  "app/frontend/src",
  "app/backend/src",
  "app/shared",
  "app/tools",
  "app/tests",
  "app/frontend/public/templates",
  "app/config",
])
  await collect(directory);
files.push(
  "app/package.json",
  "app/package-lock.json",
  "index.html",
  "app/.npmrc",
);
files.sort();
const manifest: Record<string, string> = {};
for (const path of files)
  manifest[path] = createHash("sha256")
    .update(await readFile(join(repositoryRoot, path)))
    .digest("hex");
const fingerprint = createHash("sha256")
  .update(JSON.stringify(manifest))
  .digest("hex");
await mkdir(join(repositoryRoot, ".codex/temp/repo-layout"), {
  recursive: true,
});
await writeFile(
  join(repositoryRoot, ".codex/temp/repo-layout/version.json"),
  JSON.stringify({ fingerprint, files: manifest }, null, 2),
);
console.log(fingerprint);
