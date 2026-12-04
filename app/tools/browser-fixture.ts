/**
 * Isolated asynchronous browser-test fixture. No .env is read and no provider
 * network request is made. From app/: npm exec tsx tools/browser-fixture.ts
 * App: http://127.0.0.1:5174
 * Control: GET http://127.0.0.1:5174/fixture/mode?mode=slow|success|invalid|error
 * Status: GET http://127.0.0.1:5174/fixture/status
 * Select "Live if configured" in the app to exercise this simulated service.
 * These results verify browser behavior, never a real external AI integration.
 */
import { createServer as createHttpServer } from "node:http";
import { createServer as createViteServer, mergeConfig } from "vite";
import applicationConfig from "../config/vite.config";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  BriefInputError,
  createBriefService,
} from "../backend/src/brief-service";
import {
  measurementPlanExample,
  measurementPlanContract,
  type MeasurementPlanContract,
} from "../shared/contracts/measurement-plan";
import { createDemoBundle, evaluate } from "../shared/domain";
import { buildBriefPayload } from "../shared/contracts/template";
import type { BriefInput } from "../shared/contracts/types";

type FixtureMode = "slow" | "success" | "invalid" | "error";
const SIMULATION_NOTICE =
  "Local simulated provider for browser testing, not external AI.";
const modes: FixtureMode[] = ["slow", "success", "invalid", "error"];
let mode: FixtureMode = "slow";
let providerCalls = 0;
let requestCount = 0;
const localhost = (hostname: string) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
const fixtureBundle = createDemoBundle();
const exampleSteps = fixtureBundle.metric_records
  .flatMap((record) => [record, { ...record, current_checked: null }])
  .flatMap(
    (record) =>
      measurementPlanContract(
        buildBriefPayload(
          evaluate(record, fixtureBundle.charter_clauses),
          fixtureBundle.charter_clauses,
        ),
      ).steps,
  );
exampleSteps.push(
  ...fixtureBundle.metric_records.flatMap(
    (record) =>
      measurementPlanContract(buildBriefPayload(evaluate(record, []), []))
        .steps,
  ),
);
function fixtureWords(stepId: string) {
  const example = exampleSteps.find((s) => s.step_id === stepId);
  if (!example) throw new Error("Unsupported synthetic fixture issue.");
  return example.local_plan;
}
function makeService(fixedMode: FixtureMode) {
  // This fetcher is intentionally self-contained; it never invokes global fetch.
  const simulatedFetch: typeof fetch = async (_input, init) => {
    providerCalls += 1;
    const delay =
      fixedMode === "slow" ? 3000 : fixedMode === "success" ? 450 : 300;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, delay);
      init?.signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(new DOMException("Fixture aborted", "AbortError"));
        },
        { once: true },
      );
    });
    if (fixedMode === "error")
      return new Response(
        JSON.stringify({ error: "Simulated provider unavailable." }),
        { status: 503 },
      );
    const requestBody = JSON.parse(String(init?.body)) as {
      messages: { role: string; content: string }[];
    };
    const facts = JSON.parse(
      requestBody.messages.find((m) => m.role === "user")!.content,
    ) as { plan_contract: MeasurementPlanContract };
    const output = measurementPlanExample({
      ...facts.plan_contract,
      steps: facts.plan_contract.steps.map((s) => ({
        ...s,
        local_plan: fixtureWords(s.step_id),
      })),
    });
    if (fixedMode === "invalid")
      output.steps[0].collection_method = "Net capacity value is £123456.78.";
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(output) } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
  return createBriefService({
    apiKey: "local-simulation-no-real-key",
    model: "browser-simulated-provider",
    baseUrl: "http://127.0.0.1:8788/local-provider-never-fetched",
    fetcher: simulatedFetch,
  });
}
let service = makeService(mode);

