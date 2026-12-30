# claude-runner — motor "Claude Code (assinatura)" do Modo Code

Motor **paralelo** do Modo Code que orquestra o **cliente oficial** (Claude Agent
SDK) usando a **assinatura Pro/Max do usuário** e fala o **mesmo NDJSON do `anna`**
(`SHVIA-CODE/docs/embedding.md`). Por falar o mesmo protocolo, é **drop-in** atrás
do `code_bridge.rs` — o bridge e a UI de cards não mudam. O `code_bridge.rs`
escolhe o motor pelo campo `engine` do `spawn` (`engine:'claude'` → este runner;
ausente/`'gateway'` → `anna`).

## ⚠️ Fora do gateway

Este motor manda a inferência **direto do `claude` para a Anthropic** com a
assinatura do usuário — **sem passar pelo gateway do SHVIA**. Logo, **não há**
auditoria (`inference_requests`), quota, mascaramento LGPD nem medidor "Uso de
API" neste modo. É um **toggle paralelo** ("Motor: SHVIA gateway | Claude Code
assinatura"), não um substituto do `anna`.

## Instalação

```bash
./install.sh            # → ~/.local/bin/claude-runner (padrão anna)
```

**You normally do not run this.** Since SHVIA-DESKTOP 1.13.0 the app installs this runner itself, at its start,
when the machine has none and has Node 18+ (and keeps it current, 1.7.1): ADR-040 in `docs/decisoes.md`.
`SHVIA_RUNNERS_AUTO=0` turns the first install off. The script is still what runs — the app, the "Instalar
runner" button and this command are the same installer.

Pré-requisitos: **Node 18+** e o **Claude Code oficial autenticado**
(`claude login` ou `claude setup-token`). A assinatura é usada; **sem API key**.
O runner remove `ANTHROPIC_API_KEY` do próprio processo para garantir o fallback
à assinatura.

## Live approval

When `window.__shviaCode.recursos.claudeApproval === true`, a compatible Web page can call
`await bridge.send({type: "approval", level}, session)` for a local Claude session.
Serialize changes per session and wait before sending the next turn or decision.
A successful reply is `{ok: true, level}` with the effective engine level. Check it before
advertising the change. An absent capability, a mismatched reply or a rejection leaves
the change unconfirmed. An older runner that ignores the line causes the bridge to
reject after three seconds with `codigo: "claude_approval_unconfirmed"`.

The runner applies `manual`, `edit` or `auto` at the next tool check, including within a turn.
Full still uses Auto in the engine and leaves mandatory cards to the host. Other values
and a missing level select Manual. Plan remains a separate read-only restriction per turn.
No level change answers a pending gate or stop. A bare NDJSON line works without a reply.
The Desktop adds its own ticket and consumes the private `__approval_applied` reply
before replay or display. Session metadata reflects the last confirmed level on reload.

## Protocolo

Igual ao `anna` (`embedding.md`):

- **stdin**: `{"type":"user","text":…}` · `{"type":"exit"}` · `{"id":…,"decision":"approve"|"always"|"reject"}` · `{"id":…,"decision":"continue"|"stop","message":…}` (answer to a `stop_request`)
- **stdout**: `model` · `text{delta}` · `tool_call` · `tool_result` · `gate_request` · `stop_request` (only with `--parada host`) · `usage` · `turn_done` · `error`/`warn`

## Steering the turn in flight (1.11.0)

`{"type":"steer","text":"..."}`, sent while a turn runs, goes INTO it: `streamInput` on the turn's own query, as a
user message with `priority: "next"`, which the model reads before its next request. The runner answers
`{"type":"steer_applied","text"}` only when the main conversation starts that next request (a `message_start`
without `parent_tool_use_id`): `streamInput` resolving does not prove the model read it, and a correction that lands
while the model writes its last message never is. Still unconfirmed when the turn ends, it goes back to the host,
once, with `{"type":"steer_deferred","text"}`, and the runner does NOT run it: the host decides (the Code-mode page
puts it at the front of its own queue, where its turn bookkeeping lives). With no turn running it is a normal message. Same contract as the
Codex runner (`turn/steer`). Rules and the real-SDK measurement: `orientacao.mjs`; test: `orientacao.test.mjs`.

## The Run (1.5.0) — `--parada host`, `--teto-iteracoes`, `--teto-custo`

