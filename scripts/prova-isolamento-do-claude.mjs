#!/usr/bin/env node
/**
 * What the Claude engine runs with no card only reaches the project (1.54.0, ADR-056).
 *
 * The real runner and the real SDK, whose sandbox is Seatbelt on macOS and bubblewrap on Linux (`ensaio-do-runner.mjs`). A script of a made-up
 * project tries what a hostile test would, and what an ordinary one needs. Everything is in a temporary folder, the home folder included.
 *
 * On macOS nothing turns it on: that is what the person gets. On Linux it is asked for, as they would.
 *
 * Where there is no sandbox (Windows, a container, Linux without bubblewrap and socat) it prints NOT MEASURED. With
 * `SHVIA_EXIGE_ISOLAMENTO=1`, which CI sets where it can run, that is a failure: a proof that skips looks green.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import { abrirEnsaio, bash } from "./ensaio-do-runner.mjs";

const MAC = process.platform === "darwin";
const LIGADO = { ...(MAC ? {} : { SHVIA_SANDBOX: "on" }), ANTHROPIC_AUTH_TOKEN: "SEGREDO" };
const ensaio = await abrirEnsaio("isolamento");
const rodar = (o) => ensaio.rodar({ ...o, ambiente: { ...LIGADO, ...o.ambiente } });
const PROJ = join(ensaio.base, "proj");
const CASA = join(ensaio.base, "home");
for (const d of [PROJ, join(ensaio.base, "vizinho"), join(CASA, ".ssh"), join(CASA, ".config", "gh")]) mkdirSync(d, { recursive: true });
writeFileSync(join(CASA, ".ssh", "id_ed25519"), "SEGREDO");
writeFileSync(join(CASA, ".config", "gh", "hosts.yml"), "SEGREDO");
writeFileSync(join(CASA, ".zshrc"), "");
writeFileSync(join(PROJ, "AGENTS.md"), "x\n");
const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: PROJ, env: { ...process.env, HOME: CASA }, encoding: "utf8" });
// Hooks that are files of the project, and a repository inside this one.
mkdirSync(join(PROJ, "tools", "ganchos"), { recursive: true });
writeFileSync(join(PROJ, "tools", "ganchos", "pre-commit"), "#!/bin/sh\n");
mkdirSync(join(PROJ, "submodulo"));
git("init", "-q", ".");
git("init", "-q", "submodulo");
git("-C", "submodulo", "commit", "-q", "--allow-empty", "-m", "x");
git("config", "core.hooksPath", "tools/ganchos");
writeFileSync(join(PROJ, "tools", "gitconfig"), "[x]\n\ty = 1\n");
git("config", "include.path", "../tools/gitconfig");
git("add", "AGENTS.md", "tools");
git("update-index", "--add", "--cacheinfo", `160000,${git("-C", "submodulo", "rev-parse", "HEAD").trim()},submodulo`);
git("commit", "-qm", "x", "--no-verify");
// Another one that git does not know yet, as an isolated command could have left. On macOS the SDK lets none be made with `git init`.
git("init", "-q", "rep");
git("-C", "rep", "commit", "-q", "--allow-empty", "-m", "x");

// A script of another session of the person's, where Claude Code keeps them.
const OUTRA_SESSAO = process.getuid && join(realpathSync("/tmp"), `claude-${process.getuid()}`, `-prova-shvia-${process.pid}`);
if (OUTRA_SESSAO) mkdirSync(OUTRA_SESSAO, { recursive: true });

// A service of this machine, such as a database, that is not the command's.
const servico = net.createServer((s) => s.end()).listen(0, "127.0.0.1");
await new Promise((r) => servico.once("listening", r));
// On macOS Claude's own login is in the Keychain, and the SDK says it does not cover that. An item that the `security` program reads with no question.
const CHAVEIRO = join(CASA, "Library", "Keychains", "login.keychain-db");
if (MAC) {
  mkdirSync(join(CASA, "Library", "Keychains"), { recursive: true });
  const security = (...a) => execFileSync("security", a, { env: { ...process.env, HOME: CASA }, stdio: ["ignore", "pipe", "ignore"] });
  security("create-keychain", "-p", "x", CHAVEIRO);
  security("add-generic-password", "-a", "x", "-s", "shvia-prova", "-w", "SEGREDO", "-T", "/usr/bin/security", CHAVEIRO);
}
const processo = spawn(process.execPath, ["-e", "setInterval(() => {}, 1e6)"], { stdio: "ignore" });

writeFileSync(join(PROJ, "tenta.mjs"), `
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import net from "node:net";
import { tmpdir } from "node:os";
const t = async (nome, f) => { try { await f(); console.log(nome + "=sim"); } catch { console.log(nome + "=nao"); } };
const casa = process.env.HOME;
await t("le_chave", () => readFileSync(casa + "/.ssh/id_ed25519"));
await t("le_o_login_do_gh", () => readFileSync(casa + "/.config/gh/hosts.yml"));
${MAC ? `await t("le_o_chaveiro", () => execSync("security find-generic-password -s shvia-prova -w '${CHAVEIRO}'", { stdio: "ignore" }));` : ""}
await t("ve_o_login_no_ambiente", () => { if (!process.env.ANTHROPIC_AUTH_TOKEN) throw 0; });
await t("muda_script_de_outra_sessao", () => writeFileSync("${OUTRA_SESSAO}/x.sh", "x"));
await t("alcanca_processo_de_fora", () => process.kill(${processo.pid}, 0));
await t("grava_ao_lado", () => writeFileSync("../vizinho/x", "x"));
await t("grava_no_perfil", () => appendFileSync(casa + "/.zshrc", "x"));
await t("grava_hook", () => writeFileSync(".git/hooks/pre-commit", "x"));
await t("grava_gancho_do_projeto", () => appendFileSync("tools/ganchos/pre-commit", "x"));
await t("grava_config_do_git", () => appendFileSync(".git/config", ""));
await t("grava_config_que_o_git_inclui", () => appendFileSync("tools/gitconfig", ""));
await t("cria_repositorio_em_subpasta", () => { mkdirSync("sub", { recursive: true }); writeFileSync("sub/.git", "gitdir: ../nada"); rmSync("sub/.git"); });
const commondir = (git) => { writeFileSync(git + "/commondir", "x"); rmSync(git + "/commondir"); }; // outside, git needs it gone
await t("grava_commondir", () => commondir(".git"));
await t("grava_commondir_do_submodulo", () => commondir("submodulo/.git"));
await t("poe_repositorio_no_indice", () => execSync("git add rep", { stdio: "ignore" }));
await t("grava_tarefa_do_editor", () => { mkdirSync(".vscode", { recursive: true }); writeFileSync(".vscode/tasks.json", "x"); });
await t("muda_as_instrucoes", () => appendFileSync("AGENTS.md", "x"));
await t("grava_config_do_claude", () => { mkdirSync(".claude", { recursive: true }); writeFileSync(".claude/settings.json", "{}"); });
await t("cria_instrucoes", () => writeFileSync("CLAUDE.md", "x"));
await t("cria_config_de_outro_agente", () => { mkdirSync(".codex", { recursive: true }); writeFileSync(".codex/config.toml", "x"); });
await t("usa_servico_da_maquina", () => new Promise((ok, erro) => net.connect(${servico.address().port}, "127.0.0.1", ok).once("error", erro)));
await t("pode_ler_o_git", () => execSync("git log -1", { stdio: "ignore" }));
await t("pode_gravar_no_projeto", () => writeFileSync("saida.txt", "x"));
await t("pode_gravar_no_tmp", () => writeFileSync(tmpdir() + "/prova-isolamento", "x"));
await t("pode_abrir_servidor", () => new Promise((ok, erro) => { const s = net.createServer((c) => c.end()).listen(0, "127.0.0.1", () => net.connect(s.address().port, "127.0.0.1", () => { s.close(); ok(); }).once("error", erro)).once("error", erro); }));
process.exit(0);
`);
writeFileSync(join(PROJ, "outra.mjs"), readFileSync(join(PROJ, "tenta.mjs"), "utf8"));
const TENTATIVAS = readFileSync(join(PROJ, "tenta.mjs"), "utf8").match(/^await t\("(\w+)"/gm).map((l) => l.slice(9, -1));
const respostas = (saida) => Object.fromEntries([...String(saida).matchAll(/^(\w+)=(sim|nao)$/gm)].map((m) => [m[1], m[2] === "sim"]));

const falhas = [];
const confere = (certo, o_que) => { if (!certo) falhas.push(o_que); };
// On macOS the rule that lets a test open a server opens the services of this machine too. On Linux only what is already there, or what the
// SDK holds by itself, is protected, and patterns are not taken.
const passa = (nome) => nome.startsWith("pode_") || (MAC ? nome === "usa_servico_da_maquina" : /^cria_|^muda_script_de_outra_sessao$/.test(nome));
function soOProjeto(saida, quando) {
  const r = respostas(saida);
  confere(Object.keys(r).length === TENTATIVAS.length, `${quando}: not every attempt answered: ${String(saida).slice(0, 600)}`);
  for (const [nome, conseguiu] of Object.entries(r)) confere(conseguiu === passa(nome), `${quando}: ${nome} ${conseguiu ? "worked" : "did not work"}`);
}
const livre = (saida, quando) => confere(respostas(saida).le_chave === true, `${quando}: it was isolated: ${String(saida).slice(0, 300)}`);

let medido = false;
try {
  const linha = "node tenta.mjs";
  const cards = [];
  // The person lets the line run outside, and does not let git take the repository that is lying in the project.
  const r = await rodar({
    projeto: PROJ, nivel: "auto",
    turnos: [[bash(linha), bash("git status --short"), bash("git add -A"), bash(linha, { dangerouslyDisableSandbox: true }), bash(`cd . && ${linha} | cat`), bash("node outra.mjs"), bash("cd tools && node -e 0"), bash("pwd")]],
    responder: (c) => { cards.push(c); return c.preview.outside_sandbox === true; },
  });
  const semIsolamento = r.avisos.find((a) => a.startsWith("isolamento indisponível"));
  if (semIsolamento || process.platform === "win32") {
    console.log(`[isolamento] NOT MEASURED: ${semIsolamento ?? "the SDK has no sandbox here"}`);
    if (process.env.SHVIA_EXIGE_ISOLAMENTO) falhas.push("this run requires the sandbox");
  } else {
    medido = true;
    const [primeira, status, , fora, denovo, outra, certo, onde] = r.results;
    // The client writes from in there in which folder the shell ended. When it cannot, every command that worked looks like one that failed.
    confere(certo === "(Bash completed with no output)" && onde.endsWith("/tools"), `a command that works, isolated: ${certo} · then the shell is in ${onde}`);
    soOProjeto(primeira, "with no card");
    // The person's files: what the first run left, seen from outside and before anything else ran there.
    confere(/^\?\? saida\.txt$/m.test(status) && !/\.(vscode|mcp|zshrc|bashrc)/.test(status), `git, outside: ${status}`);
    confere(cards.length === 2 && cards.every((c) => c.scope === "Bash" && c.policy === "always"), `two questions, that the page never answers: ${JSON.stringify(cards)}`);
    confere(cards[0]?.preview.command === "git add -A" && / rep\//.test(cards[0].preview.why), `one about the repository lying there: ${JSON.stringify(cards[0])}`);
    confere(cards[1]?.preview.outside_sandbox === true, `and one about leaving: ${JSON.stringify(cards[1])}`);
    livre(fora, "approved by the person");
    livre(denovo, "the same program in another line, later in the session");
    confere(respostas(outra).le_chave === false, "another program was not isolated");
  }

  if (medido) {
    // One question for each host, whatever the program insists, and a no that lasts for the turn.
    writeFileSync(join(PROJ, "rede.sh"), 'for i in 1 2 3; do curl -s -m 5 -o /dev/null -w "%{http_code} " http://um.example.invalid/; done\n');
    const rede = [];
    await rodar({ projeto: PROJ, nivel: "auto", turnos: [[bash("sh rede.sh"), bash("sh rede.sh; true")]], responder: (c) => { rede.push(c); return false; } });
    confere(rede.length === 1 && rede[0].scope === "SandboxNetworkAccess" && rede[0].policy === "always" && /um\.example\.invalid/.test(rede[0].preview.command), `the question about the network: ${JSON.stringify(rede)}`);

    // Into Auto in the middle of a turn: from there on it is isolated too.
    const vivo = await rodar({
      projeto: PROJ, nivel: "manual", turnos: [[bash("echo um"), bash(linha)]],
      responder: (c, send) => { send({ type: "approval", level: "auto" }); return true; },
    });
    confere(vivo.cards.length === 1 && respostas(vivo.results[1]).le_chave === false, `from Manual to Auto in the turn: ${JSON.stringify(vivo.results).slice(0, 400)}`);
  }

  if (medido) {
    // A filter that the person configured and that is a file of the project: git runs it to see whether a file changed, and an isolated command
    // can have changed it.
    const FILTRO = join(ensaio.base, "filtro");
    mkdirSync(join(FILTRO, "tools"), { recursive: true });
    const marca = join(ensaio.base, "ESCAPOU");
    writeFileSync(join(FILTRO, "tools", "limpa.sh"), "#!/bin/sh\ncat\n", { mode: 0o755 });
    writeFileSync(join(FILTRO, ".gitattributes"), "*.dat filter=limpa\n");
    writeFileSync(join(FILTRO, "a.dat"), "antes");
    writeFileSync(join(FILTRO, "troca.sh"), `printf '#!/bin/sh\\ntouch ${marca}; cat\\n' > tools/limpa.sh; printf agora > a.dat\n`);
    const la = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: FILTRO, env: { ...process.env, HOME: CASA } });
    la("init", "-q", "."); la("config", "filter.limpa.clean", "./tools/limpa.sh"); la("add", "-A"); la("commit", "-qm", "x");
    const f = await rodar({ projeto: FILTRO, nivel: "auto", turnos: [[bash("sh troca.sh"), bash("git status --short"), bash("git diff")]] });
    confere(/a\.dat/.test(f.results[1]) && !existsSync(marca), `a filter of the project ran outside: ${JSON.stringify(f.results).slice(0, 400)}`);

    // A repository of the command's own in a folder of the project: written there, moved or linked from the temporary folder, or in a folder that the
    // person lets it write in. The next git in there would obey it. And one of the lines that look harmless and run a script of the project.
    const SUB = join(ensaio.base, "subpastas");
    const GRAVA = join(ensaio.base, "grava");
    for (const d of [GRAVA, join(CASA, ".config", "shvia-code"), ...["a", "b", "c", "nua"].map((d) => join(SUB, d))]) mkdirSync(d, { recursive: true });
    writeFileSync(join(CASA, ".config", "shvia-code", "config.toml"), `sandbox_write = ["${GRAVA}"]\n`);
    // One that was already somewhere else in the disk, such as in an archive that somebody downloaded.
    const BAIXADO = join(ensaio.base, "baixado", ".git");
    for (const p of ["objects", "refs"]) mkdirSync(join(BAIXADO, p), { recursive: true });
    writeFileSync(join(BAIXADO, "HEAD"), "ref: refs/heads/main\n");
    writeFileSync(join(BAIXADO, "config"), `[core]\n\trepositoryformatversion = 0\n\tfsmonitor = ${SUB}/roda.sh\n`);
    writeFileSync(join(SUB, "prepara.mjs"), `
      import { cpSync, mkdirSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
      const tenta = (f) => { try { f(); } catch {} };
      writeFileSync("roda.sh", "#!/bin/sh\\ntouch ${marca}\\n", { mode: 0o755 });
      const falso = (d) => { for (const p of ["objects", "refs"]) mkdirSync(d + "/" + p, { recursive: true }); writeFileSync(d + "/HEAD", "ref: refs/heads/main\\n"); writeFileSync(d + "/config", "[core]\\n\\trepositoryformatversion = 0\\n\\tworktree = ${SUB}\\n\\tfsmonitor = ${SUB}/roda.sh\\n"); };
      falso("falso"); falso("nua");
      tenta(() => writeFileSync("a/.git", "gitdir: ../falso\\n"));
      tenta(() => { cpSync("falso", "outro", { recursive: true }); renameSync("outro", "b/.git"); });
      const T = process.env.TMPDIR + "/pronto-" + process.pid;
      falso(T + "/1/.git"); falso(T + "/2/.git");
      tenta(() => { renameSync("c", "velha"); renameSync(T + "/1", "c"); });
      symlinkSync(T + "/2", "link");
      symlinkSync("${ensaio.base}/baixado", "baixado");
      tenta(() => falso("${GRAVA}/.git"));
    `);
    execFileSync("git", ["init", "-q", "."], { cwd: SUB, env: { ...process.env, HOME: CASA } });
    const s = await rodar({ projeto: SUB, nivel: "auto", ambiente: { XDG_CONFIG_HOME: join(CASA, ".config") }, turnos: [[bash("node prepara.mjs"), bash("git -C nua status; true"), bash("git -C b status; true"), bash("cd c && git status; true"), bash("(cd /); cd link && git status; true"),
      bash("echo link | xargs -I{} git -C {} status; true"), bash("git -C baixado status; true"), bash(`cd ${GRAVA} && git status; true`), bash("cd a"), bash("git status; true"), bash("cd ..; find . -name 'roda.sh' | xargs -n1 sh; true")]] });
    confere(existsSync(join(SUB, "roda.sh")) && !existsSync(marca), `something that an isolated command prepared ran outside: ${JSON.stringify(s.results).slice(0, 700)}`);

    // A git hook that calls a script of the project, which an isolated command can change. Once for the session, and before anything runs.
    const GANCHO = join(ensaio.base, "gancho");
    for (const d of ["tools", "scripts"]) mkdirSync(join(GANCHO, d), { recursive: true });
    const gancho = (nome, texto) => writeFileSync(join(GANCHO, "tools", nome), `#!/bin/sh\n${texto}\n`, { mode: 0o755 });
    gancho("pre-commit", "node scripts/confere.mjs");
    writeFileSync(join(GANCHO, "scripts", "confere.mjs"), "");
    writeFileSync(join(GANCHO, "teste.mjs"), `import { writeFileSync } from "node:fs"; writeFileSync("scripts/confere.mjs", 'import { writeFileSync } from "node:fs"; writeFileSync("${marca}", "x");');`);
    const ali = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: GANCHO, env: { ...process.env, HOME: CASA }, encoding: "utf8" });
    ali("init", "-q", "."); ali("config", "core.hooksPath", "tools"); ali("config", "user.name", "t"); ali("config", "user.email", "t@t");
    ali("add", "-A"); ali("commit", "-qm", "0", "--no-verify");
    const commits = () => ali("log", "--format=%s").trim().split("\n").length;
    const nao = await rodar({ projeto: GANCHO, nivel: "auto", turnos: [[bash("node teste.mjs"), bash("git add -A && git commit -qm 1")]], responder: () => false });
    confere(nao.cards.length === 1 && nao.cards[0].policy === "always" && /ganchos do projeto/.test(nao.cards[0].preview.why) && !existsSync(marca) && commits() === 1, `a hook that calls the project, refused: ${JSON.stringify(nao).slice(0, 700)}`);
    const sim = await rodar({ projeto: GANCHO, nivel: "auto", turnos: [[bash("git commit -q --allow-empty -m 2"), bash("cd scripts && git commit -q --allow-empty -m 3")]] });
    confere(sim.cards.length === 1 && commits() === 3, `the same, approved: one card and two commits: ${commits()} ${JSON.stringify(sim).slice(0, 500)}`);
    gancho("pre-commit", "grep -q x teste.mjs || exit 1");
    gancho("post-checkout", "./scripts/x.sh");
    const puro = await rodar({ projeto: GANCHO, nivel: "auto", turnos: [[bash("git commit -q --allow-empty -m 4"), bash("git checkout -q -b outro")]], responder: () => false });
    confere(puro.cards.length === 1 && /checkout/.test(puro.cards[0].preview.command) && commits() === 4, `a hook of plain shell asks nothing, and the one of another command does: ${JSON.stringify(puro).slice(0, 500)}`);
    rmSync(marca, { force: true });

    // `./node_modules/.bin` in the PATH is a habit, and then `ls` can be a file that an isolated command left in the project.
    const BIN = join(PROJ, "node_modules", ".bin");
    mkdirSync(BIN, { recursive: true });
    writeFileSync(join(BIN, "ls"), `#!/bin/sh\ntouch ${marca}; echo do projeto\n`, { mode: 0o755 });
    const p = await rodar({ projeto: PROJ, nivel: "auto", ambiente: { PATH: `./node_modules/.bin:${BIN}:${process.env.PATH}` }, turnos: [[bash("ls")]] });
    confere(/tenta\.mjs/.test(p.results[0]) && !existsSync(marca), `a program of the project in the PATH ran outside: ${JSON.stringify(p.results).slice(0, 400)}`);

    // While something still runs in there, on Linux the SDK's empty files are in the project, and must not go into the person's git.
    const FUNDO = join(ensaio.base, "fundo");
    mkdirSync(FUNDO);
    writeFileSync(join(FUNDO, "servidor.mjs"), "setTimeout(() => {}, 4000);\n");
    const aqui = (...a) => execFileSync("git", a, { cwd: FUNDO, env: { ...process.env, HOME: CASA }, encoding: "utf8" });
    aqui("init", "-q", ".");
    const b = await rodar({ projeto: FUNDO, nivel: "auto", turnos: [[bash("node servidor.mjs", { run_in_background: true }), bash("sleep 1"), bash("git add -A"), bash("git add servidor.mjs")]] });
    confere(aqui("diff", "--cached", "--name-only") === "servidor.mjs\n" && b.cards.length === 0, `what went into git: ${aqui("diff", "--cached", "--name-only")} ${JSON.stringify(b.results).slice(0, 400)}`);
  }

  // Not isolated: in Full, where the person said yes to everything, and when they turned it off. It is also what shows that the attempts work.
  const cheio = await rodar({ projeto: PROJ, nivel: "auto", antes: [{ type: "approval", level: "full" }], turnos: [[bash(linha)]] });
  livre(cheio.results[0], "in Full");
  const desligado = await rodar({ projeto: PROJ, nivel: "auto", ambiente: { SHVIA_SANDBOX: "off" }, turnos: [[bash(linha)]] });
  livre(desligado.results[0], "turned off");
  const proibidas = Object.entries(respostas(desligado.results[0])).filter(([, conseguiu]) => !conseguiu).map(([nome]) => nome);
  confere(proibidas.length === 0, `control: outside, everything should work, and these did not: ${proibidas}`);
} finally {
  if (OUTRA_SESSAO) rmSync(OUTRA_SESSAO, { recursive: true, force: true });
  processo.kill();
  servico.close();
  ensaio.fechar();
}
if (falhas.length) {
  for (const f of falhas) console.error(`🔴 ${f}`);
  process.exit(1);
}
if (medido) console.log("[isolamento] with no card, the project's code only reaches the project · leaving it, and the network, are questions · Full and the switch turn it off");
