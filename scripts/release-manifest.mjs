#!/usr/bin/env node
// Gera checksums e o release.json dos instaladores (item D9).
//
// ── Por que isto existe ──────────────────────────────────────────────────────
// Até aqui o build saía sem **um único checksum** em nenhuma plataforma: quem
// baixava o .dmg ou o .msi não tinha como verificar que recebeu o que foi
// empacotado. E o item D1 (auto-update) precisa de um **manifesto** para saber
// que versão existe e onde baixá-la — o `release.json` É esse manifesto.
//
// ── A restrição que define o desenho: um build por MÁQUINA ────────────────────
// A matriz de CI de release foi removida na 0.4.6 (custo) e segue local por decisão
// (mesmo com Enterprise, runners macOS custam 10x). Então cada SO é
// empacotado numa máquina diferente, e nenhuma delas vê os artefatos das outras.
//
// Consequência: este script **MESCLA**. Ele lê o release.json que já existe,
// atualiza SÓ a plataforma do build atual e preserva as outras. Sobrescrever
// faria o build do Windows apagar a entrada do macOS — e o D1 leria um manifesto
// que promete uma plataforma só.
//
// Each platform has its own `version` and `generated_at` (1.50.12), so the others stay at theirs when
// this one moves on. Until then the version was only the manifest's: a new one dropped every other
// platform, whose users stopped being offered an update until it was published again. The server
// reads the platform's version first since SHVIA-WEB 2.114.154. The manifest's own `version` is the
// one published last, for who reads only that.
//
// Node puro, sem dependência — igual ao sync-version.mjs e ao git-sync.mjs.
//
// ── Assinatura (item D1) ──────────────────────────────────────────────────────
// Quando `TAURI_SIGNING_PRIVATE_KEY` está no ambiente, o Tauri grava um
// `<artefato>.sig` (minisign) ao lado de cada bundle de updater. Este script
// carrega esse conteúdo para o `release.json`, porque é o que o
// `tauri-plugin-updater` exige — sem assinatura ele recusa o update.
//
// A CHAVE PRIVADA NUNCA MORA NO REPO. Gere uma vez, fora da árvore:
//   npx tauri signer generate -w ~/.shvia/updater.key
// e exporte na sessão do build:
//   export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.shvia/updater.key)"
//   export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=...
// A PÚBLICA vai em `tauri.conf.json` (plugins.updater.pubkey) e é versionada —
// chave pública é para ser pública.
//
// USO:
//   node scripts/release-manifest.mjs                 # lê version.md, detecta o SO
//   node scripts/release-manifest.mjs --out dist/     # copia os artefatos p/ uma pasta
//   node scripts/release-manifest.mjs --print         # só imprime, não escreve
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { acquire, heldByParent, refusal, release } from "./checkout-lock.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUNDLE = join(ROOT, "src-tauri/target/release/bundle");
const MANIFEST = join(ROOT, "release.json");

// ── Generation receipt (1.46.15, for scripts/publish-impact.mjs) ─────────────
// `release.json` is overwritten in place, and `build-local.sh --publish` downloads the published
// manifest into it before this runs. So when this script fails, or finds no artifact and exits 0
// without writing, `release.json` still holds the published copy or a leftover of an earlier build,
// and nothing in the file says so. The receipt is the proof of THIS generation: removed first thing,
// written last, with the run's id (`SHVIA_MANIFEST_RUN_ID`, from build-local.sh), the status and the
// sha256 of the exact bytes written. The impact preview accepts `release.json` as this run's
// candidate only when all three match; it never relies on the exit code or the file's date alone.
// The same path is RECEIPT in publish-impact.mjs. Under target/: ignored by git, outside the bundle.
const RECEIPT = join(ROOT, "src-tauri/target/release-manifest.receipt.json");
const RUN_ID = process.env.SHVIA_MANIFEST_RUN_ID || null;

// ── The checkout lock (1.46.22, taken here since 1.46.23) ────────────────────
// This script rewrites release.json and the generation receipt, the state a `build-local.sh` run
// checks and sends. 1.46.22 only looked for another holder: run by hand, it found the checkout free,
// began writing, and a publish started meanwhile took the lock under it; two hand runs never excluded
// each other. Now, before touching anything:
//   - the D9 step of build-local.sh is recognised (the lock's owner is SHVIA_MANIFEST_RUN_ID's run AND
//     this process's parent): it works under its parent's lock, and neither takes nor releases it;
//   - any other call (npm run release:manifest, build-local.ps1) TAKES the lock for its whole length,
//     with the same rules as build-local.sh (scripts/checkout-lock.mjs), and releases it on exit. If
//     another run holds it, it refuses with exit 1 and writes nothing.
// A hand run killed with SIGKILL leaves a lock whose process is gone: the next run clears it.
const LOCK_RUN_ID = RUN_ID || `release-manifest-${Date.now()}-${process.pid}`;
if (!heldByParent(RUN_ID)) {
  const taken = acquire({ mode: "release-manifest", runId: LOCK_RUN_ID, pid: process.pid, marker: "release-manifest" });
  if (!taken.ok) {
    console.error(refusal(taken, "generation"));
    process.exit(1);
  }
  const free = () => {
    const r = release({ runId: LOCK_RUN_ID, pid: process.pid });
    if (r === "not-ours") console.warn("[release-manifest] ⚠️ the checkout lock now belongs to another run; it was left as it is.");
  };
  process.on("exit", free);
  // Ctrl-C, kill and a closed terminal end through "exit", which releases the lock.
  for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.on(sig, () => process.exit(code));
}

