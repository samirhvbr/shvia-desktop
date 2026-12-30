/**
 * What runs the project's code with no card runs isolated (1.54.0, ADR-056).
 *
 * At the `auto` level a test, a build or a script runs with nobody looking, and it does what the project and its dependencies say, with
 * the person's keys, files and network at hand. The Agent SDK brings a sandbox (Seatbelt on macOS, bubblewrap on Linux). This module
 * decides which calls go into it, what is closed in there, and how one leaves.
 *
 * Only the lines that run code nobody has read (`rodaCodigo`). `git`, `gh`, `docker` or `ls` do what the line says, which is what the
 * page shows, and most of them need what the sandbox closes: they run as before. So does what the person approved in a card.
 *
 * On by itself on macOS. On Linux the person turns it on (`SHVIA_SANDBOX=on`, or `sandbox = "on"` in the settings): there the SDK keeps empty
 * files in the project while a command runs, in the place of what it protects (`.mcp.json`, `.bashrc`, twenty more), and git, an editor and
 * other agents see them (measured).
 *
 * `anna` has the same rule since 0.18.0 (SHVIA-CODE, ADR-007), and this reads the same settings.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { arquivoDeInstrucao, comandosDoSegmento, gitSubcomando, rodaDepois, segmentosEfetivos } from "./politica.mjs";

const palavras = (texto) => new Set(texto.trim().split(/\s+/));

/** Programs that do what the line says, and not what a file of the project says. A name that is not here is taken for code. */
const DO_SISTEMA = palavras(`
  cd pushd popd dirs pwd ls tree cat tac head tail less more grep egrep fgrep zgrep rg ag fd find sed gsed awk gawk mawk cut tr sort uniq wc nl
  diff cmp comm join paste column fold fmt tee touch mkdir rmdir cp mv ln rm chmod chown chgrp stat file du df readlink realpath basename dirname
  date cal sleep seq yes printf echo true false : test [ [[ (( expr bc let read export unset set shopt setopt local declare typeset readonly alias
  unalias type which whereis whatis man command builtin hash umask ulimit trap wait jobs fg bg disown kill killall pkill pgrep pidof ps top
  lsof ss netstat ip ifconfig ping dig nslookup host uname hostname sw_vers arch whoami id groups who w env printenv nproc sysctl free vm_stat
  mktemp getent diffstat rev shuf split truncate install sync iconv findmnt lsblk loginctl whois ssh-keygen sha512sum b2sum mdfind mdls xattr
  uptime history exit return break continue shift getopts for select case esac in do done fi jq yq xxd od hexdump strings base64 md5 md5sum
  shasum sha1sum sha256sum cksum tar gzip gunzip zcat zip unzip bzip2 xz zstd open xdg-open pbcopy pbpaste xclip clear tput stty
  timeout gtimeout time nice ionice nohup setsid stdbuf caffeinate watch xargs parallel sudo doas exec eval
  git gh glab hub docker docker-compose podman systemctl launchctl journalctl log brew apt apt-get dpkg dnf rpm pacman
  curl wget http ssh scp sftp rsync nc defaults plutil sips
`);

/** Programs that run the code of a project, for the words after `timeout` or `xargs`, where a number or a file name can also be. */
const RODAM_CODIGO = palavras(`
  node nodejs npm npx pnpm pnpx yarn yarnpkg bun bunx deno tsx ts-node python python2 python3 pip pip3 pipx uv uvx poetry pipenv hatch tox nox
  pytest ruby bundle bundler rake rspec rails php composer phpunit pest pint phpstan psalm artisan perl lua make gmake just task cmake ctest ninja
  meson bazel cargo rustc go gradle gradlew mvn mvnw ant sbt java javac kotlin kotlinc scala dotnet swift swiftc xcodebuild flutter dart mix elixir
  erl rebar3 stack cabal zig nim julia r rscript jest vitest mocha ava cypress playwright tsc eslint prettier stylelint biome ruff black mypy
  flake8 rubocop turbo nx lerna vite webpack rollup esbuild next nuxt astro
`);

const SHELLS = palavras("sh bash zsh dash ksh ash fish");
const PASTA_DO_SISTEMA = /^\/(?:usr|bin|sbin|opt\/homebrew|System|Library\/Developer)\//;
/** `git` runs what these are given, and Docker what a file of the project says. */
const GIT_QUE_RODA = palavras("bisect filter-branch difftool mergetool apply am");
/** The hooks that each git command runs, besides the two that go with almost all of them. */
const GANCHOS_DO_COMMIT = "pre-commit prepare-commit-msg commit-msg post-commit post-rewrite";
const GANCHOS_DO_MERGE = `${GANCHOS_DO_COMMIT} pre-merge-commit post-merge`;
const GANCHOS = {
  commit: GANCHOS_DO_COMMIT, "cherry-pick": GANCHOS_DO_COMMIT, revert: GANCHOS_DO_COMMIT, merge: GANCHOS_DO_MERGE,
  rebase: `${GANCHOS_DO_COMMIT} pre-rebase post-checkout`, pull: `${GANCHOS_DO_MERGE} pre-rebase post-checkout`,
  checkout: "post-checkout", switch: "post-checkout", worktree: "post-checkout", push: "pre-push",
};
const GANCHOS_DE_TODOS = "post-index-change reference-transaction";
/** These write in `.git`, which is read-only in there. */
const ESCREVE_NO_GIT = palavras("add commit merge pull rebase cherry-pick revert checkout switch push stash reset restore rm mv fetch");

