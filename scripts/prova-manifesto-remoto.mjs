#!/usr/bin/env node
/**
 * A failed read of the published manifest never becomes "nothing was published" (1.6.20).
 *
 * `build-local.sh --publish` downloads the server's `release.json` and merges this platform on
 * top of it; the merged file then replaces the server's. Until 1.6.20 the download was
 * fail-open: a timeout, a 5xx or a refused connection read as "no manifest", and the upload
 * replaced the server's manifest with one holding only this platform — every other platform's
 * users stopped getting updates, with no error anywhere.
 *
 * This proof runs the REAL `fetch_remote_manifest` (cut out of build-local.sh, like
 * prova-visto-da-chave does) against a local HTTP server, under `set -euo pipefail` as in the
 * script: the curl wiring is where this kind of defect hides, so it is exercised, not assumed.
 *
 * Then the other half (1.50.12): with the published manifest at hand, a new version of one platform
 * leaves the others as they were published. The REAL `release-manifest.mjs` runs over made-up
 * packages, in a temporary tree, and the publish preview reads what it wrote.
 */
import { execFile, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { impact } from "./publish-impact.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const FONTE = readFileSync(join(RAIZ, "build-local.sh"), "utf8");
const i = FONTE.indexOf("veredito_do_manifesto_remoto() {");
const j = FONTE.indexOf("fetch_remote_manifest() {");
if (i < 0 || j < 0) {
  console.error("🔴 veredito_do_manifesto_remoto / fetch_remote_manifest moved out of build-local.sh.");
  process.exit(1);
}
const BLOCO = FONTE.slice(i, FONTE.indexOf("\n}\n", j) + 3);

const MANIFESTO = JSON.stringify({ version: "9.9.9", platforms: { linux: {}, macos: {} } });
const servidor = createServer((req, res) => {
  const rota = req.url.split("/")[1];
  if (rota === "ok") { res.writeHead(200); res.end(MANIFESTO); }
  else if (rota === "lixo") { res.writeHead(200); res.end("<html>proxy error</html>"); }
  else if (rota === "falha") { res.writeHead(502); res.end("bad gateway"); }
  else { res.writeHead(404); res.end("not found"); }
});
await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
const porta = servidor.address().port;

// ASYNC on purpose: the server lives in this process, and a synchronous child would block the
// event loop that answers it — curl would connect and wait out its --max-time. (The first
// version of this proof did exactly that, and "measured" the fix as broken.)
function rodar(base, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), "shvia-manifesto-"));
  // What an earlier build left at the root: it is never what was published.
  writeFileSync(join(dir, "release.json"), "{}");
  const script = `set -euo pipefail\n${BLOCO}\nPUBLIC_BASE=${JSON.stringify(base)}\nfetch_remote_manifest`;
  return new Promise((resolve) => {
    execFile("bash", ["-c", script], { cwd: dir, env: { ...process.env, ...env } }, (err) => {
      const r = { status: err ? (err.code ?? 1) : 0, mesclou: existsSync(join(dir, "release.json")) && readFileSync(join(dir, "release.json"), "utf8") === MANIFESTO };
      r.sobra = r.status === 0 && !r.mesclou && existsSync(join(dir, "release.json"));
      rmSync(dir, { recursive: true, force: true });
      resolve(r);
    });
  });
}

const url = (rota) => `http://127.0.0.1:${porta}/${rota}`;
const CASOS = [
  ["200 com JSON válido", url("ok"), {}, 0, true],
  ["404: nunca publicado", url("nada"), {}, 0, false],
  ["🔴 502: o servidor falhou", url("falha"), {}, 1, false],
  ["🔴 200 com lixo (proxy)", url("lixo"), {}, 1, false],
  ["🔴 conexão recusada", "http://127.0.0.1:9", {}, 1, false],
  ["recusada, mas o operador mandou descartar", "http://127.0.0.1:9", { SHVIA_PUBLISH_SEM_MESCLAR: "1" }, 0, false],
];

let falhas = 0;
for (const [nome, base, env, status, mesclou] of CASOS) {
  const r = await rodar(base, env);
  if ((status === 0) !== (r.status === 0) || r.mesclou !== mesclou || r.sobra) {
    falhas++;
    console.error(`🔴 ${nome}: esperado ${status === 0 ? "segue" : "ABORTA"}${mesclou ? " e mescla" : ""}, obtido status=${r.status} mesclou=${r.mesclou}${r.sobra ? " e ficou o release.json de um build anterior" : ""}`);
  }
}
servidor.close();

if (falhas) {
  console.error(`\n${falhas} de ${CASOS.length} casos falharam: uma leitura que falhou voltou a valer como`);
  console.error('"nada publicado" — e o upload apagaria as outras plataformas do servidor.');
  process.exit(1);
}

