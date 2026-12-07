#!/usr/bin/env node
/**
 * The Tauri pair moves together (1.46.24).
 *
 * `tauri build` refuses to start when the npm package `@tauri-apps/api` and the Rust crate `tauri`
 * are on different major.minor versions ("Found version mismatched Tauri packages"). On 07/12/2026
 * Dependabot's npm group (#285) moved `@tauri-apps/api` and `@tauri-apps/cli` to 2.13.0 alone, the
 * crate stayed at 2.12.7 (2.13 needs gtk 0.19, which `tauri-plugin-dialog` 2.8.4 does not resolve
 * yet), CI stayed green because nothing here runs `tauri build`, and the first build on the Mac
 * aborted after 8 s. The same would happen on Linux and Windows.
 *
 * A source ruler: it reads the two lockfiles, which are what `npm ci` and `cargo build --locked`
 * install, and fails when their major.minor differ. `.github/dependabot.yml` keeps the minor of
 * both sides out of the automatic groups; this ruler is what notices when one side moves anyway.
 *
 *   node scripts/prova-par-do-tauri.mjs [--cargo-lock PATH] [--package-lock PATH]
 *
 * The paths default to this checkout's; passing others lets a reversion check read another
 * revision's files (e.g. `git show e090a22:package-lock.json`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (nome, padrao) => {
  const i = process.argv.indexOf(nome);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : padrao;
};
const cargoLock = arg("--cargo-lock", join(RAIZ, "src-tauri/Cargo.lock"));
const packageLock = arg("--package-lock", join(RAIZ, "package-lock.json"));

const falha = (msg) => {
  console.error(`🔴 ${msg}`);
  process.exit(1);
};

let crate;
try {
  const m = readFileSync(cargoLock, "utf8").match(/^\[\[package\]\]\r?\nname = "tauri"\r?\nversion = "([^"]+)"/m);
  crate = m?.[1];
} catch (e) {
  falha(`cannot read ${cargoLock}: ${e.message}`);
}
if (!crate) falha(`no \`tauri\` crate in ${cargoLock}`);

let api;
let cli;
try {
  const lock = JSON.parse(readFileSync(packageLock, "utf8"));
  api = lock.packages?.["node_modules/@tauri-apps/api"]?.version;
  cli = lock.packages?.["node_modules/@tauri-apps/cli"]?.version;
} catch (e) {
  falha(`cannot read ${packageLock}: ${e.message}`);
}
if (!api) falha(`no @tauri-apps/api in ${packageLock}`);

const menor = (v) => v.split(".").slice(0, 2).join(".");
if (menor(api) !== menor(crate)) {
  falha(
    `@tauri-apps/api ${api} and the tauri crate ${crate} are on different minor versions: tauri build refuses to start.\n` +
      "   Move them together: keep @tauri-apps/api (and @tauri-apps/cli) on the crate's minor in package.json, or move\n" +
      "   the crate and its plugins (src-tauri/Cargo.toml, cargo update) to the npm side's minor in the same PR.",
  );
}
console.log(`[tauri] crate ${crate} · @tauri-apps/api ${api}${cli ? ` · @tauri-apps/cli ${cli}` : ""} · same minor (${menor(crate)})`);
