# Renju Note

Renju Note, the GUI of the Renju engine quintet-ai: React frontend (`app/`), Tauri v2 desktop host (`app/src-tauri`), and Rust crates shared with the browser build (`crates/`). See `README.md` for how it fits together and how to build it.

## Rules

- **The engine is not in this repository.** It comes as prebuilt binaries from this repository's Releases (`engine-vX.Y.Z`), pinned by `engine.lock.json`, and is reached only through the piskvork protocol and its `QAI` extension (`crates/protocol/src/qai.rs`). Do not add code that depends on the engine's internals, and do not write about how the engine works, how it is developed or measured, or its plans: this repository is public.
- `engine.lock.json` is updated by pull requests the engine's release opens, and by the release PR (`.github/workflows/release-plz.yml` points it at the latest engine release); do not edit it by hand.
- Releases are made with release-plz (`release-plz.toml`): do not bump the version (`[workspace.package]` in `Cargo.toml`) or edit `CHANGELOG.md` by hand.
- `crates/protocol`, `crates/app-core` and `crates/wasm` must build for `wasm32-unknown-unknown`: no threads, filesystem or `std::time` there.
- Changes go through pull requests.
- Code comments, commit messages and PR descriptions are in English.

## Commands

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
scripts/build-wasm.sh && node scripts/fetch-engine.mjs && pnpm --dir app build
pnpm --dir app tauri dev
```