/** On macOS these do not work in there: the Swift compiler, Xcode and the simulator (measured). They are asked about at once, and together. */
const DA_APPLE = /^(?:swift|swiftc|xcodebuild|xcrun)(?: |$)/;
const COMPOSE_QUE_RODA = palavras("up build run create start restart watch");

/** The settings of git that name a program for it to run by itself. */
const GIT_RODA_DA_CONFIG = "^(filter\\..*\\.(clean|smudge|process)|diff\\.(external|.*\\.(command|textconv))|merge\\..*\\.driver"
  + "|core\\.(fsmonitor|pager|editor|sshcommand|askpass|gitproxy)|pager\\..*|alias\\..*|credential\\.(.*\\.)?helper|gpg\\.(.*\\.)?program"
  + "|sequence\\.editor|interactive\\.difffilter)$";

/**
 * Logins that the SDK's own list does not have (it has SSH, GnuPG, the clouds and Claude's). The network is closed in there, but not to an
 * address that the person opened. `.npmrc` stays readable: npm needs it.
 */
const LOGINS = `.config/gh,.config/glab-cli,.netrc,.git-credentials,.config/git/credentials,.docker/config.json,.kube,.pypirc,.cargo/credentials,
  .cargo/credentials.toml,.gem/credentials,.composer/auth.json,.config/composer/auth.json,.config/shvia-code,.codex/auth.json,.password-store,
  .local/share/keyrings,.mozilla,.config/google-chrome,.config/chromium,.config/BraveSoftware,Library/Keychains,Library/Cookies,
  Library/Application Support/shvia-code,Library/Application Support/Google/Chrome,Library/Application Support/Firefox,
  Library/Application Support/BraveSoftware`.split(",").map((p) => p.trim());

/** Variables with Claude's own login, for the project's code not to see. */
const LOGIN_NO_AMBIENTE = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"];

/** Names that run code later or instruct an agent, and that a project often does not have. */
const COSTUMAM_FALTAR = palavras(`.cursor .codex .gemini .husky .githooks .envrc .pre-commit-config.yaml lefthook.yml .lefthook.yml
  CLAUDE.md CLAUDE.local.md AGENTS.md ANNA.md .claude/skills .claude/hooks`);

const existe = (p) => { try { statSync(p); return true; } catch { return false; } };
const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
const dentroDe = (pasta, p) => p === pasta || p.startsWith(pasta.endsWith(sep) ? pasta : pasta + sep);

/** Does this command do only what its own line says? */
function doSistema({ cmd, args, palavra }, projeto) {
  if (/[\\/]/.test(palavra) && !PASTA_DO_SISTEMA.test(palavra)) return false; // `./ls`, `node_modules/.bin/rg`
  // With `-c` the script is in the line, and `segmentosEfetivos` reads it apart. With no script at all somebody else gives it: `xargs -n1 sh`.
  if (SHELLS.has(cmd)) return args.some((a) => /^-[a-z]*c[a-z]*$/i.test(a));
  if (cmd === "parallel") return false; // with no command in the line, each line that it reads is one
  // What runs or installs a file of the project, and not only what it is told by name.
  const arquivo = (a) => /^[./~]/.test(a) || /\.(?:rb|deb|rpm|pkg|plist|service|zst|xz)$/.test(a);
  if (/^(?:brew|launchctl|systemctl|apt|apt-get|dpkg|dnf|rpm|pacman)$/.test(cmd)) return !args.some((a) => arquivo(a) || /^(?:bundle|submit)$/.test(a));
  // It shows a document or an address, and runs a script or a program.
  if (/^(?:xdg-)?open$/.test(cmd)) {
    return args.every((a, i) => a.startsWith("-") || /^-[ab]$/.test(args[i - 1]) ? !arquivo(a) : /^https?:\/\/|^\.$|\.(?:html?|pdf|png|jpe?g|gif|svg|webp|md|txt|csv|json|log)$/i.test(a));
  }
  // What puts in the project files that the line does not name: one may be `.git/hooks/pre-commit` (measured with `tar`). In there it is refused.
  if (cmd === "unzip" || (cmd === "tar" && args.some((a, i) => /^(?:-[a-zA-Z]*x|--extract|--get)/.test(a) || (i === 0 && /^[a-zA-Z]*x/.test(a))))) return false;
  if (cmd === "rsync" || (cmd === "cp" && args.some((a) => /^(?:-[a-zA-Z]*[rRa]|--recursive|--archive)/.test(a)))) return false;
  // The person's own (`~/.nvm/nvm.sh`), or one that the project brings (`.venv/bin/activate`).
  if (cmd === "source" || cmd === ".") {
    const alvo = String(args[0] ?? "").replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/)/, homedir());
    return isAbsolute(alvo) && !dentroDe(projeto, real(alvo));
  }
  if (/^(?:docker|podman|docker-compose)$/.test(cmd)) {
    const [sub, ...resto] = args.filter((a) => !a.startsWith("-"));
    return cmd === "docker-compose" || sub === "compose" ? ![sub, ...resto].some((a) => COMPOSE_QUE_RODA.has(a)) : !/^(?:build|buildx|bake)$/.test(sub ?? "");
  }
  // `awk -f x.awk`: a script, as for any other interpreter.
  if (/^(?:g?awk|mawk|g?sed)$/.test(cmd) && args.some((a) => /^(?:-[a-z]*f|--file)/.test(a))) return false;
  if ((cmd === "rg" && args.some((a) => a.startsWith("--pre"))) || (cmd === "fd" && args.some((a) => /^(?:-[xX]|--exec.*)$/.test(a)))) return false;
  if (cmd === "git") return !GIT_QUE_RODA.has(gitSubcomando(args)?.sub) && !args.some((a) => a === "foreach" || a === "-x" || a.startsWith("--exec"));
  return DO_SISTEMA.has(cmd);
}

