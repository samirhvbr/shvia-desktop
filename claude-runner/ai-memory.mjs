// ai-memory.mjs — forwards the Claude lifecycle to ai-memory (1.45.0), the Claude engine's half.
//
// The runner starts the SDK with `settingSources: []`, on purpose: the person's own
// `settings.json` must not auto-approve anything (see the header of claude-runner.mjs). The
// side effect is that the ai-memory hooks installed there by `ai-memory install-hooks --agent
// claude-code` never fire for a Code-mode session, so nothing the Desktop runs reached the
// memory server (measured on 30/11/2026: the terminal sessions were captured, the Desktop's
// were not).
//
// This module is the one narrow door back in. It reads the Claude config dir's `settings.json`
// and takes ONLY the entries that are ai-memory's own hooks, then registers each one as an SDK
// hook. Everything else in that file — permissions, other hooks, other env — stays out, so the
// single permission authority of the runner is untouched.
//
// What it will run, and nothing more:
//   - the native client:  `<path>/ai-memory [--flag value ...] hook --event <e> --agent <a> ...`
//   - the older script:   `<path>/ai-memory/hooks/<agent>/<event>.sh`
// The command line is split here, not by a shell, so a line with `;`, `|`, `$` or a redirect
// is refused instead of interpreted. A hook that is not recognised is skipped, never run.
//
// The SDK fires the prompt, tool and stop callbacks, but NOT SessionStart or SessionEnd (measured
// on 30/11/2026 with the installed SDK, one turn: only UserPromptSubmit and Stop arrived), and the
// runner opens one `query()` per turn anyway. So the session's start and end are sent by the
// runner itself, once per run, through `iniciarSessao` and `encerrarSessao` below. Without the end,
// ai-memory would keep every Desktop session open and offer it as a cut-off one to hand off.
//
// It is pure on purpose (the file reader and the process starter are injected), because
// claude-runner.mjs runs on import and cannot be loaded by a test.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

/** The SDK events ai-memory installs a hook for. Anything else in the file is ignored. */
export const EVENTOS = Object.freeze([
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "PreCompact",
  "Stop",
  "SessionEnd",
  "SubagentStart",
  "SubagentStop",
]);

/** How long one forwarded event may take before it is dropped. ai-memory spools; it never blocks. */
export const TEMPO_PADRAO_MS = 8000;
export const TEMPO_MAXIMO_MS = 30000;

// Shell syntax that this module cannot honour without a shell. Seeing one means the line was
// written for a shell, so it is refused rather than run with a different meaning.
const SINTAXE_DE_SHELL = /[;&|<>()`$\n\r]/;

/**
 * Splits one command line into words. Handles `"…"`, `'…'` and a backslash before a space or
 * quote. Returns null for anything that needs a shell.
 */
export function dividirComando(linha) {
  if (typeof linha !== "string" || linha.length === 0 || linha.length > 2000) return null;
  const palavras = [];
  let atual = "";
  let tem = false;
  let aspas = null;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (aspas) {
      if (c === aspas) aspas = null;
      else if (c === "\\" && aspas === '"' && (linha[i + 1] === '"' || linha[i + 1] === "\\")) atual += linha[++i];
      else if (aspas === '"' && (c === "$" || c === "`")) return null;
      else atual += c;
    } else if (c === '"' || c === "'") {
      aspas = c;
      tem = true;
    } else if (c === "\\" && i + 1 < linha.length && /[ "'\\]/.test(linha[i + 1])) {
      atual += linha[++i];
      tem = true;
    } else if (c === " " || c === "\t") {
      if (tem || atual) palavras.push(atual);
      atual = "";
      tem = false;
    } else if (SINTAXE_DE_SHELL.test(c)) {
      return null;
    } else {
      atual += c;
      tem = true;
    }
  }
  if (aspas) return null;
  if (tem || atual) palavras.push(atual);
  return palavras.length ? palavras : null;
}

/**
 * Recognises an ai-memory hook command and returns what to run, or null.
 * `{ programa, args, env }` — `env` holds the leading `AI_MEMORY_*=value` words of the old
 * script form (`AI_MEMORY_HOOK_URL=… /path/hook.sh`); any other leading assignment refuses it.
 */