Block B2 of `docs/code/RUN-20260910.md`. With `--parada host` the runner installs the SDK
`Stop` hook: when the model wants to end a turn, the runner emits a `stop_request`
(`id`, `iteration`, `last`, `reason`), **blocks**, and does what the host answers —
`continue` keeps the model going in the same context with `message` as its reason;
`stop` ends the turn as always. No answer in 60 s or stdin closed → `stop`. The runner
never decides; the page does, on behalf of the server's orchestrator (ADR-034).

`--teto-custo X` goes to the SDK as `maxBudgetUsd`, **added to what the session had already cost**
when the turn opened (the SDK counts the session's cost against the budget, and Claude Code restores
it on `resume`: against the bare cap a session past it could not run another turn). A hit cap comes
back as `warn` + `turn_done`, never as a silent end. Without the flags nothing changes from 1.4.x.

`--teto-iteracoes N` is **not** an SDK cap since 1.13.2. It is the number of the orchestrator's
rounds, which the page counts and enforces at every stop; as `maxTurns` it counted the agent's own tool
rounds, and a Run — one held-open turn — ended on its second iteration with *"Reached maximum number
of turns (100)"*. The desktop still passes the flag; the runner ignores it.

**The `usage` event carries the turn's cost, not the session's.** The SDK's `total_cost_usd` is the cost
of the session so far; the runner reports `cost` as the difference from the last result (a total
below the last one is a new session), `cost_session` as the running total, and marks the event
`cost_scope: "turn"`. A page that does not know the marker treats `cost` as it always did — as the
session's — and subtracts it itself (SHVIA-WEB 2.111.108 and later).

Module: `parada.mjs`, proved by `parada.test.mjs` (`node --test claude-runner/`) and, for the event
translation, by `npm run prova:runner`.

## Permissão (a regra "nada roda/escreve sem o dev ver")

A política é um **PreToolUse hook + `settingSources: []`** (o hook é a autoridade
única e bypassa as allow-rules; o settings-vazio impede o `~/.claude/settings.json`
pessoal do usuário de auto-aprovar). Leitura (`Read`/`Glob`/…) = auto; o resto vira
`gate_request` (bloqueia) → decisão do card → `allow`/`deny`. O `gate_request.id`
é o `tool_use_id` real (casa com o `tool_result`).

Claude Code also protects some files by itself (`.git`, `.vscode/`, `.claude/`, `.mcp.json`…). For those it asks once more after the hook
allowed the call, through `canUseTool` (1.47.19). A card already approved for that call is the answer; when the level had released
it with no card, the person gets one, with `policy: "always"`.

## The sandbox around what nobody approved (1.54.0)

At `auto` a test, a build or a script runs with no card, and it does what the project and its dependencies say. On macOS it now runs in the
Agent SDK's sandbox. Why, and what was measured: [ADR-056](../docs/decisoes.md#adr-056--what-the-claude-engine-runs-with-no-card-is-isolated-macos).

**What goes in.** The lines that run code nobody has read: `npm test`, `node x.js`, `make`, `./run.sh`, `xargs sh`, a program that is not known
(`rodaCodigo` in `isolamento.mjs`). And the ones that put in the project files that the line does not name, such as `tar x`, `unzip`, `cp -R` and
`git apply`: one of those files may be a git hook. `git`, `gh`, `docker ps` or `sed` do what the line says, and run as before. So does what the
person approved in a card, and everything in Full.

**What is closed in there.**

| | |
|---|---|
| Writing | Only the project and a temporary folder of the project's own (`/tmp/shvia-isolado-<uid>/…`, kept for the caches). In the project not a `.git`, the git hooks, a file that git reads its settings from, nor the files that run code later or instruct an agent (`.vscode/`, `.mcp.json`, `AGENTS.md`…) |
| Reading | Not SSH and cloud keys and Claude's own login (the SDK's list), and other logins such as `gh`, `.netrc`, Docker, browsers and the macOS login keychain (`LOGINS`), nor a login of Claude's in the environment. The rest of the home folder can be read |
| Network | Closed. Each address is a question, and the answer is good until the session ends. On macOS the services of this machine (`127.0.0.1`) are open: the system's rule that lets a test open a server opens them too |

**New cards at `auto`.** All have `policy: "always"`, so the page never answers them by itself, except in Full.

- To leave the sandbox: Claude asks, after something failed in there. `preview.outside_sandbox: true`. The yes is good for that program (`npx playwright`,
  `node a.js`) until the session ends, and the card says which.
- For Swift, Xcode and the simulator, which do not work in there: the question comes before the attempt, once for the session and for all of them.
- For an address: scope `SandboxNetworkAccess`, `preview.sandbox_network: true`, `preview.command: "rede: registry.npmjs.org"`. A no lasts for the turn.
- For `git add` of another repository that is lying in the project: git obeys it from then on, and an isolated command may have left it there.
- For a git command that runs a hook that calls the project (`git, com os ganchos do projeto` on the card), such as a commit with a `pre-commit` that runs
  `node scripts/x.mjs` or `lint-staged`: once for the session, and before the attempt. A hook of plain shell asks nothing.