try {
  rmSync(RECEIPT, { force: true });
} catch (e) {
  // A receipt that cannot be removed can still not vouch for this run: its run_id is another one.
  console.warn(`[release-manifest] could not remove the previous receipt (${e.message}).`);
}
function writeReceipt(receipt) {
  try {
    mkdirSync(dirname(RECEIPT), { recursive: true });
    writeFileSync(RECEIPT, `${JSON.stringify({ run_id: RUN_ID, ...receipt }, null, 2)}\n`);
  } catch (e) {
    // The manifest is not affected; the preview will say it cannot confirm this generation.
    console.warn(`[release-manifest] could not write the generation receipt (${e.message}): the impact preview will not confirm this manifest.`);
  }
}

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
};

// ── versão: a mesma fonte única do resto do repo ─────────────────────────────
const version = readFileSync(join(ROOT, "version.md"), "utf8").trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`[release-manifest] versão inválida em version.md: ${JSON.stringify(version)}`);
  process.exit(1);
}

// ── plataforma: derivada do SO que está rodando, não de argumento ────────────
// Passar a plataforma por flag convidaria a rodar o script do macOS declarando
// "windows" e gravar hash de artefato que não existe naquele SO.
const PLATAFORMA = { darwin: "macos", win32: "windows", linux: "linux" }[process.platform];
if (!PLATAFORMA) {
  console.error(`[release-manifest] SO não suportado: ${process.platform}`);
  process.exit(1);
}

// Extensões que interessam por plataforma. Em cada uma há DOIS papéis: o que o
// updater do Tauri consome e o que humano baixa — e eles não são o mesmo arquivo
// no macOS nem no Linux:
//   macOS  → updater `.app.tar.gz`  · humano `.dmg`
//   Linux  → updater É o próprio bundle instalado (`.AppImage`/`.deb`/`.rpm`,
//            os três assinados) — e o servidor escolhe qual pelo `?bundle=`
//   Windows→ updater É o próprio instalador (`-setup.exe`/`.msi`, assinados)
//
// ⚠️ No Linux o artefato de updater é o `.AppImage` CRU, não um tarball. Com
// `createUpdaterArtifacts: true` o Tauri 2 assina os bundles direto — um build
// real produz `.deb.sig`, `.rpm.sig` e `.AppImage.sig`. O `.AppImage.tar.gz`
// abaixo é o formato LEGADO (`v1Compatible`) e hoje NÃO é gerado: fica listado
// só para o dia em que o bundle voltar a ele, e listar não custa nada. Não
// confunda com o macOS, onde o `.app.tar.gz` É o artefato de verdade.
// (Ver ADR-025: eu já apontei este arquivo como a causa do Linux em 204, e
// errei — a causa era o servidor procurando o tarball.)
//
// O `.pkg.tar.zst` (Arch) entra como artefato de DOWNLOAD, nunca de updater: ele
// sai sem `.sig` de propósito, porque o `tauri-plugin-updater` não tem instalador
// de pacman e nunca vai consumi-lo (ADR-028). Listar aqui é o que faz o `--publish`
// subir o arquivo e gravar o sha256 — quem instala vem pelo `pacman -Syu`. Como o
// endpoint do ShvIA ignora artefato sem assinatura, a entrada é inerte para o
// auto-update: não há como o app oferecer um pacote que ele não saberia instalar.
const EXTENSOES = {
  macos: [".dmg", ".app.tar.gz"],
  windows: [".msi", "-setup.exe"],
  linux: [".deb", ".AppImage", ".AppImage.tar.gz", ".rpm", ".pkg.tar.zst"],
}[PLATAFORMA];

function encontrarArtefatos(dir, achados = []) {
  if (!existsSync(dir)) return achados;
  for (const entrada of readdirSync(dir, { withFileTypes: true })) {
    const caminho = join(dir, entrada.name);
    if (entrada.isDirectory()) {
      encontrarArtefatos(caminho, achados);
    } else if (EXTENSOES.some((ext) => entrada.name.endsWith(ext))) {
      achados.push(caminho);
    }
  }
  return achados;
}