export function reconhecerComando(linha) {
  const palavras = dividirComando(linha);
  if (!palavras) return null;
  const env = {};
  let i = 0;
  while (i < palavras.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(palavras[i])) {
    const [chave, ...resto] = palavras[i].split("=");
    if (!chave.startsWith("AI_MEMORY_")) return null;
    env[chave] = resto.join("=");
    i++;
  }
  const [programa, ...args] = palavras.slice(i);
  if (!programa) return null;
  const nome = basename(programa).replace(/\.exe$/i, "");
  const nativo = nome === "ai-memory" && args.includes("hook") && args.includes("--event");
  const script = /(^|\/)ai-memory\/hooks\/[a-z0-9._-]+\/[a-z0-9._-]+\.sh$/.test(programa) && args.length === 0;
  return nativo || script ? { programa, args, env } : null;
}

/**
 * Reads the ai-memory entries out of a `settings.json` text.
 * Returns `{ env, entradas: [{ evento, matcher, comando, tempoMs }], ignorados }`; `ignorados`
 * counts hook commands that mention ai-memory but were not recognised (so the caller can say so).
 */
export function lerHooksDoAiMemory(texto) {
  let s;
  try {
    s = JSON.parse(texto);
  } catch {
    return { env: {}, entradas: [], ignorados: 0 };
  }
  const env = {};
  for (const [k, v] of Object.entries(s?.env ?? {})) {
    if (k.startsWith("AI_MEMORY_") && typeof v === "string") env[k] = v;
  }
  const entradas = [];
  let ignorados = 0;
  for (const [evento, grupos] of Object.entries(s?.hooks ?? {})) {
    if (!EVENTOS.includes(evento) || !Array.isArray(grupos)) continue;
    for (const grupo of grupos) {
      for (const h of grupo?.hooks ?? []) {
        if (h?.type !== "command" || typeof h.command !== "string" || !/ai-memory/i.test(h.command)) continue;
        const comando = reconhecerComando(h.command);
        if (!comando) {
          ignorados++;
          continue;
        }
        const segundos = Number(h.timeout);
        const tempoMs = Number.isFinite(segundos) && segundos > 0 ? Math.min(segundos * 1000, TEMPO_MAXIMO_MS) : TEMPO_PADRAO_MS;
        entradas.push({ evento, matcher: typeof grupo.matcher === "string" ? grupo.matcher : "", comando, tempoMs });
      }
    }
  }
  return { env, entradas, ignorados };
}

/** Claude Code's transcript path for a session: the project dir is the cwd with every non-alphanumeric turned into `-`. */
export function caminhoDoTranscript(pasta, cwd, sessionId) {
  return join(pasta, "projects", String(cwd).replace(/[^A-Za-z0-9]/g, "-"), `${sessionId}.jsonl`);
}

/** Where the person's Claude settings live for this run: the account's dir, else `~/.claude`. */
export function pastaDeConfig(env = process.env, casa = homedir()) {
  return env.CLAUDE_CONFIG_DIR || join(casa, ".claude");
}

/**
 * Starts one command, writes `entrada` on its stdin, and resolves when it exits or the time is
 * up. Never rejects: a hook that fails to start must not stop a turn.
 */
