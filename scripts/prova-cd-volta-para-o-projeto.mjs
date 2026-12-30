#!/usr/bin/env node
/**
 * A `cd` out of the project does not outlive its own command (1.6.51).
 *
 * The page decides a Bash card by reading its text: in its Auto mode (the default) a `confirm`
 * card it judges "inside the project" is approved by nobody. A relative path reads as inside,
 * so `cat hosts` is approved on sight — which is only right if the command really runs in the
 * project. Two things of the SDK's make that true, and this proof measures both with the REAL
 * runner and the REAL SDK binary, against a local stand-in for the Messages API that scripts
 * the model (nothing leaves 127.0.0.1, no tokens are spent):
 *
 *   1. after a command that leaves the allowed directories, the SDK puts the shell back in the
 *      project and says so ("Shell cwd was reset to <project>"), so the next command, in the
 *      same turn, runs in the project;
 *   2. the runner opens each turn with `resume`, and the cwd starts from `cwd` again. SDK
 *      0.3.270s made a `cd` persist across the turns of ONE streaming session; the runner does
 *      not use one (1.6.48 read that changelog line as a gap; this measured it).
 *
 * A control keeps the first measurement honest: `cd sub`, inside the project, must persist to
 * the next command. If an SDK stopped persisting any `cd` at all, "the next command ran in the
 * project" would pass for the wrong reason.
 *
 * The runner, the SDK and the stand-in are in `ensaio-do-runner.mjs`, which says what it needs to run.
 */
import { mkdirSync } from "node:fs";
import { join, sep } from "node:path";
import { abrirEnsaio, bash } from "./ensaio-do-runner.mjs";

const ensaio = await abrirEnsaio("cd");
const PROJ = join(ensaio.base, "proj");
const FORA = join(ensaio.base, "fora");
for (const d of [join(PROJ, "sub"), FORA]) mkdirSync(d, { recursive: true });

// Turn 1 = `cd <target>` then `pwd`; turn 2 = `pwd`. `manual`: every Bash command becomes a `confirm` card, the case where
// the page decides.
const run = (target) => ensaio.rodar({ projeto: PROJ, nivel: "manual", turnos: [[bash(`cd ${target}`), bash("pwd")], [bash("pwd")]] });

const falhas = [];
const inside = (p) => p === PROJ || p.startsWith(PROJ + sep);
let ctl;
try {
  const out = await run(FORA);
  ctl = await run("sub");
  const shown = (r) => JSON.stringify(r.results);
  if (out.turns !== 2 || ctl.turns !== 2) {
    falhas.push(`the runner did not finish two turns (${out.turns}, ${ctl.turns}): ${out.stderr.slice(-600)}`);
  } else {
    const [cdOut, pwdOut, pwdOut2] = out.results;
    const [, pwdCtl, pwdCtl2] = ctl.results;
    // The card for the `cd` itself must show where it goes: that is what the page judges.
    if (!out.cards[0] || out.cards[0].policy !== "confirm" || !String(out.cards[0].preview?.command).includes(FORA)) {
      falhas.push(`the \`cd\` card does not show its target to the page: ${JSON.stringify(out.cards[0])}`);
    }
    if (pwdCtl !== join(PROJ, "sub")) {
      falhas.push(`control: \`cd sub\` did not reach the next command (${shown(ctl)}). Without persistence the checks below prove nothing`);
    }
    if (pwdOut !== PROJ) {
      falhas.push(`after an approved \`cd\` out of the project the next command ran in ${pwdOut}, not the project (${shown(out)}): a relative path there is outside while the page reads it as inside`);
    }
    if (!/Shell cwd was reset to /.test(cdOut ?? "")) {
      falhas.push(`the SDK no longer says it reset the shell (${JSON.stringify(cdOut)}): check how it keeps the cwd now`);
    }
    if (pwdOut2 !== PROJ) falhas.push(`the next turn started in ${pwdOut2}, not the project`);
    if (!inside(pwdCtl2 ?? "")) falhas.push(`after \`cd sub\` the next turn started outside the project: ${pwdCtl2}`);
  }
} finally {
  ensaio.fechar();
}
if (falhas.length) {
  for (const f of falhas) console.error(`🔴 ${f}`);
  console.error(`\n${falhas.length} problem(s): a Bash card the page approves as "inside the project" may run outside it.`);
  process.exit(1);
}
console.log(`[cd] the shell returns to the project after a \`cd\` out of it, and each turn starts there · the control persists within the turn, ${ctl.results[2] === PROJ ? "not" : "and also"} across turns`);
