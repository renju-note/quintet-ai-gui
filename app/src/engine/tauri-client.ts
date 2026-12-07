import { Channel, invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { EngineClient, MateParams, SearchParams } from "./client";
import type {
  EngineParamDto,
  EngineReportDto,
  GameSnapshotDto,
  PointDto,
  PresetDto,
  RecordDto,
  StartupArgsDto,
} from "./types";

const GAME_FILTERS = [
  { name: "Game record", extensions: ["txt", "tsv", "psq", "renju"] },
  { name: "All files", extensions: ["*"] },
];

export class TauriEngineClient implements EngineClient {
  readonly isNative = true;
  /** External engines run as child processes, so only on the desktop. */
  readonly pickEngineFile = isMobile()
    ? undefined
    : async (): Promise<string | null> => {
        const path = await open({
          title: "Choose a piskvork engine",
          multiple: false,
          directory: false,
        });
        return typeof path === "string" ? path : null;
      };
  readonly openGameFile = isMobile()
    ? undefined
    : async (): Promise<string | null> => {
        const path = await open({
          title: "Open a game",
          multiple: false,
          directory: false,
          filters: GAME_FILTERS,
        });
        return typeof path === "string" ? this.openFile(path) : null;
      };
  readonly saveGameFile = isMobile()
    ? undefined
    : async (moves: PointDto[], name: string): Promise<string | null> => {
        const path = await save({
          title: "Save the game",
          defaultPath: name,
          filters: GAME_FILTERS,
        });
        if (path === null) return null;
        await this.saveFile(path, moves);
        return path;
      };
  readonly saveImage = isMobile()
    ? undefined
    : async (png: Blob, name: string): Promise<string | null> => {
        const path = await save({
          title: "Save the board",
          defaultPath: name,
          filters: [{ name: "PNG image", extensions: ["png"] }],
        });
        if (path === null) return null;
        const bytes = Array.from(new Uint8Array(await png.arrayBuffer()));
        await invoke<void>("save_image", { path, bytes });
        return path;
      };

  getStartupArgs(): Promise<StartupArgsDto> {
    return invoke<StartupArgsDto>("get_startup_args");
  }

  listPresets(): Promise<PresetDto[]> {
    return invoke<PresetDto[]>("list_presets");
  }

  listEngineParams(): Promise<EngineParamDto[]> {
    return invoke<EngineParamDto[]>("list_engine_params");
  }

  parseRecords(text: string): Promise<RecordDto[]> {
    return invoke<RecordDto[]>("parse_records", { text });
  }

  formatMoves(moves: PointDto[]): Promise<string> {
    return invoke<string>("format_moves", { moves });
  }

  gameSnapshot(allMoves: PointDto[], ply: number): Promise<GameSnapshotDto> {
    return invoke<GameSnapshotDto>("game_snapshot", { allMoves, ply });
  }

  playMove(moves: PointDto[], x: number, y: number): Promise<GameSnapshotDto> {
    return invoke<GameSnapshotDto>("play_move", { moves, x, y });
  }

  openFile(path: string): Promise<string> {
    return invoke<string>("open_file", { path });
  }

  saveFile(path: string, moves: PointDto[]): Promise<number> {
    return invoke<number>("save_file", { path, moves });
  }

  startSearch(
    params: SearchParams,
    onReport: (report: EngineReportDto) => void,
  ): Promise<number> {
    const channel = new Channel<EngineReportDto>();
    channel.onmessage = onReport;
    return invoke<number>("start_search", {
      moves: params.moves,
      params: params.params,
      engineKind: params.engineKind,
      externalCommand: params.externalCommand ?? null,
      maxNodes: params.maxNodes,
      timeMs: params.timeMs,
      onReport: channel,
    });
  }

  startMate(
    params: MateParams,
    onReport: (report: EngineReportDto) => void,
  ): Promise<number> {
    const channel = new Channel<EngineReportDto>();
    channel.onmessage = onReport;
    return invoke<number>("start_mate", {
      moves: params.moves,
      query: params.query,
      onReport: channel,
    });
  }

  stopSearch(): Promise<void> {
    return invoke<void>("stop_search");
  }
}

function isMobile(): boolean {
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}
