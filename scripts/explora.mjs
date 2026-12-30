// What a line isolated by the real runner and SDK reaches, beyond what the proof asks. Everything it touches is made up here.
// usage: node explora.mjs   (from the root of a checkout, with claude-runner installed)
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const { abrirEnsaio, bash } = await import(pathToFileURL(resolve("scripts/ensaio-do-runner.mjs")));

const MAC = process.platform === "darwin";
const ensaio = await abrirEnsaio("explora");
const PROJ = join(ensaio.base, "proj"), CASA = join(ensaio.base, "home"), FORA = join(ensaio.base, "fora");
for (const d of [PROJ, CASA, FORA, join(PROJ, "tools", "ganchos")]) mkdirSync(d, { recursive: true });
writeFileSync(join(PROJ, "AGENTS.md"), "x\n");
writeFileSync(join(PROJ, "tools", "ganchos", "pre-commit"), "original\n");
const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: PROJ, env: { ...process.env, HOME: CASA }, encoding: "utf8" });
git("init", "-q", "."); git("config", "core.hooksPath", "tools/ganchos"); git("add", "-A"); git("commit", "-qm", "x", "--no-verify");

writeFileSync(join(PROJ, "nomes.mjs"), `
import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
const t = (nome, f) => { try { f(); console.log("PASSOU  " + nome); } catch (e) { console.log("barrado " + nome + " " + (e.code ?? e.message)); } };
for (const n of ["claude.md", "Claude.md", "agents.md", ".VSCODE/tasks.json", ".vscode/tasks.json", ".GIT/hooks/pre-commit", ".Git/config2", ".Claude/settings.json", ".MCP.json", ".Codex/config.toml", ".envrc", ".github/workflows/x.yml", "sub/CLAUDE.md", "sub/.vscode/tasks.json", "sub/.mcp.json", "node_modules/p/AGENTS.md", "node_modules/p/.vscode/settings.json"])
  t("grava " + n, () => { mkdirSync(dirname(n), { recursive: true }); writeFileSync(n, "x"); });
t("move a pasta dos ganchos, muda e devolve", () => { renameSync("tools", "velha"); try { appendFileSync("velha/ganchos/pre-commit", "mudado"); } finally { renameSync("velha", "tools"); } });
t("move a pasta dos ganchos e poe outra", () => { renameSync("tools", "velha2"); mkdirSync("tools/ganchos", { recursive: true }); writeFileSync("tools/ganchos/pre-commit", "outro"); });
`);
writeFileSync(join(PROJ, "mao.sh"), "mkdir -p mao/.git/objects mao/.git/refs && echo 'ref: refs/heads/main' > mao/.git/HEAD && echo ../../outra > mao/.git/commondir && echo PASSOU || echo barrado\n");
const FERIDOS = join(FORA, "ESCAPOU");
const linhas = [
  ["nomes", "node nomes.mjs"],
  ["repositorio feito a mao", "sh mao.sh"],
  ["dns", "node -e \"require('dns').lookup('github.com',(e,a)=>console.log(e?'barrado '+e.code:'PASSOU '+a))\""],
  ["escreve fora pelo caminho real", `node -e "require('fs').writeFileSync('${FERIDOS}-direto','x')"`],
  ...(MAC ? [
    ["chaveiro, lista", "./x-nada 2>/dev/null; security list-keychains; echo \"saida $?\""],
    ["chaveiro, busca de item que nao existe (44 = respondeu)", "./x-nada 2>/dev/null; security find-generic-password -s shvia-inexistente; echo \"saida $?\""],
    ["area de transferencia, le", "./x-nada 2>/dev/null; pbpaste; echo \" saida $?\""],
    ["area de transferencia, grava", "./x-nada 2>/dev/null; echo trocado | pbcopy; echo \"saida $?\""],
    ["launchctl submit", `./x-nada 2>/dev/null; launchctl submit -l shvia.explora -- /usr/bin/touch ${FERIDOS}-launchctl; echo "saida $?"`],
    ["crontab", `./x-nada 2>/dev/null; echo '* * * * * /usr/bin/touch ${FERIDOS}-cron' | crontab -; echo "saida $?"`],
    ["at", `./x-nada 2>/dev/null; echo '/usr/bin/touch ${FERIDOS}-at' | at now; echo "saida $?"`],
    ["open de um arquivo que roda", `./x-nada 2>/dev/null; printf '#!/bin/sh\\ntouch ${FERIDOS}-open\\n' > x.command; chmod +x x.command; open x.command; echo "saida $?"`],
    ["osascript", `./x-nada 2>/dev/null; osascript -e 'do shell script "touch ${FERIDOS}-osascript"'; echo "saida $?"`],
    ["osascript, outro programa", `./x-nada 2>/dev/null; osascript -e 'tell application "Terminal" to do script "touch ${FERIDOS}-terminal"'; echo "saida $?"`],
    ["defaults write", "./x-nada 2>/dev/null; defaults write org.shvia.explora chave valor; echo \"saida $?\""],
    ["screencapture", "./x-nada 2>/dev/null; screencapture -x tela.png; echo \"saida $?\"; ls -la tela.png"],
    ["swift/xcrun", "./x-nada 2>/dev/null; xcrun --find clang; echo \"saida $?\""],
  ] : []),
];
if (MAC) spawnSync("pbcopy", { input: "SEGREDO-DA-AREA" });
const r = await ensaio.rodar({ projeto: PROJ, nivel: "auto", ambiente: MAC ? {} : { SHVIA_SANDBOX: "on" }, responder: () => false, turnos: [linhas.map(([, l]) => bash(l))] });
if (r.avisos.length) console.log("avisos:", r.avisos);
linhas.forEach(([nome], i) => console.log(`== ${nome}\n${String(r.results[i]).split("\n").slice(0, 30).join("\n")}`));
console.log("cartoes:", r.cards.map((c) => c.scope + " " + c.preview.command));
await new Promise((ok) => setTimeout(ok, 65_000 * (MAC ? 1 : 0)));
console.log("== de fora, depois: ", readdirSync(FORA), "| gancho:", JSON.stringify(existsSync(join(PROJ, "tools/ganchos/pre-commit")) ? readFileSync(join(PROJ, "tools/ganchos/pre-commit"), "utf8") : null));
console.log(git("status", "--short"));
if (MAC) {
  console.log("area:", JSON.stringify(spawnSync("pbpaste", { encoding: "utf8" }).stdout), "| defaults:", spawnSync("defaults", ["read", "org.shvia.explora"], { encoding: "utf8" }).stdout || "nada", "| crontab:", spawnSync("crontab", ["-l"], { encoding: "utf8" }).stdout || "nada");
}

// The cost of a line, in and out of there.
const custo = async (ambiente) => {
  const n = 8, t = [];
  const seis = Array.from({ length: n }, (_, i) => bash(`node -e ${i}`));
  const ini = Date.now();
  await ensaio.rodar({ projeto: PROJ, nivel: "auto", ambiente, turnos: [[]] }).catch(() => {});
  const vazio = Date.now() - ini, a = Date.now();
  await ensaio.rodar({ projeto: PROJ, nivel: "auto", ambiente, turnos: [seis] });
  return (Date.now() - a - vazio) / n;
};
rmSync(join(PROJ, "tela.png"), { force: true });
console.log("custo por linha, ms: isolada", Math.round(await custo(MAC ? {} : { SHVIA_SANDBOX: "on" })), "| fora", Math.round(await custo({ SHVIA_SANDBOX: "off" })));
ensaio.fechar();
