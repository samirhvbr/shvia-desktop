#!/usr/bin/env node
/**
 * "The app ships without the engine" is true when it says so (1.6.24).
 *
 * `externalBin` makes Tauri REQUIRE `src-tauri/binaries/anna-<triple>`. Measured on 23/09:
 * without it the build script stops ("resource path … doesn't exist"). So `--no-anna`, which
 * deletes the folder, failed the build; and when no anna was found, stage-anna printed "o app sai
 * SEM o motor" while a stale anna from an earlier build — gitignored, persistent — was bundled,
 * never checked against ANNA_MINIMO.
 *
 * Three checks:
 *  1. stage-anna, run from a COPY in a temp tree (never the repo's own binaries/): no anna →
 *     the stale file is removed; a (fake) anna → it is staged; an anna NAMED with --from or
 *     $SHVIA_ANNA_BIN that does not exist → the build stops (1.38.13), because that is a choice
 *     that cannot be met, not an absence.
 *  2. the real bundle-override block of build-local.sh composes one valid --config: no anna →
 *     `externalBin: []`; no updater key → `createUpdaterArtifacts: false`; both merged.
 *  3. (CI step, not here) `cargo check` with no binaries and `TAURI_CONFIG` externalBin=[]
 *     proves Tauri accepts the override.
 *
 * 🔴 1.45.4: the Mac 1.45.0 was PUBLISHED without anna. The build Mac had none, the absence branch
 * warned and exited 0, and the warning scrolled by. So a published build (`--exigir-ultima`, which
 * only `build-local.sh --publish` passes) now refuses the absence, and this checks:
 *  - the staging with the flag stops with exit 1 and says where it looked and the three ways out,
 *    while the same absence without it still exits 0 (check 1a, a build that is not published);
 *  - `--reuse-check` with no staged anna and none found answers 0 without the flag and 3 with it,
 *    the code build-local.sh treats as "rebuild" (its staging then refuses before compiling);
 *  - the real `verify_macos_anna`, cut out of build-local.sh, refuses a Mac app that goes up without
 *    Contents/MacOS/anna or without both slices of it, unless --no-anna, and `publish_release`
 *    runs it before the `scp`. `lipo` is a stand-in, so this runs on Linux CI.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const triple = /host: (\S+)/.exec(execFileSync("rustc", ["-vV"], { encoding: "utf8" }))[1];
const sufixo = process.platform === "win32" ? ".exe" : "";
let falhas = 0;
let casosVerificados = 0;
const falha = (m) => { falhas++; console.error(`🔴 ${m}`); };

function arvore() {
  const dir = mkdtempSync(join(tmpdir(), "shvia-anna-"));
  mkdirSync(join(dir, "scripts"));
  mkdirSync(join(dir, "src-tauri/binaries"), { recursive: true });
  copyFileSync(join(RAIZ, "scripts/stage-anna.mjs"), join(dir, "scripts/stage-anna.mjs"));
  return dir;
}

// 1a. no anna anywhere (none named, none on PATH): the stale one goes. PATH holds only `rustc` (the script asks
// it for the target triple) and `which`, so no anna on this machine can be found.
if (process.platform !== "win32") {
  const dir = arvore();
  const velho = join(dir, `src-tauri/binaries/anna-${triple}${sufixo}`);
  writeFileSync(velho, "anna de um build anterior");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  for (const t of ["rustc", "which"]) symlinkSync(execFileSync("bash", ["-c", `command -v ${t}`], { encoding: "utf8" }).trim(), join(bin, t));
  try {
    execFileSync(process.execPath, [join(dir, "scripts/stage-anna.mjs")], { stdio: "ignore", env: { ...process.env, PATH: bin, SHVIA_ANNA_BIN: "" } });
    if (existsSync(velho)) falha("no anna found, and the stale anna from an earlier build is still there to be bundled");
  } catch (e) { falha(`stage-anna without anna must not fail the build (exit ${e.status})`); }
  rmSync(dir, { recursive: true, force: true });
}
// 1a'. 🔴 an anna NAMED that does not exist (1.38.13): the build stops instead of shipping without the engine.
for (const como of ["--from", "SHVIA_ANNA_BIN"]) {
  const dir = arvore();
  const ausente = join(dir, "nao-existe");
  const args = como === "--from" ? ["--from", ausente] : [];
  const env = { ...process.env, SHVIA_ANNA_BIN: como === "--from" ? "" : ausente };
  try {
    execFileSync(process.execPath, [join(dir, "scripts/stage-anna.mjs"), ...args], { stdio: "ignore", env });
    falha(`an anna named with ${como} that does not exist was taken for an absence, and the build would ship without the engine`);
  } catch (e) {
    if (e.status !== 1) falha(`an anna named with ${como} that does not exist must stop the build with exit 1 (exit ${e.status})`);
  }
  rmSync(dir, { recursive: true, force: true });
}
// 1a''. 🔴 (1.45.4) The same absence in a PUBLISHED build (`--exigir-ultima`). The staging stops with the ways out, and
// --reuse-check answers "rebuild" (3) instead of letting a publish reuse a bundle that has no anna. Without the flag,
// --reuse-check still answers 0, as 1a still exits 0. And a publish from a machine with no anna, reusing a bundle that
// carries one, still reuses it. No case reaches the GitHub API: none finds an anna, and the last one sets
// SHVIA_ANNA_ANTIGO_OK=1.
let publishCases = 0;
if (process.platform !== "win32") {
  const runWithNoAnnaFound = ({ args = [], bundled = false, env = {} } = {}) => {
    const dir = arvore();
    const bin = join(dir, "bin");
    mkdirSync(bin);
    for (const t of ["rustc", "which"]) symlinkSync(execFileSync("bash", ["-c", `command -v ${t}`], { encoding: "utf8" }).trim(), join(bin, t));
    // A bundle that already carries anna: a stand-in staged by an earlier build, answering like a release.
    if (bundled) writeFileSync(join(dir, `src-tauri/binaries/anna-${triple}${sufixo}`), "#!/bin/sh\necho 'anna 99.0.0'\n", { mode: 0o755 });
    try {
      return spawnSync(process.execPath, [join(dir, "scripts/stage-anna.mjs"), ...args], {
        encoding: "utf8", env: { ...process.env, PATH: bin, SHVIA_ANNA_BIN: "", SHVIA_ANNA_ANTIGO_OK: "", ...env },
      });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  let r = runWithNoAnnaFound({ args: ["--exigir-ultima"] });
  publishCases++;
  if (r.status !== 1) falha(`a published build with no anna anywhere must stop with exit 1, not ship without the Code engine (exit ${r.status})`);
  else if (!["--anna", "$SHVIA_ANNA_BIN", "PATH", "install.sh", "--no-anna"].every((s) => r.stderr.includes(s))) {
    falha(`the refusal must say where it looked and the three ways out; it said: ${r.stderr.trim()}`);
  }
  r = runWithNoAnnaFound({ args: ["--reuse-check"] });
  publishCases++;
  if (r.status !== 0) falha(`--reuse-check of a build that is not published, with no anna anywhere, must still answer 0 (exit ${r.status})`);
  r = runWithNoAnnaFound({ args: ["--reuse-check", "--exigir-ultima"] });
  publishCases++;
  if (r.status !== 3) falha(`--reuse-check of a publish with no anna in the bundle nor anywhere must answer 3, rebuild (exit ${r.status}): ${r.stdout}${r.stderr}`);
  r = runWithNoAnnaFound({ args: ["--reuse-check", "--exigir-ultima"], bundled: true, env: { SHVIA_ANNA_ANTIGO_OK: "1" } });
  publishCases++;
  if (r.status !== 0) falha(`a publish from a machine with no anna, reusing a bundle that carries one, must still reuse it (exit ${r.status}): ${r.stdout}${r.stderr}`);
}
// 1b. a (fake) anna at or above the floor: it is staged
if (process.platform !== "win32") {
  const dir = arvore();
  const falso = join(dir, "anna");
  writeFileSync(falso, "#!/bin/sh\necho 'anna 99.0.0'\n", { mode: 0o755 });
  try {
    execFileSync(process.execPath, [join(dir, "scripts/stage-anna.mjs"), "--from", falso], { stdio: "ignore" });
    if (!existsSync(join(dir, `src-tauri/binaries/anna-${triple}`))) falha("a found anna was not staged");
  } catch (e) { falha(`staging a valid anna failed (exit ${e.status})`); }
  rmSync(dir, { recursive: true, force: true });
}

// 1c. The 1.40.4 packaging floor: 0.16.2 shipped in the earlier Linux 1.40.3 build;
// 0.16.4 still follows gateway/memory redirects. Neither may be staged, while 0.16.5 may.
if (process.platform !== "win32") {
  for (const [versao, aceita] of [["0.16.2", false], ["0.16.4", false], ["0.16.5", true]]) {
    const dir = arvore();
    const falso = join(dir, "anna");
    writeFileSync(falso, `#!/bin/sh\necho 'anna ${versao}'\n`, { mode: 0o755 });
    let saida = 0;
    try {
      execFileSync(process.execPath, [join(dir, "scripts/stage-anna.mjs"), "--from", falso], { stdio: "ignore" });
    } catch (e) { saida = e.status ?? 1; }
    const staged = existsSync(join(dir, `src-tauri/binaries/anna-${triple}`));
    if (aceita && (saida !== 0 || !staged)) falha(`anna ${versao} is the floor and was not staged (exit ${saida})`);
    if (!aceita && (saida === 0 || staged)) falha(`anna ${versao} is below the floor and was ${staged ? "staged" : "accepted"}`);
    rmSync(dir, { recursive: true, force: true });
  }
}

// 2. the real override block
const FONTE = readFileSync(join(RAIZ, "build-local.sh"), "utf8");
const a = FONTE.indexOf("  # ── bundle overrides (1.6.24) ──");
const b = FONTE.indexOf("  # ── end bundle overrides ──");
if (a < 0 || b < 0) { falha("the bundle-override block moved out of build-local.sh"); }
else {
  const BLOCO = FONTE.slice(a, b);
  // Linux and macOS declare three sidecars (anna, the Pentest engine, the capture sidecar); each one can
  // be absent on its own. The list is built from what is staged: emptying it for one missing file would
  // drop the others from the bundle. Every combination is checked, with and without the updater key, and
  // the expected config is derived here from the combination alone, never read from build-local.sh.
  const NOMES = ["anna", "pentest", "traffic-capture"];
  let casos = 0;
  for (let mascara = 0; mascara < 8; mascara++) {
    for (const updater of [1, 0]) {
      const presentes = NOMES.filter((_, i) => mascara & (1 << i));
      const bundle = {};
      if (updater === 0) bundle.createUpdaterArtifacts = false;
      if (presentes.length !== NOMES.length) bundle.externalBin = presentes.map((n) => `binaries/${n}`);
      const esperado = Object.keys(bundle).length ? { bundle } : "";
      const dir = mkdtempSync(join(tmpdir(), "shvia-cfg-"));
      mkdirSync(join(dir, "src-tauri/binaries"), { recursive: true });
      for (const n of presentes) writeFileSync(join(dir, `src-tauri/binaries/${n}-${triple}`), "x");
      const out = execFileSync("bash", ["-c", `set -euo pipefail\nUPDATER_ARTIFACTS=${updater}\n${BLOCO}\nprintf '%s' "$_CFG"`], { cwd: dir, encoding: "utf8" });
      rmSync(dir, { recursive: true, force: true });
      // The block also logs a line for the build output; the config is what printf wrote last.
      const cfg = out.slice(out.lastIndexOf("\n") + 1);
      const obtido = cfg === "" ? "" : JSON.parse(cfg);
      casos++;
      if (JSON.stringify(obtido) !== JSON.stringify(esperado)) {
        falha(`staged=[${presentes}] updater=${updater}: expected ${JSON.stringify(esperado)}, got ${JSON.stringify(obtido)}`);
      }
    }
  }
  casosVerificados = casos;

  // --no-anna must remove anna's files only: the folder also holds the other sidecars.
  if (/rm -rf src-tauri\/binaries(?!\/)/.test(FONTE)) {
    falha("build-local.sh still deletes the whole src-tauri/binaries folder; --no-anna would take the other sidecars with it");
  }
  if (!FONTE.includes("rm -f src-tauri/binaries/anna-*")) falha("--no-anna no longer removes anna's own files");
}

// 3a. 🔴 (1.45.4) The glue that makes a publish ask for anna. The cases above pass `--exigir-ultima` by hand, and on
// Linux nothing else stands between `--publish` and an upload without anna (verify_macos_anna returns 0 off a Mac). So
// build-local.sh must set ANNA_EXIGIR_ULTIMA when it publishes, and every call of stage-anna.mjs (two --reuse-check,
// two staging) must pass it. Read from the source, like the call of verify_macos_anna below: running the whole script
// would need npm, Tauri and a signing setup.
{
  const code = FONTE.split("\n").filter((l) => !/^\s*#/.test(l));
  publishCases++;
  if (!code.some((l) => l.trim() === 'if [ "$PUBLISH" = "1" ]; then ANNA_EXIGIR_ULTIMA="--exigir-ultima"; fi')) {
    falha("build-local.sh no longer sets ANNA_EXIGIR_ULTIMA on --publish: a publish would not refuse a missing anna");
  }
  const calls = code.filter((l) => l.includes("node scripts/stage-anna.mjs"));
  publishCases++;
  if (calls.length !== 4) {
    falha(`build-local.sh calls stage-anna.mjs ${calls.length} times, not the 4 this check knows (2 --reuse-check, 2 staging): read them and update this check`);
  }
  for (const l of calls) {
    if (!l.includes('${ANNA_EXIGIR_ULTIMA:+"$ANNA_EXIGIR_ULTIMA"}')) falha(`a call of stage-anna.mjs does not pass --exigir-ultima on a publish: ${l.trim()}`);
  }
}

// 3. 🔴 (1.45.4) The Mac app that goes up carries anna. The real `verify_macos_anna`, cut out of build-local.sh, reads a
// `.app.tar.gz` made here; `lipo` is a stand-in that prints the fake binary's content. The 1.45.0 app had only
// shvia-desktop and traffic-capture in Contents/MacOS.
const v = FONTE.indexOf("\nverify_macos_anna() {");
const p = FONTE.indexOf("\npublish_release() {");
if (v < 0 || p < 0) falha("verify_macos_anna() or publish_release() moved out of build-local.sh");
else {
  const VERIFY_FN = FONTE.slice(v, FONTE.indexOf("\n}\n", v) + 3);
  // It only protects a publish that runs it before the upload.
  const PUBLISH_FN = FONTE.slice(p, FONTE.indexOf("\n}\n", p) + 3);
  const callAt = PUBLISH_FN.indexOf("verify_macos_anna || return 1");
  if (callAt < 0 || callAt > PUBLISH_FN.indexOf('scp "${arquivos[@]}"')) falha("publish_release no longer runs verify_macos_anna before the scp");
  const checkUpload = ({ contents, os = "macOS", target = "universal-apple-darwin", noAnna = 0 }) => {
    const dir = mkdtempSync(join(tmpdir(), "shvia-upload-"));
    try {
      const bin = join(dir, "bin");
      mkdirSync(bin);
      writeFileSync(join(bin, "lipo"), '#!/bin/sh\n[ "$1" = -archs ] && cat "$2"\n', { mode: 0o755 });
      const macos = join(dir, "app/ShvIA.app/Contents/MacOS");
      mkdirSync(macos, { recursive: true });
      for (const [name, slices] of Object.entries(contents)) writeFileSync(join(macos, name), slices, { mode: 0o755 });
      const bundle = join(dir, "src-tauri/target/release/bundle/macos");
      mkdirSync(bundle, { recursive: true });
      execFileSync("tar", ["-czf", join(bundle, "ShvIA.app.tar.gz"), "-C", join(dir, "app"), "ShvIA.app"]);
      const script = `set -euo pipefail\n_BUILD_OS=${os}\nMAC_TARGET=${target}\nNO_ANNA=${noAnna}\n${VERIFY_FN}\nverify_macos_anna || exit 1`;
      return spawnSync("bash", ["-c", script], { cwd: dir, encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const app = { "shvia-desktop": "arm64 x86_64", "traffic-capture": "arm64 x86_64" };
  const MAC_CASES = [
    ["the 1.45.0 app, with no anna in Contents/MacOS", { contents: app }, 1],
    ["anna with both slices", { contents: { ...app, anna: "x86_64 arm64" } }, 0],
    ["anna with the Apple Silicon slice only", { contents: { ...app, anna: "arm64" } }, 1],
    ["--no-anna, with no anna on purpose", { contents: app, noAnna: 1 }, 0],
    ["a build that is not on a Mac", { contents: app, os: "Linux" }, 0],
  ];
  for (const [why, testCase, expected] of MAC_CASES) {
    const r = checkUpload(testCase);
    publishCases++;
    if (r.status !== expected) falha(`verify_macos_anna, ${why}: expected status ${expected}, got ${r.status}: ${r.stdout}${r.stderr}`);
  }
}

if (falhas) { console.error(`\n${falhas} problem(s): the bundle would carry a stale engine, the build would fail without one, or a publish would ship without anna.`); process.exit(1); }
console.log(`[empacota-sem-anna] with no anna the stale one goes and Tauri is told; each missing sidecar leaves the list on its own — ${4 + casosVerificados} cases · a publish does not go without anna — ${publishCases} cases`);
