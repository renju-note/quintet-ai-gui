declare module "*/wasm-pkg/quintet_ai_wasm" {
  export default function init(): Promise<unknown>;
  export function parse_records(text: string): string;
  export function format_moves(moves_json: string): string;
  export function game_snapshot(all_moves_json: string, ply: number): string;
  export function play_move(moves_json: string, x: number, y: number): string;
  export function board_lines(moves_json: string): string;
  export function run_mate(
    job_id: bigint,
    moves_json: string,
    query_json: string,
  ): string;
  export function database_load(bytes: Uint8Array): string;
  export function database_search(query_json: string): string;
  export function database_suggest(text: string, limit: number): string;
  export function database_game(
    index: number,
    position_json?: string | null,
  ): string;
  export function database_close(): void;
}

declare module "*/engine-pkg/quintet_ai_engine_wasm" {
  export default function init(): Promise<unknown>;
  /** One piskvork line in; `out` gets each line of the answer. */
  export function feed(line: string, out: (line: string) => void): void;
}