// Só o que é DESTA versão. Os build scripts limpam o bundle dir antes de
// empacotar, mas este script também roda à mão — e um artefato de outra versão
// esquecido ali entraria no manifesto e faria o updater (D1) oferecer o arquivo
// ERRADO. Pego rodando: um ShvIA_0.8.2.dmg antigo apareceu no manifesto da 0.15.0.
//
// Nome SEM versão (ex.: `ShvIA.app.tar.gz`, que é como o Tauri gera o bundle do
// updater no macOS) passa: não há como ser de outra versão se não declara nenhuma.
const OUTRA_VERSAO = /\d+\.\d+\.\d+/;
const daVersaoAtual = (nome) => nome.includes(version) || !OUTRA_VERSAO.test(nome);

const todos = encontrarArtefatos(BUNDLE);
const descartados = todos.filter((p) => !daVersaoAtual(basename(p)));
const artefatos = todos.filter((p) => daVersaoAtual(basename(p)));

for (const p of descartados) {
  console.warn(`[release-manifest] ignorado (não é da ${version}): ${basename(p)}`);
}

if (artefatos.length === 0) {
  // Aviso, não erro: o script roda no fim do build, e derrubar o build inteiro
  // porque o manifesto não achou artefato transformaria um problema de
  // empacotamento num problema de manifesto.
  console.warn(`[release-manifest] nenhum artefato ${EXTENSOES.join("/")} em ${BUNDLE} — nada a fazer.`);
  console.warn("[release-manifest] release.json was NOT written: what it holds is not a manifest of this build.");
  writeReceipt({ status: "no-artifacts", version, platform: PLATAFORMA, ignored: descartados.map((p) => basename(p)) });
  process.exit(0);
}

const sha256 = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

// ── entradas da plataforma atual ─────────────────────────────────────────────
const destino = opt("--out") ? resolve(ROOT, opt("--out")) : null;
if (destino) mkdirSync(destino, { recursive: true });

const entradas = artefatos
  .map((caminho) => {
    const nome = basename(caminho);
    const hash = sha256(caminho);

    // Um `.sha256` AO LADO do artefato, no formato que o `sha256sum -c` e o
    // `shasum -a 256 -c` leem direto. Quem baixa não precisa saber que existe um
    // release.json para verificar um arquivo.
    writeFileSync(`${caminho}.sha256`, `${hash}  ${nome}\n`);

    if (destino) {
      copyFileSync(caminho, join(destino, nome));
      copyFileSync(`${caminho}.sha256`, join(destino, `${nome}.sha256`));
    }

    // Assinatura minisign do `tauri-plugin-updater` (item D1). O Tauri grava um
    // `<artefato>.sig` ao lado quando `TAURI_SIGNING_PRIVATE_KEY` está no ambiente.
    // Sem ela o plugin RECUSA o update — então o manifesto carrega o conteúdo do
    // .sig, e o endpoint do ShvIA trata artefato sem assinatura como inexistente
    // (melhor que o app baixar 80 MB para depois rejeitar).
    const sig = existsSync(`${caminho}.sig`)
      ? readFileSync(`${caminho}.sig`, "utf8").trim()
      : null;

    const entrada = { file: nome, size: statSync(caminho).size, sha256: hash };
    if (sig) entrada.signature = sig;

    return entrada;
  })
  .sort((a, b) => a.file.localeCompare(b.file));

// ── What the other platforms have published stays ────────────────────────────
const manifesto = { version, generated_at: new Date().toISOString(), platforms: {} };

if (existsSync(MANIFEST)) {
  try {
    const anterior = JSON.parse(readFileSync(MANIFEST, "utf8"));
    for (const [plataforma, release] of Object.entries(anterior?.platforms ?? {})) {
      // Before 1.50.12 a platform had no version of its own: it was the manifest's.
      const entrada = { version: anterior.version, generated_at: anterior.generated_at, ...release };
      if (/^\d+\.\d+\.\d+$/.test(entrada.version) && Array.isArray(entrada.artifacts)) {
        manifesto.platforms[plataforma] = entrada;
      } else {
        // Kept without a version, the server would offer these files as this build's.
        console.warn(`[release-manifest] ${plataforma} has no version or no artifacts in release.json: not kept.`);
      }
    }
  } catch {
    console.warn("[release-manifest] release.json ilegível — recomeçando.");
  }
}

