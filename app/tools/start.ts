import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const applicationRoot = fileURLToPath(new URL("../", import.meta.url));
const viteEntry = join(
  dirname(require.resolve("vite/package.json")),
  "bin",
  "vite.js",
);
const children = [
  spawn(process.execPath, ["--import", "tsx", "backend/src/index.ts"], {
    stdio: "inherit",
    cwd: applicationRoot,
  }),
  spawn(
    process.execPath,
    [viteEntry, "--config", "config/vite.config.ts", "--host", "127.0.0.1"],
    { stdio: "inherit", cwd: applicationRoot },
  ),
];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
for (const child of children) {
  child.on("error", (e) => {
    console.error(e);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) stop(code ?? 1);
  });
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
