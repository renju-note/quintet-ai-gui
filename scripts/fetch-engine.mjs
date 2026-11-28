#!/usr/bin/env node
// Puts the engine where the GUI's builds take it, as engine.lock.json pins
// it: the sidecar for this machine (or --target TRIPLE) in
// app/src-tauri/binaries/quintet-ai-engine-<triple>[.exe], and the browser
// build in app/src/engine-pkg/. The files come from this repository's
// Releases and are checked against the lock's sha256; downloads are kept in
// .engine-cache/ so that a second run needs no network.
//
//   node scripts/fetch-engine.mjs [--target TRIPLE] [--sidecar-only | --wasm-only]
//
// QUINTET_AI_ENGINE=FILE takes that executable as the sidecar, and
// QUINTET_AI_ENGINE_WASM=DIR that directory as the browser build, in place
// of the lock's (an engine built by hand).

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "renju-note/quintet-ai-gui";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  const args = process.argv.slice(2);
  const target = valueOf(args, "--target") ?? hostTriple();
  const sidecar = !args.includes("--wasm-only");
  const wasm = !args.includes("--sidecar-only");
  if (sidecar) await fetchSidecar(target);
  if (wasm) await fetchWasm();
}

async function fetchSidecar(target) {
  const exe = target.includes("windows") ? ".exe" : "";
  const name = `quintet-ai-engine-${target}${exe}`;
  const dest = path.join(root, "app/src-tauri/binaries", name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const local = process.env.QUINTET_AI_ENGINE;
  if (local) {
    fs.copyFileSync(local, dest);
    console.log(`fetch-engine: ${dest} <- ${local}`);
  } else {
    fs.copyFileSync(await download(name), dest);
    console.log(`fetch-engine: ${dest} (engine ${lock().version})`);
  }
  fs.chmodSync(dest, 0o755);
}

async function fetchWasm() {
  const dest = path.join(root, "app/src/engine-pkg");
  fs.rmSync(dest, { recursive: true, force: true });
  const local = process.env.QUINTET_AI_ENGINE_WASM;
  if (local) {
    fs.cpSync(local, dest, { recursive: true });
    console.log(`fetch-engine: ${dest} <- ${local}`);
    return;
  }
  const archive = await download("engine-wasm.tar.gz");
  fs.mkdirSync(dest, { recursive: true });
  execFileSync("tar", ["xzf", archive, "-C", dest], { stdio: "inherit" });
  console.log(`fetch-engine: ${dest} (engine ${lock().version})`);
}

/** The asset `name` of the locked release, downloaded once and checked. */
async function download(name) {
  const { tag, assets } = lock();
  const sha = assets[name];
  if (!sha) throw new Error(`engine.lock.json has no asset ${name}`);
  const cached = path.join(root, ".engine-cache", tag, name);
  if (fs.existsSync(cached) && sha256(fs.readFileSync(cached)) === sha) {
    return cached;
  }
  const url = `https://github.com/${REPO}/releases/download/${tag}/${name}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const body = Buffer.from(await res.arrayBuffer());
  const got = sha256(body);
  if (got !== sha) throw new Error(`${name}: sha256 ${got}, the lock says ${sha}`);
  fs.mkdirSync(path.dirname(cached), { recursive: true });
  fs.writeFileSync(cached, body);
  return cached;
}

let locked = null;

function lock() {
  if (!locked) {
    const file = path.join(root, "engine.lock.json");
    if (!fs.existsSync(file)) {
      throw new Error(
        "engine.lock.json is missing; set QUINTET_AI_ENGINE / QUINTET_AI_ENGINE_WASM to an engine built by hand",
      );
    }
    locked = JSON.parse(fs.readFileSync(file, "utf8"));
  }
  return locked;
}

function hostTriple() {
  const out = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
  const host = out.match(/^host: (\S+)$/m);
  if (!host) throw new Error("cannot tell the host's target triple from rustc -vV");
  return host[1];
}

function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

function valueOf(args, flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

main().catch((err) => {
  console.error(`fetch-engine: ${err.message}`);
  process.exit(1);
});
