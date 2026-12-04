import { createServer } from "node:http";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { BriefInputError, createBriefService } from "./brief-service";

// Optional local configuration; credentials are never exposed through a client build.
const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));
const environmentFile = resolve(repositoryRoot, ".env");
if (existsSync(environmentFile)) process.loadEnvFile(environmentFile);
const configuredPort = Number(process.env.BRIEF_PORT || 8787);
if (
  !Number.isInteger(configuredPort) ||
  configuredPort < 1 ||
  configuredPort > 65535
)
  throw new Error("BRIEF_PORT must be a valid TCP port.");
const service = createBriefService({
  apiKey: process.env.AI_API_KEY,
  baseUrl: process.env.AI_BASE_URL,
  model: process.env.AI_MODEL,
  onProviderFailure:
    process.env.AI_BRIEF_DEBUG_FAILURES === "1"
      ? (failure) => {
          const directory = fileURLToPath(
            new URL(
              "../../../.codex/temp/repo-layout/provider-diagnostics/",
              import.meta.url,
            ),
          );
          if (!/^F:[\\/]/i.test(directory)) return;
          mkdirSync(directory, { recursive: true });
          writeFileSync(
            `${directory}/invalid-provider-content-${Date.now()}-${failure.attempt}.json`,
            JSON.stringify(failure, null, 2),
            "utf8",
          );
        }
      : undefined,
});
const localhost = (hostname: string) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
const server = createServer(async (request, response) => {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  let host: URL;
  try {
    host = new URL(`http://${request.headers.host || ""}`);
  } catch {
    response.writeHead(400).end(JSON.stringify({ error: "Invalid host." }));
    return;
  }
  if (!localhost(host.hostname)) {
    response
      .writeHead(403)
      .end(JSON.stringify({ error: "Local access only." }));
    return;
  }
  const origin = request.headers.origin;
  if (origin) {
    try {
      if (!localhost(new URL(origin).hostname)) throw new Error();
    } catch {
      response
        .writeHead(403)
        .end(JSON.stringify({ error: "Cross-origin access denied." }));
      return;
    }
  }
  const path = request.url?.split("?")[0];
  if (path === "/api/health" && request.method === "GET") {
    response.end(
      JSON.stringify({
        status: "ok",
        configured: Boolean(process.env.AI_API_KEY),
        provider_configured: Boolean(process.env.AI_API_KEY),
        model: process.env.AI_MODEL || "gpt-4.1-mini",
        mode: process.env.AI_API_KEY ? "provider-ready" : "template",
        live_verified: false,
      }),
    );
    return;
  }
  if (
    !["/api/generate-brief", "/generate-brief"].includes(path || "") ||
    request.method !== "POST"
  ) {
    response
      .writeHead(404)
      .end(JSON.stringify({ error: "Endpoint not found." }));
    return;
  }
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    response
      .writeHead(415)
      .end(JSON.stringify({ error: "Use application/json." }));
    return;
  }
  try {
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 1024 * 1024) {
        response
          .writeHead(413)
          .end(JSON.stringify({ error: "Request exceeds one megabyte." }));
        request.destroy();
        return;
      }
      chunks.push(Buffer.from(chunk));
    }
    let input: unknown;
    try {
      input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      response.writeHead(400).end(JSON.stringify({ error: "Invalid JSON." }));
      return;
    }
    response.end(JSON.stringify(await service.generate(input)));
  } catch (error) {
    response.writeHead(error instanceof BriefInputError ? 400 : 500).end(
      JSON.stringify({
        error:
          error instanceof BriefInputError
            ? error.message
            : "Brief service failed safely.",
      }),
    );
  }
});
server.requestTimeout = 20000;
server.headersTimeout = 10000;
server.listen(configuredPort, "127.0.0.1", () =>
  console.log(
    `Local CFO brief service: http://127.0.0.1:${configuredPort}. Provider ${process.env.AI_API_KEY ? "configured (live call not verified)" : "not configured; Template fallback available"}.`,
  ),
);
