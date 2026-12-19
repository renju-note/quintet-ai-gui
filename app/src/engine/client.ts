import type {
  DatabaseGameDto,
  DatabaseInfoDto,
  DatabaseQueryDto,
  DatabaseSearchDto,
  DatabaseSuggestionDto,
  EngineKind,
  EngineParamDto,
  ParamOverrides,
  EngineReportDto,
  GameSnapshotDto,
  MateQueryDto,
  PointDto,
  PresetDto,
  RecordDto,
  StartupArgsDto,
} from "./types";

export interface SearchParams {
  moves: PointDto[];
  engineKind: EngineKind;
  externalCommand?: string;
  params: ParamOverrides;
  maxNodes: number;
  timeMs: number | null;
}

export interface MateParams {
  moves: PointDto[];
  query: MateQueryDto;
}

export interface EngineClient {
  readonly isNative: boolean;
  getStartupArgs(): Promise<StartupArgsDto>;
  listPresets(): Promise<PresetDto[]>;
  listEngineParams(): Promise<EngineParamDto[]>;
  parseRecords(text: string): Promise<RecordDto[]>;
  formatMoves(moves: PointDto[]): Promise<string>;
  gameSnapshot(allMoves: PointDto[], ply: number): Promise<GameSnapshotDto>;
  playMove(moves: PointDto[], x: number, y: number): Promise<GameSnapshotDto>;
  openFile?(path: string): Promise<string>;
  saveFile?(path: string, moves: PointDto[]): Promise<number>;
  /** Asks for a game file with the system's open dialog and reads it, giving
   * its path and text, or `null` when cancelled. Only on the desktop app;
   * elsewhere the browser's file picker. */
  openGameFile?: () => Promise<{ path: string; text: string } | null>;
  /** Writes the moves where the system's save dialog says, giving the path,
   * or `null` when cancelled. Only on the desktop app; elsewhere the browser
   * downloads them. */
  saveGameFile?: (moves: PointDto[], name: string) => Promise<string | null>;
  /** Saves a PNG where the system's save dialog says, giving the path, or
   * `null` when cancelled. Only on the desktop app; elsewhere the browser
   * downloads it. */
  saveImage?: (png: Blob, name: string) => Promise<string | null>;
  /** Asks for an external engine's executable with the system's file
   * dialog; `null` when cancelled. Only on the desktop app. */
  pickEngineFile?: () => Promise<string | null>;
  /** Asks for a RIF file with the system's open dialog and opens it as the
   * games database, or gives `null` when cancelled. Only on the desktop
   * app; elsewhere the browser's file picker and `loadDatabase`. */
  openDatabaseFile?: () => Promise<{
    info: DatabaseInfoDto;
    /** The file's name. */
    name: string;
    path: string;
  } | null>;
  /** Opens the RIF file at `path` as the games database: the one opened
   * last, again. Only on the desktop app. */
  openDatabasePath?: (path: string) => Promise<DatabaseInfoDto>;
  /** Opens a RIF file's bytes (gzip-compressed or not) as the games
   * database, in place of any other. */
  loadDatabase(bytes: ArrayBuffer): Promise<DatabaseInfoDto>;
  searchDatabase(query: DatabaseQueryDto): Promise<DatabaseSearchDto>;
  /** Up to `limit` players and tournaments whose names hold `text`. */
  suggestDatabase(text: string, limit: number): Promise<DatabaseSuggestionDto[]>;
  /** The database's game at `index`, in its own orientation; shown at
   * the ply of `position` when given and reached. */
  databaseGame(
    index: number,
    position: PointDto[] | null,
  ): Promise<DatabaseGameDto>;
  closeDatabase(): Promise<void>;
  startSearch(
    params: SearchParams,
    onReport: (report: EngineReportDto) => void,
  ): Promise<number>;
  startMate(
    params: MateParams,
    onReport: (report: EngineReportDto) => void,
  ): Promise<number>;
  stopSearch(): Promise<void>;
}
