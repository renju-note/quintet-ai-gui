# Renju Note

Renju Note is a desktop and browser app for Renju with quintet-ai, a Renju engine built around the mate solver [quintet](https://github.com/renju-note/quintet). Play against the engine or analyse any position: the root's mate search, the candidate moves and each iteration's value and principal variation are drawn on the board. The Mate tab calls quintet's VCF / VCT solver on the position directly. The Database tab opens a RIF file (RenjuNet's XML games database, `.rif` or `.rif.gz`) that you have and searches its games by player, tournament, year, rule and result, and by the position on the board, in any move order and orientation, with the moves played next; the file is read on your device only, and opened again at the next start until you close it.

The GUI's source is here. The engine comes as prebuilt binaries from this repository's Releases (`engine-vX.Y.Z`), pinned by [`engine.lock.json`](engine.lock.json): the builds below download it, so anyone who can read this repository can build the GUI.

## How it fits together

- **Frontend** (`app/`): React + Vite + Tailwind CSS + shadcn/ui.
- **Desktop** (`app/src-tauri`): Tauri v2. The engine is bundled as a sidecar executable and driven over the [piskvork](https://plastovicka.github.io/protocl2en.htm) protocol, like any external engine (Rapfi, KataGomo, ...), which you can also pick in Settings.
- **Browser**: two WebAssembly modules in Web Workers, the GUI's own (`crates/wasm`) and the engine's.
- **`crates/protocol`**: piskvork's pieces and its `QAI` extension, the JSON lines (`MESSAGE QAI <json>`) through which an engine reports its analysis. A manager that never sends `QAI HELLO` sees a plain piskvork engine.
- **`crates/app-core`**: the game, records and quintet calls the frontend uses.

## Installing

Use the web build at [v2.renju-note.com](https://v2.renju-note.com/), or download the app for your platform from the [Releases](https://github.com/renju-note/renju-note-v2/releases) (`vX.Y.Z`). [v2.renju-note-dev.com](https://v2.renju-note-dev.com/) serves the web build of `main`, ahead of the next release. Renju Note v1 stays at [renju-note.com](https://renju-note.com/); its links (`#g:...`) also open their game's moves here when the host is changed to v2.

The web build is a PWA: it can be installed and then starts offline. On iPhone and iPad, open it in Safari and choose Share → Add to Home Screen; when a new version has been downloaded, the app offers to reload into it.

On macOS the app is ad-hoc signed but not notarized, so Gatekeeper stops it the first time: open System Settings → Privacy & Security and choose "Open Anyway" for Renju Note. If macOS says the app is damaged (a build without a signature), remove the quarantine flag instead:

```sh
xattr -dr com.apple.quarantine "/Applications/Renju Note.app"
```

## Building

Needs Rust stable, Node.js 22 and pnpm. From the repository root:

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.128 --locked   # the version in Cargo.lock
pnpm --dir app install
scripts/build-wasm.sh          # the GUI's WebAssembly module (wasm-opt from binaryen is used if present)
```

Desktop (the engine is fetched before each run or build):

```sh
pnpm --dir app tauri dev       # add --release for full speed
pnpm --dir app tauri build
```

On Linux, Tauri also needs `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev` and `librsvg2-dev`.

Browser:

```sh
node scripts/fetch-engine.mjs --wasm-only
pnpm --dir app dev             # http://localhost:1420
pnpm --dir app build           # static site in app/dist
```

`scripts/fetch-engine.mjs` downloads the locked engine, checks its sha256 and puts it in `app/src-tauri/binaries/` and `app/src/engine-pkg/`. Set `QUINTET_AI_ENGINE=FILE` (an executable) or `QUINTET_AI_ENGINE_WASM=DIR` to use another engine; the desktop app also reads `QUINTET_AI_ENGINE` at startup.

## Checks

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

## Command-line and URL options

- Desktop: `--moves H8,I9,...`, `--open FILE`, `--external CMD`, `--preset NAME`, `--overlay NAME`.
- Browser: `?moves=H8,I9,G7&preset=5s&overlay=eval`.

## Releasing

Run the **Release-plz** workflow by hand on `main` (Actions → Release-plz → Run workflow). It opens, or updates, a release PR that bumps the version in `Cargo.toml`, adds the commits since the last `vX.Y.Z` tag to [`CHANGELOG.md`](CHANGELOG.md) and points `engine.lock.json` at the latest engine release. Merging it tags `vX.Y.Z`; the `release` workflow then builds the desktop app with that engine, uploads it to the tag's release, publishes the release and deploys the web build to v2.renju-note.com. See [`release-plz.toml`](release-plz.toml).

## Hosting

The web build is served by Firebase Hosting ([`firebase.json`](firebase.json)), from a site of its own next to v1's in each of v1's projects; [`.firebaserc`](.firebaserc) maps the deploy target `app` to them. The site `renju-note-v2` of the project `renju-note` serves v2.renju-note.com and is deployed by the `release` workflow, and the site `renju-note-dev-v2` of `renju-note-dev` serves v2.renju-note-dev.com and is deployed by the `deploy-dev` workflow on every push to `main`. Each workflow reads its project's service account key from a repository secret, `FIREBASE_SERVICE_ACCOUNT_RENJU_NOTE` and `FIREBASE_SERVICE_ACCOUNT_RENJU_NOTE_DEV`.

## License

MIT ([LICENSE](LICENSE)). The engine's releases carry the licences of what it is built from (`THIRD-PARTY-LICENSES.txt`).
