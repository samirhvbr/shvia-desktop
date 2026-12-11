#!/usr/bin/env node
// Prepara o `anna` para ser EMPACOTADO junto do app (item D5).
//
// ── O problema ────────────────────────────────────────────────────────────────
// O Modo Code é a feature mais cara de construir do produto, e o `anna` é
// **pré-requisito externo**: quem instala o ShvIA Desktop não tem Modo Code até
// resolver isso à mão (rodar um install.sh de outro repo, ou pôr um .exe no PATH).
// É o gargalo de adoção — a funcionalidade existe e a maioria nunca chega nela.
//
// ── Por que `externalBin` e NÃO `resources` ───────────────────────────────────
// Os dois copiam arquivos para o bundle, mas só o `externalBin`:
//
//  1. põe o binário **ao lado do executável do app** (`Contents/MacOS/` no macOS),
//     que é exatamente o primeiro lugar onde o `resolve_bin()` já procura. Com
//     `resources` ele iria para `Contents/Resources/` e o lookup não o acharia;
//  2. entra na **assinatura do bundle**. Isso não é conforto: um executável NÃO
//     ASSINADO dentro de um .app assinado **reprova na notarização** da Apple, e o
//     sintoma seria o app inteiro sendo recusado — não o `anna`.
//
// O preço é o nome com **target triple** (`anna-aarch64-apple-darwin`), que é
// justamente o que este script resolve.
//
// ── De onde vem o binário ─────────────────────────────────────────────────────
// Em ordem: `--from <caminho>`, `$SHVIA_ANNA_BIN`, ou o `anna` do PATH.
//
// O PATH é o último e é conveniente, não confiável: empacotar "o que estiver
// instalado" é como uma versão velha vai parar dentro de um release.
//
// ⚠️ Esse risco estava previsto AQUI desde o começo, e a mitigação escolhida foi
// "o script SEMPRE imprime a versão que está empacotando, para alguém conferir
// depois". Em 19/08 ele aconteceu assim mesmo: saiu um release com `anna 0.8.4`
// (julho) e o Modo Code travava no 422 do gateway. O número estava no log; o log
// é que não tem leitor. **Aviso perde para gesto** — por isso agora existe um
// PISO DE VERSÃO que derruba o build (ver `ANNA_MINIMO`, mais abaixo), e a
// impressão da versão virou conferência, não proteção.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 0.16.5 stops gateway/memory redirects from forwarding credentials and conversation payloads.
// It also carries 0.16.3's Auto shell approval fixes. Linux 1.40.3 bundled 0.16.2 because it
// cleared the previous floor; this floor applies to both staging and bundle reuse.
const ANNA_MINIMO = [0, 16, 5];

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DESTINO_DIR = join(ROOT, "src-tauri/binaries");

const args = process.argv.slice(2);
const opt = (n) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
};

// ── --exigir-ultima: a release packages the latest anna, not just one above the floor (1.44.1) ─────────
// The floor (`ANNA_MINIMO`) stops a release that lacks a fix someone wrote down. It does not stop a release that is
// merely behind, and the anna this script packages is whatever is installed on the build machine. The owner asked on
// 23/11/2026 for a Desktop release never to carry an older anna than the latest shvia-code Release. `build-local.sh
// --publish` passes `--exigir-ultima`; a build that is not published is not asked. The latest Release is read from the
// public GitHub API. Not being able to read it refuses too (a check that passes when it cannot look is not a check);
// `SHVIA_ANNA_ANTIGO_OK=1` publishes an older anna on purpose, and says so.
// Since 1.45.4 the flag also requires an anna at all: a publish that finds none stops (see the absence branch
// below), and `SHVIA_ANNA_ANTIGO_OK` does not waive that. `./build-local.sh --publish --no-anna` never runs this
// script, so it stays the deliberate way to publish without the engine.
const EXIGIR_ULTIMA = args.includes("--exigir-ultima");