export function executarComando({ programa, args, env }, entrada, { tempoMs, ambiente }) {
  return new Promise((resolve) => {
    let filho;
    let terminou = false;
    const fim = (resultado) => {
      if (terminou) return;
      terminou = true;
      clearTimeout(relogio);
      resolve(resultado);
    };
    const relogio = setTimeout(() => {
      try {
        filho?.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      fim({ ok: false, motivo: "tempo esgotado" });
    }, tempoMs);
    try {
      filho = spawn(programa, args, { stdio: ["pipe", "ignore", "ignore"], env: { ...ambiente, ...env }, windowsHide: true });
    } catch (e) {
      return fim({ ok: false, motivo: String(e?.message ?? e) });
    }
    filho.on("error", (e) => fim({ ok: false, motivo: String(e?.message ?? e) }));
    filho.on("close", (codigo) => fim(codigo === 0 ? { ok: true } : { ok: false, motivo: `saiu com ${codigo}` }));
    filho.stdin.on("error", () => {
      /* the hook may exit before reading; its exit code is the answer */
    });
    try {
      filho.stdin.end(JSON.stringify(entrada));
    } catch {
      /* same */
    }
  });
}

/** Adds `extra` to `base` event by event, keeping `base`'s entries first (the policy hook runs as before). */
export function mesclarHooks(base, extra) {
  const saida = { ...base };
  for (const [evento, matchers] of Object.entries(extra ?? {})) {
    saida[evento] = [...(saida[evento] ?? []), ...matchers];
  }
  return saida;
}

/**
 * Builds the SDK `hooks` object for this run.
 *
 * Returns `{ hooks, resumo, iniciarSessao, encerrarSessao }`. `hooks` is `{}` when ai-memory is not set up, when the person
 * turned it off (`SHVIA_AI_MEMORY=0`), or on Windows (its hook commands are PowerShell-shaped and
 * this module does not run a shell); `resumo` says which, so `--ai-memory` can print it.
 */
export function criarHooksDoAiMemory({
  env = process.env,
  plataforma = process.platform,
  pastaDeProjeto,
  ler = (caminho) => readFileSync(caminho, "utf8"),
  executar = executarComando,
  aviso = () => {},
} = {}) {
  const pasta = pastaDeConfig(env);
  const resumo = { ativo: false, motivo: "", pasta, eventos: [], ignorados: 0 };
  const inativo = (motivo) => ({ hooks: {}, resumo: { ...resumo, motivo }, iniciarSessao: async () => {}, encerrarSessao: async () => {} });
  if (env.SHVIA_AI_MEMORY === "0") return inativo("desligado por SHVIA_AI_MEMORY=0");
  if (plataforma === "win32") return inativo("não suportado no Windows");

  let texto;
  try {
    texto = ler(join(pasta, "settings.json"));
  } catch {
    return inativo("sem settings.json nesta pasta");
  }
  const lido = lerHooksDoAiMemory(texto);
  resumo.ignorados = lido.ignorados;
  if (!lido.entradas.length) return inativo("ai-memory não está instalado nesta pasta");

  const ambiente = { ...env, ...lido.env, ...(pastaDeProjeto ? { CLAUDE_PROJECT_DIR: pastaDeProjeto } : {}) };
  let avisou = false;
  const rodar = async (e, entrada) => {
    const r = await executar(e.comando, entrada, { tempoMs: e.tempoMs, ambiente });
    if (!r.ok && !avisou) {
      avisou = true;
      aviso(`ai-memory: o hook ${e.evento} não rodou (${r.motivo}). A sessão segue; a captura desta fala pode faltar.`);
    }
  };
  const hooks = {};
  for (const e of lido.entradas) {
    const chamada = async (entrada) => {
      await rodar(e, entrada);
      return {};
    };
    const matcher = e.matcher ? { matcher: e.matcher, hooks: [chamada] } : { hooks: [chamada] };
    (hooks[e.evento] ??= []).push(matcher);
  }

  // The session's two ends, sent by the runner (the SDK does not fire them). Once each, in order.
  let sessao = null;
  let fim = null;
  const enviar = (evento, extras) =>
    Promise.all(
      lido.entradas
        .filter((e) => e.evento === evento)
        .map((e) =>
          rodar(e, {
            hook_event_name: evento,
            session_id: sessao.id,
            cwd: pastaDeProjeto ?? process.cwd(),
            transcript_path: caminhoDoTranscript(pasta, pastaDeProjeto ?? process.cwd(), sessao.id),
            ...extras,
          }),
        ),
    );
  const iniciarSessao = async (sessionId, { model } = {}) => {
    if (sessao || !sessionId) return;
    sessao = { id: sessionId };
    await enviar("SessionStart", { source: "startup", ...(model ? { model } : {}) });
  };
  // The same promise on every call: the runner has several exit paths and `exit` can trigger two of
  // them at once; the second must wait for the first send, not return early and let the process die.
  const encerrarSessao = (motivo = "other") => (fim ??= sessao ? enviar("SessionEnd", { reason: motivo }).then(() => {}) : Promise.resolve());

  resumo.ativo = true;
  resumo.motivo = "ativo";
  resumo.eventos = Object.keys(hooks);
  return { hooks, resumo, iniciarSessao, encerrarSessao };
}
