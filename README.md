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

The web build is served by Firebase Hosting ([`firebase.json`](firebase.json)), from a site of its own next to v1's in each of v1's projects; [`.firebaserc`](.firebaserc) maps the deploy target `app` to them. The site `v2-renju-note` of the project `renju-note` serves v2.renju-note.com and is deployed by the `release` workflow, and the site `v2-renju-note-dev` of `renju-note-dev` serves v2.renju-note-dev.com and is deployed by the `deploy-dev` workflow on every push to `main`.

The workflows deploy without a service account key: they sign in with [Workload Identity Federation](https://github.com/google-github-actions/auth#indirect-wif) (`google-github-actions/auth`) and act as a service account that may only deploy to Hosting. Each project has a workload identity pool `github` whose provider accepts only this repository (by its ID, `1473415185`) on one kind of ref: `main` in `renju-note-dev`, release tags `v*` in `renju-note`. The workflows read the provider and the service account from repository variables:

| Project | Workflow | Ref | Variables |
| --- | --- | --- | --- |
| `renju-note-dev` | `deploy-dev` | `refs/heads/main` | `GCP_WIF_PROVIDER_RENJU_NOTE_DEV`, `GCP_SA_RENJU_NOTE_DEV` |
| `renju-note` | `release` | `refs/tags/v*` | `GCP_WIF_PROVIDER_RENJU_NOTE`, `GCP_SA_RENJU_NOTE` |

To set up a project (here `renju-note-dev`; for `renju-note`, set `PROJECT_ID=renju-note` and the condition `assertion.ref.startsWith('refs/tags/v')`):

```sh
PROJECT_ID=renju-note-dev
REPO_ID=1473415185
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
SA=github-renju-note-v2@$PROJECT_ID.iam.gserviceaccount.com

gcloud services enable iamcredentials.googleapis.com sts.googleapis.com --project=$PROJECT_ID
gcloud iam workload-identity-pools create github --project=$PROJECT_ID --location=global \
  --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc renju-note-v2 \
  --project=$PROJECT_ID --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository_id=='$REPO_ID' && assertion.ref=='refs/heads/main'"
gcloud iam service-accounts create github-renju-note-v2 --project=$PROJECT_ID \
  --display-name="GitHub Actions deploy (renju-note-v2)"
for role in roles/firebasehosting.admin roles/serviceusage.serviceUsageConsumer roles/serviceusage.apiKeysViewer; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:$SA" --role=$role --condition=None
done
gcloud iam service-accounts add-iam-policy-binding $SA --project=$PROJECT_ID \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPO_ID"
echo "projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/renju-note-v2"  # the provider variable
```

The project `renju-note` has to be set up before the first release that deploys v2.renju-note.com.

## License

MIT ([LICENSE](LICENSE)). The engine's releases carry the licences of what it is built from (`THIRD-PARTY-LICENSES.txt`).