// ── A new version of one platform keeps what the others have published ───────
const MINE = { darwin: "macos", win32: "windows", linux: "linux" }[process.platform];
const [OTHER, THIRD] = ["macos", "linux", "windows"].filter((p) => p !== MINE);
const PACKAGE = { macos: ["ShvIA.app.tar.gz"], linux: ["ShvIA_V_amd64.AppImage", "ShvIA_V_amd64.deb"], windows: ["ShvIA_V_x64-setup.exe"] };
const packages = (platform, version) => PACKAGE[platform].map((f) => ({
  file: f.replace("V", version), size: 1, sha256: "a".repeat(64), signature: `signed ${version}`,
}));

/** The manifest that this machine generates for `version`, with `published` downloaded before it. */
function generate(published, version) {
  const dir = mkdtempSync(join(tmpdir(), "shvia-manifesto-"));
  try {
    mkdirSync(join(dir, "scripts"));
    for (const f of ["release-manifest.mjs", "checkout-lock.mjs"]) copyFileSync(join(RAIZ, "scripts", f), join(dir, "scripts", f));
    writeFileSync(join(dir, "version.md"), `${version}\n`);
    if (published) writeFileSync(join(dir, "release.json"), JSON.stringify(published));
    const bundle = join(dir, "src-tauri/target/release/bundle");
    mkdirSync(bundle, { recursive: true });
    for (const { file } of packages(MINE, version)) {
      writeFileSync(join(bundle, file), `package ${version}`);
      writeFileSync(join(bundle, `${file}.sig`), `signed ${version}`);
    }
    const run = spawnSync(process.execPath, [join(dir, "scripts/release-manifest.mjs")], { encoding: "utf8" });
    if (run.status !== 0) throw new Error(run.stderr);
    return JSON.parse(readFileSync(join(dir, "release.json"), "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const problems = [];
const same = (what, got, expected) => {
  if (JSON.stringify(got) !== JSON.stringify(expected)) problems.push(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}`);
};
const offers = (before, after) => Object.fromEntries(impact(before, after).map((r) => [r.platform, `${r.before} → ${r.after}`]));

// As it was published until now: one version, the manifest's.
const old = { version: "1.0.0", generated_at: "2027-01-01T00:00:00.000Z", platforms: {
  [MINE]: { artifacts: packages(MINE, "1.0.0") }, [OTHER]: { artifacts: packages(OTHER, "1.0.0") } } };
const second = generate(old, "1.1.0");
same("the other platform after a new version", second.platforms[OTHER],
  { version: "1.0.0", generated_at: old.generated_at, artifacts: old.platforms[OTHER].artifacts });
same("this platform holds only the new version", second.platforms[MINE].artifacts.map((a) => a.file), packages(MINE, "1.1.0").map((a) => a.file).sort());
same("the offers", offers(old, second), { ...offers(null, null), [MINE]: "1.0.0 → 1.1.0", [OTHER]: "1.0.0 → 1.0.0", [THIRD]: "null → null" });

// The other platform catches up: its entry is the one replaced, and this one is not lost either.
const caughtUp = { ...second, version: "1.1.0", platforms: { ...second.platforms, [OTHER]: { version: "1.1.0", artifacts: packages(OTHER, "1.1.0") } } };
same("the offers of the next version", offers(caughtUp, generate(caughtUp, "1.2.0")),
  { ...offers(null, null), [MINE]: "1.1.0 → 1.2.0", [OTHER]: "1.1.0 → 1.1.0", [THIRD]: "null → null" });

// Published last by the other platform at the version this one is about to publish: the old files of this one do not mix in.
const behind = { version: "1.1.0", platforms: { [OTHER]: { version: "1.1.0", artifacts: packages(OTHER, "1.1.0") }, [MINE]: { version: "1.0.0", artifacts: [{ ...packages(MINE, "1.0.0")[0], file: "old-1.0.0.bin" }] } } };
same("old files of this platform", generate(behind, "1.1.0").platforms[MINE].artifacts.some((a) => a.file === "old-1.0.0.bin"), false);
// Within one version, what another machine of the same platform published stays (the Arch package).
behind.platforms[MINE].version = "1.1.0";
same("another machine's file, same version", generate(behind, "1.1.0").platforms[MINE].artifacts.some((a) => a.file === "old-1.0.0.bin"), true);
// An entry whose version nobody knows would be offered as this build's.
same("an entry with no version", Object.keys(generate({ platforms: { [OTHER]: { artifacts: packages(OTHER, "1.0.0") } } }, "1.1.0").platforms), [MINE]);

if (problems.length) {
  for (const p of problems) console.error(`🔴 ${p}`);
  process.exit(1);
}
console.log(`[manifesto-remoto] ${CASOS.length} casos · só 200 mescla, só 404 recomeça, o resto aborta o publish`);
console.log("[manifesto-remoto] a new version of one platform keeps what the others have published, at their own version");
