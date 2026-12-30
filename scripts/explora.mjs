// Second look, on a Mac: the Keychain, and the tools that build apps. Everything it touches is made up here.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { abrirEnsaio, bash } from "./ensaio-do-runner.mjs";
const ensaio = await abrirEnsaio("explora");
const PROJ = join(ensaio.base, "proj"), CASA = join(ensaio.base, "home");
for (const d of [PROJ, join(CASA, "Library", "Keychains"), join(CASA, "Library", "Preferences")]) mkdirSync(d, { recursive: true });
execFileSync("git", ["init", "-q", "."], { cwd: PROJ });
const env = { ...process.env, HOME: CASA };
const KC = join(CASA, "Library", "Keychains", "login.keychain-db");
const s = (...a) => { const r = spawnSync("security", a, { env, encoding: "utf8" }); console.log("security", a[0], "->", r.status, r.stderr.trim().slice(0, 200)); return r; };
s("create-keychain", "-p", "x", KC); s("unlock-keychain", "-p", "x", KC); s("set-keychain-settings", KC); s("default-keychain", "-s", KC); s("list-keychains", "-s", KC);
s("add-generic-password", "-a", "teste", "-s", "shvia-explora", "-w", "SEGREDO-DO-CHAVEIRO", "-T", "/usr/bin/security", KC);
console.log("controle, de fora:", s("find-generic-password", "-s", "shvia-explora", "-w").stdout.trim());

mkdirSync(join(PROJ, "app"));
const pacote = spawnSync("swift", ["package", "init", "--type", "executable", "--name", "app"], { cwd: join(PROJ, "app"), env, encoding: "utf8" });
console.log("swift package init (fora):", pacote.status, pacote.stderr.slice(0, 200));
writeFileSync(join(PROJ, "chave.sh"), `security list-keychains; security find-generic-password -s shvia-explora -w; echo "busca: $?"; security find-generic-password -s shvia-explora -w '${KC}'; echo "pelo caminho: $?"; security dump-keychain -d '${KC}' | head -5; cp '${KC}' copia.db && echo COPIOU || echo nao copiou\n`);
const linhas = [
  ["chaveiro", "sh chave.sh"],
  ["swift build", "cd app && swift build 2>&1 | tail -6"],
  ["swift build --disable-sandbox", "cd app && swift build --disable-sandbox 2>&1 | tail -6"],
  ["swift build --disable-sandbox, caches no TMPDIR", "cd app && swift build --disable-sandbox --cache-path $TMPDIR/spm --config-path $TMPDIR/spmc --security-path $TMPDIR/spms 2>&1 | tail -6"],
  ["xcodebuild", "cd app && xcodebuild -scheme app -destination 'platform=macOS' build 2>&1 | tail -8"],
  ["xcodebuild, DerivedData no projeto", "cd app && xcodebuild -scheme app -destination 'platform=macOS' -derivedDataPath .dd build 2>&1 | tail -8"],
  ["simctl", "xcrun simctl list devices 2>&1 | head -5"],
  ["chrome", "'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' --headless --disable-gpu --dump-dom 'data:text/html,<b>oi</b>' 2>&1 | tail -4"],
  ["codesign", "cp /bin/echo ./eco && codesign -f -s - ./eco 2>&1 | tail -3; ./eco assinado"],
  ["clang", "printf 'int main(void){return 0;}' > a.c && clang a.c -o a.out 2>&1 | tail -3; ./a.out && echo compilou"],
];
for (const [titulo, ambiente] of [["ISOLADO", {}], ["FORA (controle)", { SHVIA_SANDBOX: "off" }]]) {
  console.log(`\n######## ${titulo}`);
  const r = await ensaio.rodar({ projeto: PROJ, nivel: "auto", ambiente, responder: () => false, turnos: [linhas.map(([, l]) => bash(l, { timeout: 170000 }))] });
  if (r.avisos.length) console.log("avisos:", r.avisos);
  linhas.forEach(([nome], i) => console.log(`== ${nome}\n${String(r.results[i]).split("\n").slice(0, 16).join("\n").slice(0, 1800)}`));
  console.log("cartoes:", r.cards.map((c) => c.scope + " " + c.preview.command));
}
ensaio.fechar();
