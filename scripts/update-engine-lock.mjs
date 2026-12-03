#!/usr/bin/env node
// Points engine.lock.json at the latest engine release of this repository
// (the highest published `engine-vX.Y.Z`), by writing that release's
// engine.json, which is the lock as the engine's release made it. Prints the
// locked version, and whether it changed, as `version=` and `changed=` lines
// (for $GITHUB_OUTPUT). The release-plz workflow runs it for the release PR;
// it is not a way to edit the lock by hand.
//
//   node scripts/update-engine-lock.mjs
//
// GITHUB_TOKEN, if set, authenticates the GitHub API requests.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = process.env.GITHUB_REPOSITORY || "renju-note/quintet-ai-gui";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lockFile = path.join(root, "engine.lock.json");

async function main() {
  const release = await latestEngineRelease();
  const asset = release.assets.find((a) => a.name === "engine.json");
  if (!asset) throw new Error(`${release.tag_name} has no engine.json`);
  const res = await fetch(asset.browser_download_url);
  if (!res.ok) throw new Error(`${asset.browser_download_url}: HTTP ${res.status}`);
  const text = await res.text();
  const lock = JSON.parse(text);
  if (lock.tag !== release.tag_name) {
    throw new Error(`${release.tag_name}'s engine.json is for ${lock.tag}`);
  }
  const old = fs.existsSync(lockFile) ? fs.readFileSync(lockFile, "utf8") : "";
  const changed = !old || JSON.stringify(JSON.parse(old)) !== JSON.stringify(lock);
  if (changed) fs.writeFileSync(lockFile, text.endsWith("\n") ? text : `${text}\n`);
  console.log(`version=${lock.version}`);
  console.log(`changed=${changed}`);
}

async function latestEngineRelease() {
  const headers = { Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  let best = null;
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${REPO}/releases?per_page=100&page=${page}`;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const releases = await res.json();
    for (const r of releases) {
      const v = engineVersion(r.tag_name);
      if (!v || r.draft || r.prerelease) continue;
      if (!best || compare(v, best.v) > 0) best = { v, release: r };
    }
    if (releases.length < 100) break;
  }
  if (!best) throw new Error(`${REPO} has no engine release`);
  return best.release;
}

function engineVersion(tag) {
  const m = /^engine-v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  return m && m.slice(1).map(Number);
}

function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

main().catch((err) => {
  console.error(`update-engine-lock: ${err.message}`);
  process.exit(1);
});