- For a commit in another repository inside the project (`git em <folder>` on the card), once for each. Reading it needs no card: a line whose git would
  use a repository that is not the project's own nor a submodule runs isolated.

While it is on, everything that the runner starts has two settings more: the PATH loses the folders of the project (a `./node_modules/.bin` there could
be giving the `git` that runs outside), and git does not take a folder for a bare repository unless it is told to (`safe.bareRepository`).

**Turning it off or on.** `SHVIA_SANDBOX=off`, or `sandbox = "off"` in `anna`'s `config.toml`. The same file has `sandbox_write = ["~/folder"]`, for a
command that writes outside the project. **On Linux it is off until asked for** (`SHVIA_SANDBOX=on` or `sandbox = "on"`, with `bubblewrap` and `socat`
installed): there the SDK keeps some twenty empty files in the project while a command runs, and git, an editor and other agents see them. It also takes no
patterns there, so an isolated command can write in the temporary folder of the person's other Claude Code sessions. Windows has none.

When it is wanted and cannot start, commands run as before and the person gets one `warn`. A line that should be in the sandbox and finds itself
outside does not run.

**What else does not work in there on macOS (measured):** a browser such as Chrome, and writing a `.vscode/` folder anywhere in the project, which some npm
packages bring. Claude asks to run those outside.

Module: `isolamento.mjs`, proved by `npm run prova:isolamento` with the real SDK (a Mac in `claude-sandbox.yml`, Linux in `ci.yml`).

## ai-memory capture (1.45.0)

