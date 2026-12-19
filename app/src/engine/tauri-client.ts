import { Channel, invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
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
  PointDto,
  PresetDto,
  RecordDto,
  StartupArgsDto,
} from "./types";

const DATABASE_FILTERS = [
  { name: "RIF database", extensions: ["rif", "gz"] },
  { name: "All files", extensions: ["*"] },
];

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
    : async (): Promise<{ path: string; text: string } | null> => {
        const path = await open({
          title: "Open a game",
          multiple: false,
          directory: false,
          filters: GAME_FILTERS,
        });
        if (typeof path !== "string") return null;
        return { path, text: await this.openFile(path) };
      };
  readonly openDatabaseFile = isMobile()
    ? undefined
    : async (): Promise<{
        info: DatabaseInfoDto;
        name: string;
        path: string;
      } | null> => {
        const path = await open({
          title: "Open a games database",
          multiple: false,
          directory: false,
          filters: DATABASE_FILTERS,
        });
        if (typeof path !== "string") return null;
        const info = await invoke<DatabaseInfoDto>("database_open", { path });
        return { info, name: path.split(/[\\/]/).pop() ?? path, path };
      };
  readonly openDatabasePath = isMobile()
    ? undefined
    : (path: string): Promise<DatabaseInfoDto> =>
        invoke<DatabaseInfoDto>("database_open", { path });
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

  loadDatabase(bytes: ArrayBuffer): Promise<DatabaseInfoDto> {
    // Sent as the request's raw body.
    return invoke<DatabaseInfoDto>("database_load", new Uint8Array(bytes));
  }

  searchDatabase(query: DatabaseQueryDto): Promise<DatabaseSearchDto> {
    return invoke<DatabaseSearchDto>("database_search", { query });
  }

  suggestDatabase(text: string, limit: number): Promise<DatabaseSuggestionDto[]> {
    return invoke<DatabaseSuggestionDto[]>("database_suggest", { text, limit });
  }

  databaseGame(
    index: number,
    position: PointDto[] | null,
  ): Promise<DatabaseGameDto> {
    return invoke<DatabaseGameDto>("database_game", { index, position });
  }

  closeDatabase(): Promise<void> {
    return invoke<void>("database_close");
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
