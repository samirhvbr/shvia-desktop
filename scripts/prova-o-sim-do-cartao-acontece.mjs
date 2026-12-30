#!/usr/bin/env node
/**
 * What the person approves in a card happens (1.47.19).
 *
 * The runner's `PreToolUse` hook shows the card and tells the SDK "allow". For what Claude Code protects by itself (a file in
 * `.vscode`, `.claude`, `.git`, `.mcp.json`…) that is not enough: it asks once more, through `canUseTool`, and with nobody to
 * answer it refuses. The person said yes and the model read "which is a sensitive file". Measured with SDK 0.3.301 and 0.3.358.
 *
 * Only the real SDK can show this, so the proof uses it (`ensaio-do-runner.mjs`).
 */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { abrirEnsaio, bash } from "./ensaio-do-runner.mjs";

const ensaio = await abrirEnsaio("cartao");
const PROJ = join(ensaio.base, "proj");
mkdirSync(PROJ);
const gravar = (arquivo) => ({ name: "Write", input: { file_path: join(PROJ, arquivo), content: "{}\n" } });

const falhas = [];
try {
  const r = await ensaio.rodar({
    projeto: PROJ,
    nivel: "auto",
    turnos: [[
      gravar(".vscode/tasks.json"),
      gravar(".mcp.json"), // the person says no to this one
      // Auto releases it with no card, and then Claude Code is the one that asks.
      bash("mkdir -p .idea; echo x > .idea/workspace.xml"),
      bash("echo x > comum.txt"),
    ]],
    responder: (card) => !JSON.stringify(card.preview).includes(".mcp.json"),
  });
  const contexto = `cards ${JSON.stringify(r.cards.map((c) => [c.scope, c.policy, c.preview]))}, results ${JSON.stringify(r.results)} ${r.stderr.slice(-400)}`;
  for (const [arquivo, devia] of [[".vscode/tasks.json", true], [".mcp.json", false], [".idea/workspace.xml", true], ["comum.txt", true]]) {
    if (existsSync(join(PROJ, arquivo)) !== devia) falhas.push(`${arquivo} ${devia ? "was approved and is not there" : "was refused and is there"}`);
  }
  const pedidos = r.cards.map((c) => `${c.scope}/${c.policy}`).join(" ");
  if (pedidos !== "Write/always Write/always Bash/always") falhas.push(`expected one card for each of the first three calls, and got: ${pedidos}`);
  // It comes with `canUseTool`, and the page has no way to answer it.
  if (r.ferramentas.includes("AskUserQuestion")) falhas.push("the model is offered AskUserQuestion");
  if (falhas.length) falhas.push(contexto);
} finally {
  ensaio.fechar();
}
if (falhas.length) {
  for (const f of falhas) console.error(`🔴 ${f}`);
  process.exit(1);
}
console.log("[cartao] what the person approves happens, once asked · what they refuse does not");