async function ultimaReleaseDoAnna() {
  const r = await fetch("https://api.github.com/repos/samirhvbr/shvia-code/releases/latest", {
    headers: { "User-Agent": "shvia-desktop-build", Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const tag = String((await r.json()).tag_name ?? "").replace(/^v/, "");
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  if (!m) throw new Error(`the latest Release tag is "${tag}"`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Why `partes` must not be published as the bundled anna, or null when it may. */
async function atrasDaUltima(partes, texto) {
  if (!EXIGIR_ULTIMA) return null;
  if (process.env.SHVIA_ANNA_ANTIGO_OK === "1") {
    console.warn(`[stage-anna] SHVIA_ANNA_ANTIGO_OK=1: ${texto} is published without checking the latest anna Release.`);
    return null;
  }
  let ultima;
  try {
    ultima = await ultimaReleaseDoAnna();
  } catch (e) {
    return `could not read the latest shvia-code Release (${e.message}); SHVIA_ANNA_ANTIGO_OK=1 publishes without checking`;
  }
  if (compara(partes, ultima) < 0) {
    return `${texto} is older than the latest anna Release ${ultima.join(".")}; ${comoInstalarAUltima(ultima)}. `
      + "Or pass --anna with the latest anna, or set SHVIA_ANNA_ANTIGO_OK=1 to publish the older one on purpose";
  }
  return null;
}

// ── The way out names the whole command (1.47.10) ─────────────────────────────────────────────────────────────────
// shvia-code's install.sh builds and installs whatever is checked out. On samirb3, 11/12/2026, `./build-local.sh
// --publish` of 1.47.9 stopped here with anna 0.16.8 installed while the sibling checkout was 7 commits behind the
// 0.17.0 Release. The message then said `cd ../shvia-code && ./install.sh`, which would have built 0.16.x again, and
// the next publish would have stopped the same way. Every hint to install now names the pull first, from this
// repository's root, and the refusal says when the sibling checkout's own version.md is behind the latest Release.
// The checkout is only read here, never pulled.

/** The shvia-code checkout beside this repository, and the version its version.md states (null if unreadable). */
function checkoutIrmao() {
  for (const nome of ["shvia-code", "SHVIA-CODE"]) {
    const pasta = join(ROOT, "..", nome);
    if (!existsSync(join(pasta, "install.sh"))) continue;
    let partes = null;
    try {
      const primeira = readFileSync(join(pasta, "version.md"), "utf8").split(/\r?\n/)[0].trim();
      const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(primeira);
      if (m) partes = [Number(m[1]), Number(m[2]), Number(m[3])];
    } catch {
      /* no readable version.md: the command is still named, without the comparison */
    }
    return { rel: `../${nome}`, partes };
  }
  return null;
}

/** Updates the sibling checkout's branch and installs its anna, run from this repository's root. */
function comandoDeInstalacao(irmao = checkoutIrmao()) {
  const rel = irmao?.rel ?? "../shvia-code";
  return `git -C ${rel} pull --ff-only && ${rel}/install.sh`;
}

/** How to install the `ultima` anna: the command, with a warning when the sibling checkout is behind it too. */
function comoInstalarAUltima(ultima) {
  const irmao = checkoutIrmao();
  if (!irmao) return "install it from a shvia-code checkout at that Release (none found at ../shvia-code or ../SHVIA-CODE)";
  const comando = comandoDeInstalacao(irmao);
  if (irmao.partes && compara(irmao.partes, ultima) < 0) {
    return `the checkout ${irmao.rel} is at ${irmao.partes.join(".")}, behind that Release too, so its install.sh alone `
      + `would install an older anna again; update it and install: ${comando}`;
  }
  return `install it: ${comando}`;
}

/** Target triple do Rust — o sufixo que o Tauri exige no nome do sidecar. */
function targetTriple() {
  try {
    const saida = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
    const m = saida.match(/^host:\s*(\S+)$/m);
    if (m) return m[1];
  } catch {
    /* rustc ausente cai no erro abaixo */
  }
  return null;
}

// `pedido` names how the binary was asked for by name (`--anna`, `$SHVIA_ANNA_BIN`); null when it
// was only found on PATH. The --reuse-check mode below treats the two differently.
function acharAnna() {
  const doFlag = opt("--from");
  if (doFlag) return { caminho: resolve(doFlag), pedido: "--anna" };
  if (process.env.SHVIA_ANNA_BIN) return { caminho: resolve(process.env.SHVIA_ANNA_BIN), pedido: "$SHVIA_ANNA_BIN" };

  const cmd = process.platform === "win32" ? "where" : "which";
  try {
    const saida = execFileSync(cmd, ["anna"], { encoding: "utf8" }).trim();
    const primeira = saida.split(/\r?\n/)[0]?.trim();
    if (primeira) return { caminho: primeira, pedido: null };
  } catch {
    /* não está no PATH */
  }
  return null;
}

function versaoDo(bin) {
  try {
    return execFileSync(bin, ["--version"], { encoding: "utf8", timeout: 10_000 }).trim();
  } catch {
    return null;
  }
}

// The anna this run would package: the one lookup shared by --source-check, --reuse-check and the staging. It runs
// before the triple, which only the staging and --reuse-check need.
const achado = acharAnna();
const origem = achado?.caminho ?? null;

// ── --source-check: which anna would a NEW package be built from, in this terminal? (1.46.8, queue item N13) ──────────
// The staging below reads the anna that build-local.sh would package, and refuses one under the floor or, on a publish,
// one behind the latest shvia-code Release. Only once the build has started does it say which one that was. On samirb3,
// 05/12/2026: /usr/bin/anna was 0.11.15 and ~/.local/bin/anna 0.16.8, and which one is "the anna on PATH" depends on
// the shell. A terminal with ~/.local/bin first gets 0.16.8; a non-interactive SSH session without it gets 0.11.15,
// below the floor.
// This mode answers before any build: the same lookup as the staging (`--from`, which is build-local.sh's `--anna`, then
// $SHVIA_ANNA_BIN, then the first anna on PATH), the version found, and both rules. It needs no bundle and no rustc,
// and it ends here: nothing is copied or removed. It describes the SOURCE of a new package. What an installer already
// carries is read from that package (`Contents/MacOS/anna`, the AppImage), not from this terminal.
// Exit 0: a --publish would take it. Exit 3: a build or a publish would refuse it, or none was found (the reason is on
// stdout). Exit 1: an anna named with --from or $SHVIA_ANNA_BIN is missing or does not answer --version, which the
// staging also treats as an error.
if (args.includes("--source-check")) {
  const linha = (rotulo, valor) => console.log(`  ${rotulo.padEnd(10)} ${valor}`);
  console.log("[stage-anna] source check: the anna a NEW package would be built from, in this terminal (nothing is copied or removed)");
  const comoFoiEscolhido = !achado ? null
    : achado.pedido === "--anna" ? "explicit path (--from here; ./build-local.sh --anna)"
    : achado.pedido === "$SHVIA_ANNA_BIN" ? "$SHVIA_ANNA_BIN"
    : "PATH (the first anna found)";

  // Every other anna this terminal can see, so a newer copy the lookup did not take is visible: the rest of PATH, in
  // order, and the places shvia-code's install.sh and cargo use. Same file through two PATH entries or a symlink:
  // listed once.
  const real = (p) => { try { return realpathSync(p); } catch { return p; } };
  const vistos = new Set(achado ? [real(achado.caminho)] : []);
  const outros = [];
  const juntar = (p, onde) => {
    if (!p || !existsSync(p)) return;
    const r = real(p);
    if (vistos.has(r)) return;
    vistos.add(r);
    outros.push({ caminho: p, onde, versao: versaoDo(p) ?? "did not answer --version" });
  };
  try {
    const todos = execFileSync(process.platform === "win32" ? "where" : "which", process.platform === "win32" ? ["anna"] : ["-a", "anna"],
      { encoding: "utf8" }).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    for (const p of todos) juntar(p, "later on PATH");
  } catch { /* no anna on PATH, or no `which -a` */ }
  const casa = homedir();
  const noPath = new Set((process.env.PATH ?? "").split(delimiter).filter(Boolean).map((d) => real(resolve(d))));
  for (const p of [join(casa, ".local/bin/anna"), join(casa, ".cargo/bin/anna"), "/usr/local/bin/anna", "/opt/homebrew/bin/anna"]) {
    juntar(p, noPath.has(real(dirname(p))) ? "on PATH" : "NOT on this PATH");
  }
  const listarOutros = () => {
    if (outros.length === 0) return;
    console.log("  other anna this terminal can see (NOT chosen):");
    for (const o of outros) console.log(`    ${o.caminho}  ${o.versao}  (${o.onde})`);
  };

  if (!achado) {
    linha("chosen:", "none (no --from, no $SHVIA_ANNA_BIN, no anna on PATH)");
    listarOutros();
    console.log("  result:    a local build would ship without the engine; a --publish would refuse");
    process.exit(3);
  }
  linha("chosen by:", comoFoiEscolhido);
  linha("path:", origem);
  if (!existsSync(origem)) {
    // A named anna that is not there is an error for the staging too (1.38.13), not an absence.
    console.error(`[stage-anna] ERROR: ${achado.pedido} names ${origem}, which does not exist.`);
    listarOutros();
    process.exit(1);
  }
  const vAqui = versaoDo(origem);
  const pAqui = partesDaVersao(vAqui);
  linha("version:", vAqui ?? "did not answer --version");
  if (!pAqui) {
    if (achado.pedido) console.error(`[stage-anna] ERROR: ${origem} did not report a release version ("${vAqui ?? ""}").`);
    listarOutros();
    console.log("  result:    a build would refuse it (the staging does not package a binary whose version it cannot read)");
    process.exit(achado.pedido ? 1 : 3);
  }

  const abaixoDoPiso = compara(pAqui, ANNA_MINIMO) < 0;
  linha("floor:", `${ANNA_MINIMO.join(".")} → ${abaixoDoPiso ? "BELOW the floor: any build would refuse it" : "at or above the floor"}`);

  // The latest Release, read like a --publish reads it. A failed read and the waiver are said as such: neither is a pass.
  let ultima = null;
  let motivoSemUltima = null;
  if (process.env.SHVIA_ANNA_ANTIGO_OK === "1") {
    motivoSemUltima = "comparison WAIVED: SHVIA_ANNA_ANTIGO_OK=1 is set, so a --publish would not compare either";
  } else {
    try {
      ultima = await ultimaReleaseDoAnna();
    } catch (e) {
      motivoSemUltima = `could NOT read the latest shvia-code Release (${e.message}); a --publish would refuse for the same reason`;
    }
  }
  const atrasDaUltimaRelease = ultima ? compara(pAqui, ultima) < 0 : null;
  linha("latest:", ultima
    ? `${ultima.join(".")} (shvia-code Release Latest) → ${atrasDaUltimaRelease ? "OLDER than the latest: a --publish would refuse it" : "the latest or newer"}`
    : motivoSemUltima);
  // 1.47.10: the way out, with the pull, and whether the sibling checkout is itself behind that Release.
  if (atrasDaUltimaRelease) linha("fix:", comoInstalarAUltima(ultima));
  listarOutros();

  const buildOk = !abaixoDoPiso;
  const publishOk = buildOk && (ultima ? !atrasDaUltimaRelease : process.env.SHVIA_ANNA_ANTIGO_OK === "1");
  console.log(`  result:    a local build would ${buildOk ? "package it" : "refuse it"}; a --publish would ${publishOk ? "package it" : "refuse it"}`);
  console.log("  note:      this is the source of a NEW package. What an installer already carries is read from that package.");
  process.exit(publishOk ? 0 : 3);
}

const triple = targetTriple();
if (!triple) {
  console.error("[stage-anna] não consegui descobrir o target triple (rustc ausente?).");
  process.exit(1);
}

// ── --reuse-check: would a rebuild package a different anna? (1.35.4) ─────────
// build-local.sh reuses the bundle on disk when the version and the sources match, and staging
// runs only on the rebuild path. So `--anna <newer>` against a reused bundle was ignored in
// silence: on the owner's Mac, 1.35.1 (31/10/2026) and again 1.35.3 (02/11/2026, anna 0.15.3
// built a minute before) printed "[reuso] ✅ sim" and kept the engine the bundle was built with.
// This mode answers before the reuse is taken, with the same lookup that stages. It changes
// nothing on disk. Exit 0: the reuse keeps the right engine (stdout says which). Exit 3: rebuild,
// with the reason on stdout.
//
// The rule: an anna asked for by name (--anna, $SHVIA_ANNA_BIN) must be the version in the
// bundle, in either direction. One found only on PATH displaces the bundle's only when it is
// NEWER — a `--publish` run that left out the `--anna` of the build before it must not swap an
// older engine from PATH into the release. Versions, not hashes, are compared: the staged file
// is the one Tauri bundled, and every anna release bumps its version.
if (args.includes("--reuse-check")) {
  const noBundle = join(DESTINO_DIR, `anna-${triple}${process.platform === "win32" ? ".exe" : ""}`);
  const temBundle = existsSync(noBundle);
  const vBundle = temBundle ? versaoDo(noBundle) : null;
  const pBundle = partesDaVersao(vBundle);
  const recusa = (motivo) => { console.log(motivo); process.exit(3); };

  if (temBundle && !pBundle) recusa("the staged Anna did not report a release version");
  if (pBundle && compara(pBundle, ANNA_MINIMO) < 0) recusa(`the bundle carries ${vBundle}, below Anna ${ANNA_MINIMO.join(".")}`);
  // A bundle behind the latest Release is rebuilt; the staging that follows refuses it again unless the anna found now
  // is the latest one.
  const atras = pBundle ? await atrasDaUltima(pBundle, `the bundle's ${vBundle}`) : null;
  if (atras) recusa(atras);

  if (!achado) {
    // 🔴 (1.45.4) A publish does not reuse a bundle with no anna when none is found either. Exit 3, not 0 or 1:
    // build-local.sh reuses only on 0, which would upload this bundle without the engine, and sends every other code to
    // the rebuild path, whose first engine step is the staging below. It refuses the same absence before `tauri build`,
    // so nothing is compiled. Only the rebuild's preamble runs first: preflight, the updater-key check, `npm ci`,
    // `version:sync`, the removal of the old bundle and, on a Mac, the signing setup, which stops the build first,
    // with its own message, if its credentials are missing. 3 is this mode's "rebuild, reason on stdout", so the
    // [reuso] line already says why.
    if (EXIGIR_ULTIMA && !temBundle) {
      recusa("the bundle on disk has no anna and none was found (--anna, $SHVIA_ANNA_BIN, PATH); a published build must carry it");
    }
    console.log(`anna in the bundle: ${vBundle ?? "none"} (no other anna found)`);
    process.exit(0);
  }
  const de = `${achado.pedido ?? "PATH"}: ${origem}`;
  if (!existsSync(origem)) recusa(`the anna this run asks for does not exist (${de})`);
  const vAqui = versaoDo(origem);
  const pAqui = partesDaVersao(vAqui);
  if (!pAqui) recusa(`the anna this run would package did not answer --version (${de})`);
  if (!pBundle) recusa(`the bundle on disk has no anna; this run would package ${vAqui} (${de})`);
  const d = compara(pAqui, pBundle);
  if (achado.pedido ? d !== 0 : d > 0) {
    recusa(`the bundle on disk carries ${vBundle}; this run would package ${vAqui} (${de})`);
  }
  const fica = d < 0 ? ` (the one on PATH, ${vAqui}, is older and stays out)` : "";
  console.log(`anna in the bundle: ${vBundle}${fica}`);
  process.exit(0);
}

// 🔴 (1.38.13) An anna NAMED with `--from` (`./build-local.sh --anna`) or `$SHVIA_ANNA_BIN` that is not there IS an
// error. Naming one is a choice, like the floor below, and until 1.38.13 a typo in `./build-local.sh --publish
// --anna <path>` fell into the absence branch under this one: it removed the staged engine and published a
// release with no Code engine, behind one warning in a long log.
if (achado?.pedido && !existsSync(origem)) {
  console.error(`[stage-anna] ${achado.pedido} names ${origem}, which does not exist.`);
  console.error("            NOT building without the engine that was asked for: fix the path, or build with --no-anna.");
  process.exit(1);
}

// In a build that is not published, absence is NOT a build error. The app still works without a bundled `anna`:
// `resolve_bin()` looks on PATH at run time, which is how it worked before item D5, and failing the build here would
// turn "could not improve adoption" into "could not package the app".
// 🔴 (1.45.4) A PUBLISHED build must carry it. The Mac 1.45.0 was published from a Mac with no anna installed: this
// branch warned and exited 0, the warning scrolled by in a long log, and the app went up with no Code engine. With
// --exigir-ultima, which only `build-local.sh --publish` passes, absence stops the build. `--no-anna` never runs this
// script, so it stays the one deliberate way to publish without the engine.
if (!origem || !existsSync(origem)) {
  // 🔴 (1.6.24) The destination is gitignored and PERSISTS between builds: an `anna` staged by
  // an earlier build stayed in src-tauri/binaries/, and `externalBin` bundled it while the line
  // below said the app shipped WITHOUT the engine — an old engine, never checked against
  // ANNA_MINIMO. It is removed; build-local.sh then tells Tauri there is no sidecar.
  const velho = join(DESTINO_DIR, `anna-${triple}${process.platform === "win32" ? ".exe" : ""}`);
  if (existsSync(velho)) {
    rmSync(velho);
    console.warn(`[stage-anna] removido o anna de um build anterior: ${velho}`);
  }
  if (EXIGIR_ULTIMA) {
    console.error("[stage-anna] no anna found, and a published build must carry it: this one would ship without the Code engine.");
    console.error("            Looked in --anna, then $SHVIA_ANNA_BIN, then PATH; none of them gave an anna.");
    console.error("            Three ways out:");
    console.error(`              install it with shvia-code's install.sh:  ${comandoDeInstalacao()}`);
    console.error("              name it:                                  ./build-local.sh --publish --anna /path/to/anna");
    console.error("              publish without it, on purpose:           ./build-local.sh --publish --no-anna");
    process.exit(1);
  }
  console.warn("[stage-anna] `anna` não encontrado — o app sai SEM o motor empacotado.");
  console.warn("            Quem instalar precisará instalá-lo à mão (o Modo Code fica indisponível até lá).");
  console.warn("            Para empacotar: ./build-local.sh --anna /caminho/para/anna");
  process.exit(0);
}

const versao = versaoDo(origem);
if (!versao) {
  // Binário que não responde `--version` provavelmente é de outra arquitetura ou
  // está corrompido. Empacotar assim entregaria um Modo Code quebrado por dentro
  // de um app que parece completo — pior que não empacotar.
  console.error(`[stage-anna] ${origem} não respondeu a --version. NÃO vou empacotar um binário que não roda.`);
  process.exit(1);
}

/*
 * ─── Piso de versão do `anna` ──────────────────────────────────────────────────
 *
 * A versão era LIDA e jogada fora, e o custo disso apareceu em 19/08: o app saía
 * com o `anna` que estivesse no PATH da máquina de build — aqui, um **0.8.4 de
 * julho** —, e o Modo Code batia no 422 do gateway (`messages` tem `max:200`) em
 * toda sessão longa. O 0.10.0 (18/08) compacta o histórico antes de enviar, mas
 * quem tinha o binário velho continuava travando, com o app na última versão e a
 * mensagem de erro mandando "atualize o app" — que já estava atualizado.
 *
 * Este piso é a mesma regra do `--version` acima, aplicada a um caso a mais:
 * **empacotar um motor velho entrega um Modo Code quebrado por dentro de um app
 * que parece completo.** Por isso derruba o build em vez de avisar — aviso em log
 * de build é o que ninguém lê, e a falha some dentro de um app que instala bem.
 *
 * In a build that is not published, a missing `anna` is still NOT an error (above): Code
 * mode is then declaredly unavailable. Here it would be available and broken, which is
 * worse. A published build refuses a missing one too, since 1.45.4.
 *
 * Ao subir este piso, escreva o PORQUÊ — qual defeito a versão nova conserta.
 */
// 0.11.4: lê `images` do turno do usuário. O piso subiu por causa de uma PROMESSA:
// desde a 1.1.31 a ponte expõe `recursos: { imagem: true }`, e a página do Modo
// Code — que vem do servidor e atualiza sozinha — usa esse flag para decidir se
// oferece colar figura. Empacotar um `anna` anterior faria a casca prometer o que
// o motor não cumpre: a página mandaria `images`, o sidecar leria só `text` e a
// figura sumiria em SILÊNCIO, com o chip na tela dizendo que foi. Piso baixo aqui
// não entrega Modo Code quebrado — entrega Modo Code MENTINDO, que é pior.
// 0.11.9: dois defeitos que só doem AQUI, na casca. (a) Sem o teto de tempo do
// `bash` com morte do GRUPO de processos (achado F-04), uma tool que trava segura o
// sidecar para sempre — e no desktop o `anna` é filho do app: o Modo Code fica
// pendurado sem que o usuário tenha um Ctrl-C para dar, só matando o app inteiro.
// No terminal isso é um incômodo; embutido, é um travamento sem saída. (b) Até a
// 0.11.8 o gate do `bash` casava só o PREFIXO do comando, então `cat .env` saía em
// **auto** (F-02) — e é justamente a casca que aponta o `anna` para a pasta real do
// projeto do usuário, com a página do Modo Code vindo do servidor e atualizando
// sozinha. Piso em 0.11.4 empacotaria um motor que executa leitura de segredo sem
// mostrar cartão, dentro do app que deu a ele a pasta.
// 0.13.6 (raised in 1.35.2, 31/10/2026): the engine's history compaction. Up to 0.13.5,
// past 150 messages every round dropped the 2–4 oldest and only the leading `system`
// messages were protected, so a long Code turn lost the person's own request and
// showed "histórico compactado" before almost every tool call (the owner's Mac, MiniMax
// M3.1 Flash: the 100-round ceiling at 153 tools and 4.47M tokens). 0.13.6 keeps the
// first and latest requests and cuts once every ~25 rounds. The same floor carries
// 0.13.4's patched rustls, rustls-webpki and webpki-roots (RUSTSEC-2026-0346 to -0349,
// -0381, -0382). Why it had to be the floor and not a note: the `anna` staged for the
// Linux 1.35.1 build on the release machine was 0.11.15, the one on its PATH, two
// minutes before those packages were uploaded; 0.11.15 cleared the old 0.11.9 floor,
// so nothing stopped a three-month-old engine from shipping.
// 0.15.8 (raised in 1.36.1, 04/11/2026): a late approval no longer decides the next gate.
// Since 0.14.0 one reader thread queues the host's lines and a `cancel` closes a pending gate;
// an approval sent for that gate a moment too late stayed in the queue, and the NEXT gate,
// another command, took it as its own, so a command the person never saw would run. 0.15.8
// ignores a decision whose `id` is not the waiting gate's. It bites here: this app forwards
// the page's decision lines to the engine as they are (`code_bridge/sessao.rs`), with the
// `id`, and keeps open gates across reloads and the page going to the background, which is
// where a decision arrives late. The same floor carries 0.15.4 (asks before writing an
// instruction file, even with session approval) and 0.15.7 (refuses to overwrite a file
// the model has not seen as it is now). Desktop 1.36.0 was published for Linux with
// 0.15.3, the engine on that build machine's PATH, which cleared the 0.13.6 floor.
// 0.15.10 (raised in 1.36.3, 05/11/2026): a rate-limited round waits at least the backoff.
// The gateway's throttle counts per ACCOUNT, every open agent together, and answers
// `Retry-After: 0` in the last second of its window; up to 0.15.9 the engine took it as given
// and sent its four retries in the same second. It bites here: this app parks a working agent
// when the person switches project, so two agents on one account is this app's normal case —
// the owner's Run on MiniMax stopped at its first iteration that way ("nova tentativa em 0 s
// (4 de 4)"), and the Run counts a failed turn as the end.
// 0.16.0 (raised in 1.36.4, 06/11/2026): a 401 asks for a new key instead of ending the turn.
// The page hands the engine a 12-hour Code token at spawn, and this app keeps an agent alive
// across project switches and pauses: the owner's autonomous Run paused at 19:57, resumed at
// 07:51 with the token expired, got a 401 and ended with the agent's history. 0.16.0
// (shvia-code #24) emits `credential_expired`, takes `{"type":"credential"}` on stdin and repeats
// the request once; the page (shvia-web #686) answers it. An older engine ignores the line, so
// only the renewal before a turn would protect it, and a 401 in the middle of a long turn would
// still end the run.


function partesDaVersao(texto) {
  const m = /^anna (\d+)\.(\d+)\.(\d+)$/.exec(texto ?? "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Sign of a − b, decided by the first component that differs. */
function compara(a, b) {
  const i = a.findIndex((n, k) => n !== b[k]);
  return i === -1 ? 0 : a[i] - b[i];
}

const partes = partesDaVersao(versao);
if (!partes) {
  console.error(`[stage-anna] não consegui ler a versão de "${versao}". NÃO vou empacotar sem saber o que é.`);
  process.exit(1);
}

// Compara pelo PRIMEIRO componente que difere — `0.9.9` é menor que `0.10.0`, o
// que uma comparação de string erraria (e erraria justamente neste caso).
const menor = partes.findIndex((n, i) => n !== ANNA_MINIMO[i]);
if (menor !== -1 && partes[menor] < ANNA_MINIMO[menor]) {
  console.error(`[stage-anna] ${origem} é "${versao}", abaixo do piso ${ANNA_MINIMO.join(".")}.`);
  console.error("            Packaging it ships a Code engine without the fixes the floor exists for (see ANNA_MINIMO).");
  console.error("            Conserte instalando o anna atual e rodando de novo:");
  console.error(`              ${comandoDeInstalacao()}   # ou: --from /caminho/para/anna`);
  process.exit(1);
}

const atras = await atrasDaUltima(partes, `${origem} ("${versao}")`);
if (atras) {
  console.error(`[stage-anna] ${atras}.`);
  process.exit(1);
}

mkdirSync(DESTINO_DIR, { recursive: true });
const sufixo = process.platform === "win32" ? ".exe" : "";
const destino = join(DESTINO_DIR, `anna-${triple}${sufixo}`);

copyFileSync(origem, destino);
if (process.platform !== "win32") chmodSync(destino, 0o755);

console.log(`[stage-anna] empacotando ${versao}`);
console.log(`             de:    ${origem}`);
console.log(`             para:  ${destino}`);