`settingSources: []` also keeps out the hooks that `ai-memory install-hooks --agent claude-code`
writes into the person's Claude Code settings, so until 1.44 no Code mode session reached their
ai-memory. The runner now replays those hooks itself
([ADR-053](../docs/decisoes.md#adr-053--code-mode-sessions-reach-the-persons-ai-memory-through-the-hooks-its-installer-wrote)):

- **Discovery.** At start it reads the settings file Claude Code would read for this process
  (`$CLAUDE_CONFIG_DIR/settings.json`, else `~/.claude/settings.json`) and takes, per event, the
  first **native** ai-memory entry: `<…/ai-memory> [--data-dir D] hook --event E --agent claude-code …`.
  Bin, data dir, server URL and flags are the installer's. Nothing else of that file is used.
  Refused: the legacy `.sh` hooks (they need Claude Code's environment), an entry with
  `--auth-token` on its command line, anything that needs a shell (`;`, `|`, a variable other than
  `$HOME`), and an executable that is not on disk. No entry → no hooks, no change.
- **Forwarding.** Each event runs that command with the event JSON on stdin, detached, and the hook
  returns `{}` at once: it never decides, never adds context and never waits. The payload goes through
  a `0600` temporary file removed right after the spawn; nothing is logged.
- **Session start and end.** The SDK (0.3.329) fires no `SessionStart`/`SessionEnd` for callback
  hooks, so the runner sends a `SessionStart` before the first event of a new session and a
  `SessionEnd` when its process exits. A real one from a later SDK replaces the stand-in.
- `SHVIA_AI_MEMORY=0` in the runner's environment turns it off.

Module: `ai-memory.mjs`, proved by `ai-memory.test.mjs`.

## Approval levels, plan turns and the other flags

`--aprovacao manual|edit|auto` (default `manual`) mirrors `anna`'s three levels; the SDK's
`permissionMode` is not used, because the `PreToolUse` hook is what emits the `gate_request`
the page renders. `bypassPermissions` and `dontAsk` are never used (ADR-032). What each level
does is decided by `decidir()` in [`politica.mjs`](politica.mjs):

- **Every level:** a read inside the project folder runs without a card; a read outside it asks
  (`confirm`). Reading a protected path (the secret denylist shared with `anna`: `.env`, keys,
  `.ssh`, `.aws`, `.git`, `credentials`, …), network egress (`WebFetch`, `WebSearch`, and a `Bash`
  command `comandoDeRede()` recognizes as network), a command `comandoDestrutivo()` recognizes as
  destructive and a command in which `caminhoProtegidoNoComando()` finds a protected path always
  ask, with an `always` card the page never approves by itself. These are pattern checks over the
  command text; the functions and their tests are the exact contract. A line the policy cannot
  read to the end (substitutions nested more than 16 deep, scripts in scripts more than 4 deep)
  asks as `always` too, and so does an error of the policy itself (`decidirSeguro()`, 1.42.6); if
  the hook fails even so, it denies the call instead of throwing.
- **Every level, the file-writing tools (1.36.6):** a write by `Write`, `Edit`, `MultiEdit` or
  `NotebookEdit` goes through the same fence as a read before any level releases it. A protected
  path, an agent instruction file (`ANNA.md`, `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, as in
  `anna` 0.15.4) or Claude Code's `.claude/settings.json` / `settings.local.json`, and any path
  outside the project folder ask with an `always` card, by the requested name or by where a
  symlink really leads. So does a file that runs code later without anybody running the project: a task of the
  editor (`.vscode/`, `.idea/`), a commit hook (`.husky/`, `.githooks/`), an agent's configuration (`.mcp.json`,
  `.claude/` commands, agents, hooks and skills, `.cursor/`, `.codex/`, `.gemini/`), `.envrc` and the like. The list is
  `rodaDepois()`, the same as `anna`'s since 0.17.1. Names are compared the way a disk that ignores case does: on a Mac
  `.mcp.jſon`, with a long s, opens `.mcp.json`. A read outside the project whose card shows only a path inside it (through
  a symlink) asks as `always` too, because the page's check would read that card as inside.
  **This is the fence of those four tools and nothing more:** a `Bash` command is not a write to
  this policy, so at `auto` a shell can write what they cannot (see "What `auto` does not cover").
- **`edit`:** file edits inside the fence also run without a card.
- **`auto`:** what is not in the "always ask" set above runs without a card. The command is read
  the way the shell runs it (1.36.6, corrected in 1.42.6): quotes and backslashes resolved,
  `$(…)` and backticks judged as scripts of their own even inside double quotes and kept whole in
  the word they are part of (`X=$(echo a b) rm -rf V` is an assignment and then `rm`), the shell's
  keywords (`then`, `do`, `!`) skipped, and every word after a command that starts another command
  (`sudo`, `env`, `xargs`, `timeout`, `nice`, `time`, `find -exec`, …) judged as the command it may
  start; the string `env -S` splits, the body of `function f { … }`, the word a `<<<` hands to a
  shell and a command named by a brace expansion (`{rm,-rf,V}`) are read too (1.42.6).
  A comment is not read (`ls # list; rm -rf V` asks nothing), and a `<<` inside a comment, a
  `${…}`, a `$[…]` or a `((…))` opens no here-document. A here-document body is text unless the
  command it goes to runs it (a shell, `.`, `source`, `sudo -s`, `su`, `at`, `batch`, `parallel`),
  and so is a here-string. A pipe into any shell asks, named or wrapped as it may be (`| zsh`,
  `| env bash`, `| "bash"`), and so does a pipe into one of those (`| su`, `| at now`). A flag that the line completes when it
  runs (`-r$(echo f)`) counts as any flag. A redirection in front of the command
  (`2>/dev/null rm -rf V`, `2>&1 bash <<EOF`) is skipped as `KEY=value` is. A line whose command
  name is decided when it runs (a variable, a substitution, a glob) asks as `always`
  (`sintaxeIlegivel()`). The name is the part after the last `/`, so `$HOME/bin/tool` and
  `$(pwd)/node_modules/.bin/vitest` are `tool` and `vitest`; but a directory that an unquoted
  expansion may split into words still asks (`X='rm -rf V #'; $X/tool` runs `rm`), and only a
  quoted one, `$(pwd)` and a plain `$NAME` that the line cannot have bound are read: no assignment
  to it (or to `IFS`), no `${NAME:=…}`, no `read`, `export`, `declare`, `mapfile`, `printf -v`,
  `eval`, `source` or `for` anywhere in the line, and not a variable the shell sets itself
  (`$_`, `$REPLY`, `$BASH_REMATCH`). `$'…'` is decoded as bash does (`$'\x72m'` is `rm`); an
  escape that cannot be decoded asks.
  The checks are held against what they replaced: `politica-diferencial.test.mjs` runs about 1,400
  command lines through this policy, the frozen 1.36.5 one and the frozen master 1.42.4 one, and a
  line that either asked about must still ask unless the test names a reason.

### What `auto` does not cover

The level trusts the agent with the shell. These checks read the words of a command line: they
catch spellings, not intent, and they are a tripwire, not a sandbox. The sandbox is another thing (1.54.0, above): it does not ask,
it limits what a program or a script reaches, and a line of the shell's own such as the first one below is not in it. Each line below runs with no
card at `auto`. Every one was run by a real shell (bash 5.3 or zsh 5.9) in a sandbox with `rm` and
the like stubbed, and its effect was seen: the stub called, the file written or read.
`politica-diferencial.test.mjs` asserts each is still open and fails the day one closes, so that
this list is edited in the same commit.

- **`Bash` writes anything.** The fence above belongs to the four file-writing tools.
  `echo PWNED > CLAUDE.md` and `echo x >> ~/.bashrc` run with no card at `auto`, where `Write` of
  the same files asks. 1.36.6 said that no level writes an instruction file or a path outside the
  project unasked; that is true of the tools and was never true of the shell.
- **A word that is decided when the line runs:** a flag held in a variable (`F=-rf; rm $F V`), or
  made by a substitution (`rm $(echo -rf) V`); a glob that names a protected file (`cat .e*`,
  `cat .en?`, `cat .*` read `.env`). `rm -$X V` and `rm -r$(echo f) V` ask. The same behind a
  runner: `X=rm; env $X -rf V` (only the first command of each segment is read for a name decided
  when it runs), and flags that a program reads from its input (`xargs rm <<EOF` with `-rf V` as
  the body).
- **A line the shell reads in a way this does not:** a here-string written before the shell's name
  (`<<< 'rm -rf V' bash`; after it, `bash <<< '…'` asks); a brace expansion behind a runner
  (`env {rm,-rf,V}`; only a command's own name is read for braces); an abbreviated long option
  (`env --split 'rm -rf V'`, since GNU `env` takes any unique prefix of `--split-string` and this
  reads `-S` and the full spelling); and, in zsh only, `function f g { rm -rf V; }; f`, which
  defines two functions (only one name is skipped).
- **Something the agent wrote or a program runs later:** a script it wrote and ran
  (`echo 'rm -rf V' > x.sh; bash x.sh`, and `. x.sh`, `source x.sh`); a process substitution into
  a shell (`bash <(echo 'rm -rf V')`); a string the shell runs on exit (`trap 'rm -rf V' EXIT`); a
  program that runs a command (`python3 -c "import os; os.system('rm -rf V')"`, `perl -e`); a
  here-document body that a program runs, which 1.36.6 reads as text (`make -f - <<EOF` with a
  recipe, `python3 - <<EOF`; 1.36.5 asked about the first); a pipe into a `parallel` that has
  no command (`echo 'rm -rf V' | parallel` runs each line; `parallel <<EOF` is read). Programs
  that start a shell or keep lines for later, `script`, `chroot`, `unshare` and `crontab -`, are
  not read as scripts either (not measured here).
- **A shell fed by a pipe from inside a group, or started with `-c`:**
  `echo 'rm -rf V' | (cd /tmp; bash)` (`| (bash)` and `| { bash; }` ask; only the first command of
  the group is looked at), and `echo 'rm -rf V' | env bash -c bash` (the script `bash` is judged
  on its own, as a command that reads no pipe).

None of these is new in 1.42.6 except `make -f - <<EOF`; the rest ran with no card on 1.36.5 too,
and the test records what 1.36.5 said of each.

A **plan turn** (`plano: true` on the user message, the page's "Plan") denies every tool that
is not a read before the level is consulted (`decidirNoPlano`), so no approval can release a
write in that turn. Tests: `politica.test.mjs`, `plano.test.mjs`.

| Flag | What it does |
|---|---|
| `--version` | Prints `claude-runner <version>` from `package.json` (a version carrier of this repository) and exits |
| `--claude-code-version` | Prints the Claude Code version the Agent SDK beside it carries (`claudeCodeVersion`, e.g. `2.1.329`) and exits; nothing and exit 1 without the SDK. Not the `claude` on PATH, which the runner never starts (1.43.4) |
| `--modelos` | Prints the Claude Code catalogue from the SDK's `supportedModels()` and exits; a control request, no turn |
| `--uso` | Prints the plan limits of the account it was started under (`uso.mjs`) and exits; no turn, no tokens |
| `--model`, `--effort`, `--cwd` | Model, effort level and project folder of the session |
| `--aprovacao` | The approval level above |
| `--parada host`, `--teto-custo`, `--teto-iteracoes` | The Run (section above) |

The account is chosen by the desktop, not by a flag: it sets the profile's variable
(`CLAUDE_CONFIG_DIR` or `CLAUDE_SECURESTORAGE_CONFIG_DIR`) in the runner's environment
([docs/code/CONTAS-CLAUDE.md](../docs/code/CONTAS-CLAUDE.md)).
