import { legacyLinkMoves } from "../lib/legacy-link";
import type { EngineClient, MateParams, SearchParams } from "./client";
import type {
  DatabaseGameDto,
  DatabaseInfoDto,
  DatabaseQueryDto,
  DatabaseSearchDto,
  DatabaseSuggestionDto,
  EngineParamDto,
  EngineReportDto,
  GameSnapshotDto,
  HelloDto,
  PointDto,
  PresetDto,
  RecordDto,
  StartupArgsDto,
} from "./types";

interface PendingReply {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

type WorkerResponse =
  | { kind: "reply"; reqId: number; ok: true; value: unknown }
  | { kind: "reply"; reqId: number; ok: false; error: string }
  | { kind: "report"; report: EngineReportDto };

/**
 * Browser client backed by two Web Workers, each with the GUI's own module
 * (`wasm-pkg`) and, when it needs it, the engine's (`engine-pkg`, a piskvork
 * session with the QAI extension):
 * - `stateWorker`: fast rule checks (game snapshot, play move, record parsing)
 *   so board interaction stays responsive even while a search runs; it also
 *   asks the engine for its parameters and presets (`QAI HELLO`).
 * - `searchWorker`: dedicated to CPU-bound search / mate jobs; stopping a
 *   search terminates and respawns it for immediate cancellation.
 * - `databaseWorker`, once a games database is opened: holds it, so that
 *   its searches wait for neither of the others.
 */
export class WasmEngineClient implements EngineClient {
  readonly isNative = false;
  private stateWorker: Worker;
  private searchWorker: Worker;
  private databaseWorker: Worker | null = null;
  private nextReqId = 1;
  private nextJobId = 1;
  private pending = new Map<number, PendingReply>();
  private reportListeners = new Map<number, (report: EngineReportDto) => void>();
  private hello: Promise<HelloDto> | null = null;

  constructor() {
    this.stateWorker = this.spawnWorker();
    this.searchWorker = this.spawnWorker();
  }

  private spawnWorker(): Worker {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.kind === "reply") {
        const entry = this.pending.get(msg.reqId);
        if (!entry) return;
        this.pending.delete(msg.reqId);
        if (msg.ok) {
          entry.resolve(msg.value);
        } else {
          entry.reject(new Error(msg.error));
        }
      } else if (msg.kind === "report") {
        const listener = this.reportListeners.get(msg.report.id);
        if (listener) {
          listener(msg.report);
          if (
            msg.report.kind === "done" ||
            msg.report.kind === "failed" ||
            msg.report.kind === "mate"
          ) {
            this.reportListeners.delete(msg.report.id);
          }
        }
      }
    };
    return worker;
  }

  private call<T>(
    worker: Worker,
    payload: Record<string, unknown>,
    transfer: Transferable[] = [],
  ): Promise<T> {
    const reqId = this.nextReqId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(reqId, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      worker.postMessage({ reqId, ...payload }, transfer);
    });
  }

  loadDatabase(bytes: ArrayBuffer): Promise<DatabaseInfoDto> {
    // A fresh worker: the old database's memory goes with the old one.
    this.databaseWorker?.terminate();
    this.databaseWorker = this.spawnWorker();
    return this.call<DatabaseInfoDto>(
      this.databaseWorker,
      { op: "databaseLoad", bytes },
      [bytes],
    );
  }

  searchDatabase(query: DatabaseQueryDto): Promise<DatabaseSearchDto> {
    if (!this.databaseWorker) {
      return Promise.reject(new Error("no database is open"));
    }
    return this.call<DatabaseSearchDto>(this.databaseWorker, {
      op: "databaseSearch",
      query,
    });
  }

  suggestDatabase(text: string, limit: number): Promise<DatabaseSuggestionDto[]> {
    if (!this.databaseWorker) {
      return Promise.reject(new Error("no database is open"));
    }
    return this.call<DatabaseSuggestionDto[]>(this.databaseWorker, {
      op: "databaseSuggest",
      text,
      limit,
    });
  }

  databaseGame(
    index: number,
    position: PointDto[] | null,
  ): Promise<DatabaseGameDto> {
    if (!this.databaseWorker) {
      return Promise.reject(new Error("no database is open"));
    }
    return this.call<DatabaseGameDto>(this.databaseWorker, {
      op: "databaseGame",
      index,
      position,
    });
  }

  async closeDatabase(): Promise<void> {
    this.databaseWorker?.terminate();
    this.databaseWorker = null;
  }

  async getStartupArgs(): Promise<StartupArgsDto> {
    const params = new URLSearchParams(window.location.search);
    let moves = params.get("moves");
    if (moves === null) {
      moves = legacyLinkMoves(window.location.hash);
      // The fragment is v1's; it means nothing once the moves are loaded.
      if (moves !== null) {
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    }
    return {
      moves,
      open: null,
      external: null,
      preset: params.get("preset"),
      overlay: params.get("overlay"),
    };
  }

  private engineHello(): Promise<HelloDto> {
    if (!this.hello) {
      this.hello = this.call<HelloDto>(this.stateWorker, { op: "hello" });
    }
    return this.hello;
  }

  async listPresets(): Promise<PresetDto[]> {
    return (await this.engineHello()).presets;
  }

  async listEngineParams(): Promise<EngineParamDto[]> {
    return (await this.engineHello()).params;
  }

  parseRecords(text: string): Promise<RecordDto[]> {
    return this.call<RecordDto[]>(this.stateWorker, {
      op: "parseRecords",
      text,
    });
  }

  formatMoves(moves: PointDto[]): Promise<string> {
    return this.call<string>(this.stateWorker, { op: "formatMoves", moves });
  }

  gameSnapshot(allMoves: PointDto[], ply: number): Promise<GameSnapshotDto> {
    return this.call<GameSnapshotDto>(this.stateWorker, {
      op: "gameSnapshot",
      allMoves,
      ply,
    });
  }

  playMove(moves: PointDto[], x: number, y: number): Promise<GameSnapshotDto> {
    return this.call<GameSnapshotDto>(this.stateWorker, {
      op: "playMove",
      moves,
      x,
      y,
    });
  }

  async startSearch(
    params: SearchParams,
    onReport: (report: EngineReportDto) => void,
  ): Promise<number> {
    await this.stopSearch();
    const jobId = this.nextJobId++;
    if (params.engineKind === "external") {
      onReport({
        kind: "failed",
        id: jobId,
        error: "External piskvork engines are only available in the desktop app.",
      });
      return jobId;
    }
    this.reportListeners.set(jobId, onReport);
    await this.call<number>(this.searchWorker, {
      op: "search",
      jobId,
      moves: params.moves,
      params: params.params,
      maxNodes: params.maxNodes,
      timeMs: params.timeMs ?? 0,
    });
    return jobId;
  }

  async startMate(
    params: MateParams,
    onReport: (report: EngineReportDto) => void,
  ): Promise<number> {
    await this.stopSearch();
    const jobId = this.nextJobId++;
    this.reportListeners.set(jobId, onReport);
    await this.call<number>(this.searchWorker, {
      op: "mate",
      jobId,
      moves: params.moves,
      query: params.query,
    });
    return jobId;
  }

  async stopSearch(): Promise<void> {
    if (this.reportListeners.size === 0) return;
    this.reportListeners.clear();
    this.searchWorker.terminate();
    this.searchWorker = this.spawnWorker();
  }
}