// ── mescla DENTRO da plataforma, por nome de arquivo ─────────────────────────
// Trocar `platforms[PLATAFORMA]` inteiro assume "uma máquina por plataforma", e
// isso deixou de ser verdade no Linux: a máquina Arch gera o `.pkg.tar.zst`
// (makepkg, ADR-028) e a Debian não. Publicar da Debian APAGAVA do manifesto o
// pacote que a Arch tinha publicado.
//
// É a mesma classe do bug que a mesclagem por plataforma já resolve entre SOs, um
// nível abaixo — e aqui é pior, porque as duas máquinas dizem "linux" e o manifesto
// resultante parece íntegro: some um artefato e nada denuncia.
//
// A chave é o `file`, e o build ATUAL vence: artefato regerado tem de substituir o
// hash antigo, nunca conviver com ele. Only files of this same version are kept, so what
// accumulates is always one release.
const publicada = manifesto.platforms[PLATAFORMA];
const anteriores = publicada?.version === version ? publicada.artifacts : [];
const porArquivo = new Map(anteriores.map((a) => [a.file, a]));
for (const e of entradas) porArquivo.set(e.file, e);
const mescladas = [...porArquivo.values()].sort((a, b) => a.file.localeCompare(b.file));
const preservadas = mescladas.filter((a) => !entradas.some((e) => e.file === a.file));

manifesto.platforms[PLATAFORMA] = { version, generated_at: manifesto.generated_at, artifacts: mescladas };

if (flag("--print")) {
  console.log(JSON.stringify(manifesto, null, 2));
  process.exit(0);
}

const texto = `${JSON.stringify(manifesto, null, 2)}\n`;
writeFileSync(MANIFEST, texto);
// Last thing that can fail: the receipt says this run wrote exactly these bytes, and which files are this build's.
writeReceipt({
  status: "ok",
  version,
  platform: PLATAFORMA,
  generated_at: manifesto.generated_at,
  sha256: createHash("sha256").update(texto).digest("hex"),
  files: entradas.map((e) => e.file),
});

const faltando = ["macos", "windows", "linux"].filter((p) => !manifesto.platforms[p]);
const emOutraVersao = Object.entries(manifesto.platforms).filter(([, r]) => r.version !== version);

console.log(`[release-manifest] ${version} · ${PLATAFORMA}: ${entradas.length} artefato(s) deste build`);
for (const e of entradas) {
  console.log(`  ${e.sha256.slice(0, 16)}…  ${(e.size / 1048576).toFixed(1)} MB  ${e.file}`);
}
// Dizer o que foi PRESERVADO é metade da correção: sem esta linha, o operador vê
// "1 artefato" e um release.json com quatro, e não sabe de onde vieram os outros.
if (preservadas.length > 0) {
  console.log(`  preservado(s) de outra máquina ${PLATAFORMA}, mesma versão:`);
  for (const p of preservadas) console.log(`    ${p.file}`);
}
if (destino) console.log(`  copiados para ${destino}`);

// Aviso EXPLÍCITO: sem assinatura minisign o `tauri-plugin-updater` recusa o update,
// e o endpoint do ShvIA trata o artefato como inexistente. O sintoma seria "o
// auto-update nunca oferece nada" — silencioso e difícil de rastrear até aqui.
const semAssinatura = entradas.filter((e) => !e.signature).map((e) => e.file);
if (semAssinatura.length === entradas.length) {
  console.log("  ⚠️ NENHUM artefato DESTE build está assinado (sem TAURI_SIGNING_PRIVATE_KEY no ambiente).");
  // A frase forte só vale se o manifesto inteiro estiver sem assinatura: com a
  // mescla, outra máquina pode já ter publicado artefato assinado desta versão, e
  // aí o auto-update funciona — dizer o contrário mandaria caçar um problema
  // inexistente.
  if (!mescladas.some((a) => a.signature)) {
    console.log("     O auto-update (D1) NÃO vai oferecer esta versão — o plugin exige assinatura.");
  }
  console.log("     Gere o par uma vez: npx tauri signer generate -w ~/.shvia/updater.key");
} else if (semAssinatura.length > 0) {
  // Só alguns: normal, porque o `.dmg` não é o artefato do updater (é o `.app.tar.gz`).
  console.log(`  (sem .sig, e é esperado para estes: ${semAssinatura.join(", ")})`);
}
// Dizer o que FALTA é o ponto do manifesto mesclado: sem este aviso, publicar a
// release com uma plataforma só é um erro silencioso.
for (const [p, r] of emOutraVersao) console.log(`  ${p} stays at ${r.version}, as it was published.`);
if (faltando.length > 0) {
  console.log(`  ⚠️ ainda sem artefato: ${faltando.join(", ")} — rode o build nessas máquinas antes de publicar.`);
} else if (emOutraVersao.length === 0) {
  console.log(`  ✓ as três plataformas estão na ${version}.`);
}
