import type {
  DatabaseQueryDto,
  EngineReportDto,
  HelloDto,
  MateQueryDto,
  ParamOverrides,
  PointDto,
} from "./types";
import { QAI_VERSION, parseQaiLine } from "./types";

type WorkerRequest =
  | { reqId: number; op: "hello" }
  | { reqId: number; op: "parseRecords"; text: string }
  | { reqId: number; op: "formatMoves"; moves: PointDto[] }
  | { reqId: number; op: "gameSnapshot"; allMoves: PointDto[]; ply: number }
  | { reqId: number; op: "playMove"; moves: PointDto[]; x: number; y: number }
  | {
      reqId: number;
      op: "search";
      jobId: number;
      moves: PointDto[];
      params: ParamOverrides;
      maxNodes: number;
      timeMs: number;
    }
  | { reqId: number; op: "databaseLoad"; bytes: ArrayBuffer }
  | { reqId: number; op: "databaseSearch"; query: DatabaseQueryDto }
  | { reqId: number; op: "databaseSuggest"; text: string; limit: number }
  | {
      reqId: number;
      op: "databaseGame";
      index: number;
      position: PointDto[] | null;
    }
  | { reqId: number; op: "databaseClose" }
  | {
      reqId: number;
      op: "mate";
      jobId: number;
      moves: PointDto[];
      query: MateQueryDto;
    };

/** The GUI's own logic: rules, records, quintet calls. */
type GuiModule = typeof import("../wasm-pkg/quintet_ai_wasm");
/** The engine: a piskvork session with the QAI extension. */
type EngineModule = typeof import("../engine-pkg/quintet_ai_engine_wasm");

let guiReady: Promise<GuiModule> | null = null;
let engineReady: Promise<EngineModule> | null = null;
let hello: HelloDto | null = null;

function loadGui(): Promise<GuiModule> {
  if (!guiReady) {
    guiReady = (async () => {
      const mod = await import("../wasm-pkg/quintet_ai_wasm");
      await mod.default();
      return mod;
    })();
  }
  return guiReady;
}

function loadEngine(): Promise<EngineModule> {
  if (!engineReady) {
    engineReady = (async () => {
      const mod = await import("../engine-pkg/quintet_ai_engine_wasm");
      await mod.default();
      return mod;
    })();
  }
  return engineReady;
}

/** The engine's answer to `QAI HELLO`, asked once per worker. */
async function engineHello(): Promise<HelloDto> {
  if (hello) return hello;
  const engine = await loadEngine();
  engine.feed("QAI HELLO", (line: string) => {
    const m = parseQaiLine(line);
    if (m?.type === "hello") hello = m;
  });
  if (!hello) throw new Error("the engine did not answer QAI HELLO");
  const h: HelloDto = hello;
  if (h.protocol !== QAI_VERSION) {
    throw new Error(
      `the engine speaks version ${h.protocol} of the QAI extension, this GUI ${QAI_VERSION}`,
    );
  }
  return h;
}

function reply(reqId: number, value: unknown) {
  self.postMessage({ kind: "reply", reqId, ok: true, value });
}

function report(report: EngineReportDto) {
  self.postMessage({ kind: "report", report });
}

/** Runs one search: every offered parameter, the clock, the position,
 * then the engine's lines as reports. */
async function search(msg: Extract<WorkerRequest, { op: "search" }>) {
  const gui = await loadGui();
  const engine = await loadEngine();
  const h = await engineHello();
  const id = msg.jobId;
  const lines: string[] = h.params.map(
    (p) => `INFO qai.${p.name} ${msg.params[p.name] ?? p.defaultValue}`,
  );
  lines.push(
    `INFO timeout_turn ${msg.timeMs > 0 ? Math.max(1, Math.round(msg.timeMs)) : 0}`,
    `INFO max_node ${msg.maxNodes}`,
    "BOARD",
    ...(JSON.parse(gui.board_lines(JSON.stringify(msg.moves))) as string[]),
    "DONE",
  );
  let done = false;
  let result: Extract<EngineReportDto, { kind: "done" }> | null = null;
  const onLine = (line: string) => {
    const m = parseQaiLine(line);
    if (m === null) {
      if (line.startsWith("ERROR")) {
        done = true;
        report({ kind: "failed", id, error: line.slice(5).trim() });
      } else if (/^\d+,\d+$/.test(line.trim()) && !done) {
        done = true;
        report(
          result ?? { kind: "failed", id, error: "the engine gave no result" },
        );
      }
      return;
    }
    switch (m.type) {
      case "root":
        report({ kind: "root", id, analysis: m.analysis, elapsedMs: m.elapsedMs });
        break;
      case "rootMoves":
        report({ kind: "rootMoves", id, moves: m.moves });
        break;
      case "iteration":
        report({ kind: "progress", id, result: m.result, elapsedMs: m.elapsedMs });
        break;
      case "result":
        result = { kind: "done", id, result: m.result, elapsedMs: m.elapsedMs };
        break;
      case "hello":
        break;
    }
  };
  for (const line of lines) engine.feed(line, onLine);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    switch (msg.op) {
      case "hello":
        reply(msg.reqId, await engineHello());
        break;
      case "parseRecords":
        reply(msg.reqId, JSON.parse((await loadGui()).parse_records(msg.text)));
        break;
      case "formatMoves":
        reply(msg.reqId, (await loadGui()).format_moves(JSON.stringify(msg.moves)));
        break;
      case "gameSnapshot":
        reply(
          msg.reqId,
          JSON.parse(
            (await loadGui()).game_snapshot(JSON.stringify(msg.allMoves), msg.ply),
          ),
        );
        break;
      case "playMove":
        reply(
          msg.reqId,
          JSON.parse(
            (await loadGui()).play_move(JSON.stringify(msg.moves), msg.x, msg.y),
          ),
        );
        break;
      case "search":
        reply(msg.reqId, msg.jobId);
        try {
          await search(msg);
        } catch (err) {
          report({
            kind: "failed",
            id: msg.jobId,
            error: err instanceof Error ? err.message : String(err),
          });
        }
        break;
      case "databaseLoad":
        reply(
          msg.reqId,
          JSON.parse((await loadGui()).database_load(new Uint8Array(msg.bytes))),
        );
        break;
      case "databaseSearch":
        reply(
          msg.reqId,
          JSON.parse((await loadGui()).database_search(JSON.stringify(msg.query))),
        );
        break;
      case "databaseSuggest":
        reply(
          msg.reqId,
          JSON.parse((await loadGui()).database_suggest(msg.text, msg.limit)),
        );
        break;
      case "databaseGame":
        reply(
          msg.reqId,
          JSON.parse(
            (await loadGui()).database_game(
              msg.index,
              msg.position === null ? undefined : JSON.stringify(msg.position),
            ),
          ),
        );
        break;
      case "databaseClose":
        (await loadGui()).database_close();
        reply(msg.reqId, null);
        break;
      case "mate": {
        reply(msg.reqId, msg.jobId);
        const json = (await loadGui()).run_mate(
          BigInt(msg.jobId),
          JSON.stringify(msg.moves),
          JSON.stringify(msg.query),
        );
        report(JSON.parse(json) as EngineReportDto);
        break;
      }
    }
  } catch (err) {
    self.postMessage({
      kind: "reply",
      reqId: msg.reqId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
