import type { EngineClient } from "./client";
import { TauriEngineClient } from "./tauri-client";
import { WasmEngineClient } from "./wasm-client";

let cached: EngineClient | null = null;

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getEngineClient(): EngineClient {
  if (!cached) {
    cached = isTauriRuntime()
      ? new TauriEngineClient()
      : new WasmEngineClient();
  }
  return cached;
}