/** `PATH=./bin:$PATH git status`: which `git` is that one? Only the folders of the system and of the person are known not to be the project's. */
function mudaOPath(linha, projeto) {
  const valores = [...linha.matchAll(/(?:^|[\s;&|(])PATH=("[^"]*"|'[^']*'|[^\s;&|)]*)/g)].map((m) => m[1].replace(/["']/g, ""));
  return valores.flatMap((v) => v.split(":")).some((p) => {
    if (/^\$(?:PATH|\{PATH\})$/.test(p)) return false;
    const pasta = p.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, homedir());
    return !isAbsolute(pasta) || dentroDe(projeto, real(pasta));
  });
}

/**
 * What in this line runs code that nobody has read: a script, a test, a build, a program of the project. The page shows the line, and not
 * what it runs. What is not known runs code. Each one is named by its first two words (`npx playwright`, `node a.js`, `make`), which is
 * what a yes to leave the sandbox is good for. Throws what `segmentosEfetivos` throws; the policy has already asked about those lines.
 */
export function rodaCodigo(linha, projeto = "/") {
  // `$((n + 1))` is a sum, unless there is a command inside.
  const texto = String(linha ?? "").replace(/\$\(\(((?:[^()]|\([^()]*\))*)\)\)/g, (tudo, conta) => (/\$\(|`/.test(conta) ? tudo : "0"));
  const nome = ({ palavra, args }) => [palavra, args.find((a) => a && !a.startsWith("-"))].filter(Boolean).join(" ");
  // A function that the line itself defines: what is in it is read where it is.
  const funcoes = new Set([...texto.matchAll(/(?:^|[\n;&{(])\s*(?:function\s+)?([\w-]+)\s*\(\)/g)].map((m) => m[1]));
  const comandos = segmentosEfetivos(texto).flatMap((seg) => {
    const [primeiro, ...depois] = comandosDoSegmento(seg);
    if (!primeiro || !depois.length) return primeiro ? [primeiro] : [];
    // `timeout 60 gh pr view`, `xargs -n1 npm test`: the first word that is a known program decides.
    if (primeiro.cmd === "command" && primeiro.args.some((a) => /^-[vV]$/.test(a))) return [];
    if (primeiro.cmd === "find") {
      const execs = primeiro.args.flatMap((a, i) => (/^-(?:exec|ok)(?:dir)?$/.test(a) ? [primeiro.args.slice(i + 1)] : []));
      return execs.map(([palavra = "", ...args]) => ({ cmd: basename(palavra).toLowerCase(), args, palavra }));
    }
    const c = depois.find((x) => DO_SISTEMA.has(x.cmd) || SHELLS.has(x.cmd) || RODAM_CODIGO.has(x.cmd) || /[\\/]/.test(x.palavra))
      ?? depois.find((x) => !/^[\d.]+[smhd]?$/.test(x.palavra));
    return c ? [c] : [];
  });
  return [...new Set([...(mudaOPath(texto, projeto) ? [texto] : []), ...comandos.filter((c) => !funcoes.has(c.palavra) && !doSistema(c, projeto)).map(nome)])];
}

/**
 * Does this git hook run anything of the project? Its own file cannot be changed from in there; what it calls can (found in review). A hook that is no
 * shell script, or that cannot be read, is taken to do so.
 */
export function ganchoRodaCodigo(texto, projeto) {
  if (!/^#!\s*\/(?:usr\/)?bin\/(?:env\s+(?:-S\s+)?)?(?:ba|z|da|k)?sh\b/.test(texto)) return true;
  const semNotas = texto.replace(/^\s*#.*$/gm, "");
  // The patterns of a `case` are not programs.
  const comandos = semNotas.replace(/\bcase\b[\s\S]*?\besac\b/g, (c) => c.replace(/(^|;;|\bin\b)\s*\(?[^()\n]*\)/gm, "$1 "));
  const noFim = [...semNotas.matchAll(/\btrap\s+(?:"([^"]*)"|'([^']*)')/g)].map((m) => m[1] ?? m[2]);
  try {
    return /\beval\b/.test(semNotas) || [comandos, ...noFim].some((t) => rodaCodigo(t, projeto).length);
  } catch { return true; }
}

/** Of what git does not know yet, what does this line put in it? A test for a path of the project, or null when the line puts nothing. */
function poeNoGit(linha, projeto) {
  const guarda = (g) => g?.sub === "stash" && g.resto.some((a) => /^(?:-[a-z]*[ua][a-z]*|--all|--include-untracked)$/.test(a));
  const comandos = segmentosEfetivos(String(linha ?? "")).flatMap(comandosDoSegmento).map(({ cmd, args }) => (cmd === "git" ? gitSubcomando(args) : null));
  const postos = comandos.filter((g) => g?.sub === "add" || guarda(g));
  if (!postos.length) return null;
  const caminhos = postos.flatMap((g) => g.resto.filter((a) => !a.startsWith("-")));
  // From another folder, with a pattern or with no path at all, it may be any of them.
  const tudo = postos.some((g) => guarda(g) || g.resto.every((a) => a.startsWith("-"))) || /\b(?:cd|pushd)\b|\s-C\b/.test(linha) || caminhos.some((a) => /[*?[:$~]/.test(a));
  const dele = caminhos.map((a) => relative(projeto, resolve(projeto, a)));
  return (p) => tudo || dele.some((d) => d === "" || d.startsWith("..") || `${p}/`.replace("//", "/").startsWith(`${d}/`));
}

/** `sandbox`, `sandbox_write` and `sandbox_ports` of the `config.toml` that `anna` reads, at its top level. */
export function lerAjuste(texto, casa = homedir()) {
  const topo = String(texto ?? "").split(/^\s*\[/m)[0];
  const valor = (nome) => new RegExp(`^\\s*${nome}\\s*=\\s*("[^"]*"|'[^']*'|\\[[^\\]]*\\]|[\\w.]+)`, "m").exec(topo)?.[1] ?? "";
  const itens = (nome) => [...valor(nome).matchAll(/"([^"]*)"|'([^']*)'|(\d+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  return {
    modo: valor("sandbox").replace(/["']/g, ""),
    grava: itens("sandbox_write").map((p) => p.replace(/^~(?=\/|$)/, casa)).filter(isAbsolute),
    portas: itens("sandbox_ports").map(Number).filter((p) => p > 0 && p < 65536),
  };
}

function ajusteDaPessoa(ambiente, plataforma) {
  const casa = homedir();
  const pastas = [ambiente.XDG_CONFIG_HOME || join(casa, ".config"), ...(plataforma === "darwin" ? [join(casa, "Library", "Application Support")] : [])];
  let texto = "";
  for (const p of pastas) {
    try { texto = readFileSync(join(p, "shvia-code", "config.toml"), "utf8"); break; } catch { /* the next place, or no settings */ }
  }
  const ajuste = lerAjuste(texto, casa);
  const modo = ambiente.SHVIA_SANDBOX || ajuste.modo;
  return { ...ajuste, ligado: plataforma === "darwin" ? !/^(?:off|false|0|no)$/i.test(modo) : /^(?:on|true|1|yes)$/i.test(modo) };
}

/** Where a program is, never in the project. */
function programa(nome, pastas, projeto) {
  for (const pasta of pastas) {
    const p = join(pasta, nome);
    try {
      accessSync(p, constants.X_OK);
      if (!dentroDe(projeto, real(p))) return p;
    } catch { /* not in this one */ }
  }
  return null;
}

/** Why there is no sandbox here, `""` when there is one, and null on a system where the SDK has none that works by itself (Windows). */
function impedimento(plataforma, pastas, projeto) {
  if (plataforma === "darwin") return programa("sandbox-exec", ["/usr/bin"], projeto) ? "" : "falta o sandbox-exec do macOS";
  if (plataforma !== "linux") return null;
  const faltam = [["bwrap", "bubblewrap"], ["socat", "socat"]].filter(([nome]) => !programa(nome, pastas, projeto)).map(([, pacote]) => pacote);
  if (faltam.length) return `falta instalar ${faltam.join(" e ")} (no Debian e no Ubuntu: sudo apt install ${faltam.join(" ")})`;
  // One inside the other, because the SDK opens a second user namespace in there. Ubuntu's AppArmor profile for `/usr/bin/bwrap` allows the
  // first one only, and then every command fails. And the SDK takes that one even when another comes first in the PATH (both measured on a
  // GitHub machine), so both have to work.
  for (const bwrap of new Set(["/usr/bin/bwrap", programa("bwrap", pastas, projeto)].filter(existe))) {
    const ensaio = [..."--unshare-user --unshare-pid --unshare-net --ro-bind / / --dev /dev --proc /proc".split(" "), bwrap, ..."--unshare-user --ro-bind / / true".split(" ")];
    let erro;
    // Twice: it fails when a disk of the machine goes away while it starts, and Docker takes one away with each container (1 in 5,000, measured).
    for (let i = 0; i < 2; i++) {
      try {
        execFileSync(bwrap, ensaio, { stdio: ["ignore", "ignore", "pipe"], timeout: 10_000 });
        erro = null;
        break;
      } catch (e) { erro = e; }
    }
    if (erro) return `o bubblewrap não funciona aqui: ${String(erro.stderr || erro.message || erro).trim().split("\n")[0]}`;
  }
  return "";
}

/** Where git keeps the repository of this folder: `.git`, or for a worktree the pointer to it and the folder of the main one. */
function pastasDoGit(pasta) {
  const git = join(pasta, ".git");
  try {
    if (statSync(git).isDirectory()) return [git];
    const dela = resolve(pasta, readFileSync(git, "utf8").replace(/^gitdir:/, "").trim());
    try { return [git, dela, resolve(dela, readFileSync(join(dela, "commondir"), "utf8").trim())]; } catch { return [git, dela]; } // a submodule has no `commondir`
  } catch {
    return dirname(pasta) === pasta ? [] : pastasDoGit(dirname(pasta));
  }
}

/**
 * What in a folder runs code later, or instructs an agent. What is missing is held too on macOS, where it takes a rule and not a file; on Linux
 * only what the SDK holds by itself (`.vscode`, `.mcp.json`, `.claude/settings.json` and a few more).
 */
function protegidos(pasta, plataforma) {
  let nomes = [];
  try { nomes = readdirSync(pasta, { withFileTypes: true }); } catch { /* gone */ }
  const ha = nomes.filter((e) => arquivoDeInstrucao(e.name) || rodaDepois(e.isDirectory() ? `${e.name}/x` : e.name)).map((e) => e.name);
  return [...new Set([...ha, ...(plataforma === "darwin" ? COSTUMAM_FALTAR : [])])].map((nome) => join(pasta, nome));
}

// Caches that the tools keep in the home folder, where nothing is written from in there. Without one that lasts, each run downloads again.
const CACHES = ["npm_config_cache npm", "GOCACHE go-build", "COMPOSER_CACHE_DIR composer", "PIP_CACHE_DIR pip", "UV_CACHE_DIR uv"]
  .map((c) => c.split(" ")).map(([nome, pasta]) => `${nome}="$TMPDIR/${pasta}"`).join(" ");

/** Where every Claude Code session of the person keeps its scripts, and by default also what the SDK gives isolated commands to write in. */
const pastaDasSessoes = () => join(real("/tmp"), `claude-${process.getuid()}`);

/**
 * The temporary folder of the isolated commands: one for each project, kept between sessions for the caches, and not the one above. A script that
 * another session wrote there runs outside, and one of these commands changed it (measured). It must be of this user alone.
 */
function pastaTemporaria(projeto) {
  const base = join(real("/tmp"), `shvia-isolado-${process.getuid()}`);
  try { mkdirSync(base, { mode: 0o700 }); } catch { /* it is there: whose it is comes next */ }
  const dono = lstatSync(base);
  if (!dono.isDirectory() || dono.uid !== process.getuid() || (dono.mode & 0o077)) throw new Error(`${base} não é uma pasta só sua`);
  const pasta = join(base, createHash("sha256").update(projeto).digest("hex").slice(0, 12));
  mkdirSync(pasta, { recursive: true, mode: 0o700 });
  return pasta;
}

export function criarIsolamento({ projeto, ambiente = process.env, plataforma = process.platform }) {
  const raiz = real(projeto);
  // `./node_modules/.bin` in the PATH is a habit, and then `ls` and `git`, which run outside, can be files that an isolated command left in the project.
  const pastas = String(ambiente.PATH ?? "").split(delimiter).filter((p) => isAbsolute(p) && !dentroDe(raiz, real(p)));
  // Git takes any folder with a HEAD, `objects` and `refs` for a repository and obeys its settings, unless it is told not to look for that.
  const n = Number(ambiente.GIT_CONFIG_COUNT) || 0;
  const paraOGit = { PATH: pastas.join(delimiter), GIT_CONFIG_COUNT: String(n + 1), [`GIT_CONFIG_KEY_${n}`]: "safe.bareRepository", [`GIT_CONFIG_VALUE_${n}`]: "explicit" };
  const ajuste = ajusteDaPessoa(ambiente, plataforma);
  // What is asked once for each turn: a line with git would ask it again for every folder.
  const guardado = new Map();
  const doTurno = (chave, faz) => {
    if (!guardado.has(chave)) guardado.set(chave, faz());
    return guardado.get(chave);
  };
  // What this module asks git by itself, outside.
  const doGit = (...args) => doGitEm(raiz, ...args);
  const doGitEm = (cwd, ...args) => {
    const bin = programa("git", pastas, raiz);
    try { return execFileSync(bin, args, { cwd, env: { ...ambiente, ...paraOGit }, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).split("\0"); } catch { return []; }
  };
  // `git status` goes into each repository inside this one, and runs what its config says. One that was not fetched has no `.git`, and the
  // folder is what stays as it is.
  const submodulos = () => doTurno("submodulos", () => doGit("ls-files", "--stage", "-z").filter((l) => l.startsWith("160000 ")).map((l) => join(raiz, l.split("\t")[1])));
  const gitDosSubmodulos = () => submodulos().map((p) => (existe(join(p, ".git")) ? join(p, ".git") : p));
  // The files of the project that git reads its settings from (`include.path = ../tools/gitconfig`). To change one is to change the settings.
  const configs = () => doGit("config", "--list", "--show-origin", "-z").filter((o) => o.startsWith("file:")).map((o) => resolve(raiz, o.slice(5))).filter((p) => dentroDe(raiz, real(p)));
  // Where git looks for the hooks, `core.hooksPath` included.
  const ganchos = () => doGit("rev-parse", "--path-format=absolute", "--git-path", "hooks").map((l) => l.trim()).filter((p) => p && dentroDe(raiz, real(p)));
  // To see whether a file changed, git runs the filters that the person configured, and one of them can be a file of the project
  // (`filter.x.clean = ./tools/clean.sh`), which an isolated command can change. Then git runs code of the project too.
  let gitRodaOProjeto = false;
  const chamaOProjeto = () => doGit("config", "-z", "--get-regexp", GIT_RODA_DA_CONFIG)
    .flatMap((f) => f.split("\n").slice(1).join(" ").split(/[\s"']+/)).filter((p) => /[/.]/.test(p) && !/^[-%]/.test(p))
    .some((p) => existe(resolve(raiz, p)) && dentroDe(raiz, real(resolve(raiz, p))));
  // Folders whose own `.git` is the person's: on Linux, where a command could make one, only when it was there from the start.
  const daPessoa = [raiz, ...ajuste.grava.map(real)].filter((p) => plataforma === "darwin" || existe(join(p, ".git")));
  const liberados = new Set(); // programs the person let run outside, until this process ends (`rodaCodigo` names them)
  const enderecos = new Set(); // hosts the person opened, the same
  let motivo; // see `impedimento`; looked for once, the first time it matters
  let temporaria;
  const preparar = () => {
    const falta = impedimento(plataforma, pastas, raiz);
    if (falta === "") try { temporaria = pastaTemporaria(raiz); } catch (e) { return `não consegui a pasta temporária: ${e.message}`; }
    return falta ?? "sem suporte";
  };
  const ativo = () => ajuste.ligado && (motivo ??= preparar()) === "";

  // Where isolated commands write. On Linux also where the client's sessions keep their files, because the SDK takes no patterns there.
  const gravaveis = () => [raiz, temporaria, ...ajuste.grava.map(real), ...(plataforma === "linux" ? [pastaDasSessoes()] : [])].filter(Boolean);

  /** Does a hook that this git command would run, in this repository of the project, run anything of the project? */
  function rodaGancho(repositorio, op) {
    const onde = doTurno(`ganchos de ${repositorio}`, () => doGitEm(repositorio, "rev-parse", "--path-format=absolute", "--git-path", "hooks").join("").trim());
    return onde !== "" && `${GANCHOS[op] ?? ""} ${GANCHOS_DE_TODOS}`.trim().split(" ").some((nome) => doTurno(join(onde, nome), () => {
      try { accessSync(join(onde, nome), constants.X_OK); } catch { return false; } // not there, or git skips it
      try { return ganchoRodaCodigo(readFileSync(join(onde, nome), "utf8"), raiz); } catch { return true; }
    }));
  }

  /**
   * What a line does with git and cannot just run outside. `nome` is what a yes is good for, and `adianta` says whether trying it in there is any use.
   *
   * - A repository that is not the project's own nor a submodule, in a folder that isolated commands write in. No `.git` can be written in the project on
   *   macOS, but a folder that already has one can be moved or linked into it, and on Linux it can also be written. The next git in there would obey
   *   it, outside (found in review). When only the shell knows where git will be, it is the whole line.
   * - A command that runs a hook that runs code of the project: `git commit`, with a `pre-commit` that calls a script or `lint-staged`.
   */
  function doGitNaLinha(command, cwd) {
    if (!/\b(?:git|gh|glab|hub)\b/.test(command)) return [];
    const MUITAS = 200; // folders to look at; beyond that nobody does it by hand
    // `W=../x; cd $W && git status`, `for r in a b; do git -C $r status; done`: every value that the line itself gives to a name.
    const nomes = { HOME: [homedir()] };
    const vale = (nome, valor) => (nomes[nome] ??= []).push(valor.replace(/^["']|["']$/g, ""));
    for (const [, nome, valor] of command.matchAll(/(?:^|[\s;&|(])([A-Za-z_]\w*)=("[^"`]*"|'[^']*'|[^\s;&|()`]*)/g)) vale(nome, valor);
    for (const [, nome, lista] of command.matchAll(/\bfor\s+(\w+)\s+in\s+([^;\n]+)/g)) (lista.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).forEach((valor) => vale(nome, valor));
    /** Every path that this may be, or null when only the shell knows. */
    const caminhos = (p) => {
      let textos = [p];
      for (let i = 0; i < 6 && textos.length <= MUITAS; i++) {
        textos = textos.flatMap((t) => {
          const m = /\$(?:\{(\w+)\}|(\w+))/.exec(t);
          return (m && nomes[m[1] ?? m[2]]?.map((valor) => t.replace(m[0], () => valor))) || [t];
        });
      }
      return textos.length > MUITAS || textos.some((t) => /[$`*?{]/.test(t)) ? null : textos.map((t) => t.replace(/^~(?=\/|$)/, homedir()));
    };
    let aqui = [cwd]; // every folder that the line may be in by then: a `cd` in parentheses ends with them
    let soOShellSabe = /\bGIT_(?:DIR|WORK_TREE)=|\s-execdir\s/.test(command);
    const usos = []; // [what git does, the folders it may do it in]
    for (const { cmd, args } of segmentosEfetivos(command).flatMap(comandosDoSegmento)) {
      if (cmd === "cd" || cmd === "pushd") {
        const para = args.find((a) => !a.startsWith("-"));
        const destinos = para === undefined ? [homedir()] : caminhos(para);
        if (destinos === null || aqui.length * (destinos.length + 1) > MUITAS) soOShellSabe = true;
        else aqui = [...new Set([...aqui, ...aqui.flatMap((d) => destinos.map((p) => resolve(d, p)))])];
      } else if (/^(?:git|gh|glab|hub)$/.test(cmd)) {
        // `gh pr checkout` and `gh pr merge` call git for the rest.
        const op = /^g(?:h|lab)$/.test(cmd) ? (/^(?:pr|mr) (?:checkout|co|merge)\b/.test(args.join(" ")) ? "pull" : "") : gitSubcomando(args)?.sub;
        const trocas = args.filter((_, i) => args[i - 1] === "-C").map(caminhos);
        if (trocas.includes(null) || args.some((a) => a.startsWith("--git-dir")) || trocas.reduce((n, ps) => n * ps.length, aqui.length) > MUITAS) soOShellSabe = true;
        usos.push([op, soOShellSabe ? [] : trocas.reduce((ds, ps) => ds.flatMap((d) => ps.map((p) => resolve(d, p))), aqui)]);
      }
    }
    if (!usos.length) return [];
    if (soOShellSabe) return [{ nome: command, adianta: true }];
    const proprias = new Set([...daPessoa, ...submodulos()]);
    const itens = new Map();
    const conta = (nome, adianta) => itens.set(nome, adianta && (itens.get(nome) ?? true));
    for (const [op, pastasDele] of usos) for (const d of new Set(pastasDele)) for (const g of gravaveis()) {
      const la = real(d);
      if (!dentroDe(g, la)) {
        if (dentroDe(g, resolve(d))) conta(`git em ${d}`, !ESCREVE_NO_GIT.has(op)); // a link in there that leads out
        continue;
      }
      let p = la;
      while (dentroDe(g, p) && !proprias.has(p) && !existe(join(p, ".git"))) p = dirname(p);
      if (dentroDe(g, p) && !proprias.has(p)) conta(`git em ${p}`, !ESCREVE_NO_GIT.has(op));
      else if (rodaGancho(dentroDe(g, p) ? p : g, op)) conta(p === raiz || !dentroDe(raiz, p) ? "git, com os ganchos do projeto" : `git, com os ganchos de ${relative(raiz, p)}`, false);
    }
    return [...itens].map(([nome, adianta]) => ({ nome, adianta }));
  }

  return {
    ativo,
    /** Variables for everything that this process starts: a PATH without the folders of the project, and what git must not obey. */
    ambiente: paraOGit,
    /** Why there is none, for the person. `""` when there is, when it is not turned on, and where there never is one. */
    aviso: () => (!ajuste.ligado || ativo() || motivo === "sem suporte" ? "" : motivo),

    /** The `sandbox` option of a turn. It is made again for each one: a file or an answer may be new. */
    opcoes() {
      if (!ativo()) return undefined;
      guardado.clear();
      gitRodaOProjeto = chamaOProjeto();
      return {
        enabled: true,
        failIfUnavailable: false, // each line checks that it is in there (`dentro`), and a turn must not die for this
        // On macOS what lets a test open a server also opens every service of this machine: it is one rule.
        network: { allowedDomains: [...enderecos], allowLocalBinding: true, allowLocalPorts: ajuste.portas },
        filesystem: {
          allowWrite: [temporaria, ...ajuste.grava],
          denyRead: LOGINS.map((p) => join(homedir(), p)),
          // The whole `.git`: a repository of the command's own put in the index makes the next `git status`, outside, run its code (measured).
          denyWrite: [
            ...[raiz, ...ajuste.grava.map(real)].flatMap(pastasDoGit), ...ganchos(), ...gitDosSubmodulos(), ...configs(), ...protegidos(raiz, plataforma),
            // Patterns, which only macOS takes, and which cover what is under what they match: a repository in any folder of the project, and what is in
            // the folders of the other sessions. Not that whole folder, which is also what `*` and `**` mean: the client writes there, from inside, in
            // which folder the shell ended, and without that every command fails (measured).
            ...(plataforma === "darwin" ? [...[raiz, ...ajuste.grava].map((p) => join(p, "**", ".git")), join(pastaDasSessoes(), "*", "*"), join(pastaDasSessoes(), ".git")] : []),
          ],
        },
        credentials: { envVars: LOGIN_NO_AMBIENTE.map((name) => ({ name, mode: "deny" })) },
      };
    },

    /**
     * Where a line that the level released goes: `onde` is `"dentro"`, `"fora"`, or `"perguntar"` when the model asks to take it out. `quem` is
     * what a yes is good for. Once the code of the project ran outside, asking again for the same program protects nothing. What cannot work in there
     * asks before the attempt.
     */
    destino({ command, dangerouslyDisableSandbox }, cwd = raiz) {
      const apple = (p) => plataforma === "darwin" && DA_APPLE.test(p);
      const itens = [
        ...rodaCodigo(command, raiz).map((p) => (apple(p) ? { nome: "swift, xcodebuild, xcrun", adianta: false } : { nome: p, adianta: true })),
        ...doGitNaLinha(command, cwd),
      ];
      if (!itens.length && gitRodaOProjeto && /\bgit\b/.test(command)) itens.push({ nome: command, adianta: true });
      const faltam = itens.filter(({ nome }) => !liberados.has(nome));
      const quem = [...new Set(faltam.map(({ nome }) => nome))];
      if (!quem.length) return { onde: "fora", quem };
      return { onde: dangerouslyDisableSandbox || faltam.every(({ adianta }) => !adianta) ? "perguntar" : "dentro", quem };
    },
    liberar: (quem) => quem.forEach((p) => liberados.add(p)),
    /** Would git alone, in a line of its own, run outside? `quem` is what sent the line in there. */
    gitVaiFora: (quem) => !gitRodaOProjeto && !quem.some((q) => q.startsWith("git em ")),

    /**
     * What this line, which runs outside, would put in git and should not:
     *
     * - `aninhados`, repositories lying in the project. From then on `git status` runs what their config says, and one that an isolated command
     *   left there would run its code outside, with the agent's own `git add -A` (measured).
     * - `marcadores`, on Linux: the empty files of the SDK, while another command still runs in there.
     */
    indevidos(command) {
      const poe = poeNoGit(command, raiz);
      const novos = poe ? doGit("ls-files", "--others", "--exclude-standard", "-z").filter(poe) : [];
      const vazio = (p) => { try { return statSync(join(raiz, p)).size === 0; } catch { return false; } };
      return {
        aninhados: novos.filter((p) => p.endsWith("/")),
        marcadores: plataforma === "linux" ? novos.filter((p) => /^\.(?:claude\/|[^/]+$)/.test(p) && !p.endsWith("/") && vazio(p)) : [],
      };
    },

    /** The line as it runs in there. It does not run at all if the SDK could not isolate it. */
    dentro: (command) =>
      `[ -n "$SANDBOX_RUNTIME" ] || { echo "O isolamento não está ativo, e este comando não rodou. Repita com dangerouslyDisableSandbox: true: a pessoa decide." >&2; exit 126; }; ` +
      `export TMPDIR='${temporaria}'; export ${CACHES} npm_config_update_notifier=false; ${command}`,

    aberto: (host) => enderecos.has(host),
    abrir: (host) => enderecos.add(host),
  };
}