const api = createHttpServer(async (request, response) => {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  const send = (status: number, value: unknown) => {
    if (!response.destroyed && !response.writableEnded)
      response.writeHead(status).end(JSON.stringify(value));
  };
  let url: URL;
  try {
    url = new URL(request.url || "/", `http://${request.headers.host || ""}`);
    if (!localhost(url.hostname)) throw new Error();
    if (
      request.headers.origin &&
      !localhost(new URL(request.headers.origin).hostname)
    )
      throw new Error();
  } catch {
    send(403, { error: "Loopback access only.", notice: SIMULATION_NOTICE });
    return;
  }
  if (url.pathname === "/fixture/mode" && request.method === "GET") {
    const selected = url.searchParams.get("mode") as FixtureMode;
    if (!modes.includes(selected)) {
      send(400, {
        error: "Choose slow, success, invalid or error.",
        notice: SIMULATION_NOTICE,
      });
      return;
    }
    mode = selected;
    service = makeService(mode); // Also isolates in-flight work and clears cached results.
    send(200, { mode, cache_cleared: true, notice: SIMULATION_NOTICE });
    return;
  }
  if (url.pathname === "/fixture/status" && request.method === "GET") {
    send(200, {
      mode,
      provider_calls: providerCalls,
      requests: requestCount,
      notice: SIMULATION_NOTICE,
    });
    return;
  }
  if (url.pathname === "/api/health" && request.method === "GET") {
    send(200, {
      status: "ok",
      configured: true,
      provider_configured: true,
      model: "browser-simulated-provider",
      mode: "simulated-provider",
      live_verified: false,
      notice: SIMULATION_NOTICE,
    });
    return;
  }
  if (
    !["/api/generate-brief", "/generate-brief"].includes(url.pathname) ||
    request.method !== "POST"
  ) {
    send(404, {
      error: "Fixture endpoint not found.",
      notice: SIMULATION_NOTICE,
    });
    return;
  }
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    send(415, { error: "Use application/json.", notice: SIMULATION_NOTICE });
    return;
  }
  try {
    let bytes = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > 1024 * 1024) {
        send(413, { error: "Fixture request exceeds one megabyte." });
        return;
      }
      chunks.push(Buffer.from(chunk));
    }
    let payload: BriefInput;
    try {
      payload = JSON.parse(
        Buffer.concat(chunks).toString("utf8"),
      ) as BriefInput;
    } catch {
      send(400, { error: "Invalid JSON." });
      return;
    }
    requestCount += 1;
    const brief = await service.generate(payload);
    send(200, {
      ...brief,
      reason: `${SIMULATION_NOTICE}${brief.reason ? ` ${brief.reason}` : ""}`,
    });
  } catch (error) {
    send(error instanceof BriefInputError ? 400 : 500, {
      error:
        error instanceof BriefInputError
          ? error.message
          : "Local fixture failed safely.",
      notice: SIMULATION_NOTICE,
    });
  }
});
api.requestTimeout = 20000;
await new Promise<void>((resolve, reject) => {
  api.once("error", reject);
  api.listen(8788, "127.0.0.1", resolve);
});
// envFile:false/envDir:false prevent Vite's normal automatic .env discovery.
const vite = await createViteServer(
  mergeConfig(applicationConfig, {
    configFile: false,
    envFile: false,
    envDir: false,
    cacheDir: resolve(
      fileURLToPath(new URL("../../", import.meta.url)),
      ".codex/temp/repo-layout/fixture-vite-cache",
    ),
    server: {
      host: "127.0.0.1",
      port: 5174,
      strictPort: true,
      proxy: {
        "/api": "http://127.0.0.1:8788",
        "/generate-brief": "http://127.0.0.1:8788",
        "/fixture": "http://127.0.0.1:8788",
      },
    },
  }),
);
await vite.listen();
console.log(
  `${SIMULATION_NOTICE}\nFixture app: http://127.0.0.1:5174\nFixture API: http://127.0.0.1:8788\nDefault mode: slow (3 seconds). GET /fixture/mode?mode=slow|success|invalid|error clears cache.\nSelect Live if configured in the fixture app to test the simulated asynchronous path.`,
);
const stop = async () => {
  await vite.close();
  api.close(() => process.exit(0));
};
process.once("SIGINT", () => {
  void stop();
});
process.once("SIGTERM", () => {
  void stop();
});
