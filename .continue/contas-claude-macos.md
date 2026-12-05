# Proposal — account profiles that are true on more than one machine

## Decision brief: read this first (05/12/2026)

> This brief was written for the owner's decision on queue item M1; the recorded choice is "Quero ler antes".
> It was checked by reading the code on Desktop `origin/master` `e85845a` (1.46.4) and SHVIA-WEB
> `origin/master` `4956f833`. Nothing was run, no account was opened, and no Keychain or local
> registry was touched. The proposal below is kept as it was written on 08–09/09/2026.

**In one line:** two of the three questions are answered in shipped code (1.4.28, 1.5.17, 1.6.1,
1.13.1, 1.39.2), and the third shipped in a different form than proposed. The one thing still open
is whether to delete `semente()`.

### The three questions, as the code answers them today

1. **How each profile picks its variable.** Each registry entry stores `var`, a closed enum
   of two names: `CLAUDE_CONFIG_DIR` (the whole configuration home) or
   `CLAUDE_SECURESTORAGE_CONFIG_DIR` (the login only).
   - A file written before the field existed has no `var`, which reads as `CLAUDE_CONFIG_DIR`.
   - An unknown value drops the entry (since 1.39.2).
   - The child process gets exactly that one variable.
   - "Connect my CLI" writes a credential-only profile's `settings.json` to the shared `~/.claude`.

   Proof: `src-tauri/src/contas_claude.rs` → `Var`, `do_json()`, `resolver()`, `aplicar()`;
   `src-tauri/src/cli_config.rs`, the destination filter on `Var::ConfigDir`. This is option C below.
2. **How the person registers an alias from the app.** In Settings → *Contas do Claude Code*,
   a button asks the person's shell which functions and aliases (aliases since 1.13.1, ADR-041)
   set one of the two variables. The screen shows each one as alias, variable, directory, and
   whether the directory exists. The person types a label and presses *Cadastrar*.
   - The page sends only the alias and the label.
   - The native side asks the shell again and stores the pair it resolves.

   Proof: `contas_claude.rs` → `descobrir()`, `candidatos_de()`, `registrar_por_alias()`;
   `src-tauri/src/code_bridge.rs`, the verbs `claudeAccountsDetect` and `claudeAccountAdd`.
   The native directory picker proposed below was **not** built, and there is no in-app way to
   enter a pair by hand. Editing `contas-claude.json` is the only other path.
3. **How the Desktop tells a missing login from an unknown state.** `claudeAuthStatus` runs
   `claude auth status --json` under the profile, and the Desktop then decides whether it can
   vouch for where the answer came from (`proveniencia`).
   - **Missing:** `loggedIn: false` with `confirmada`. This happens with no profile, or with a
     `CLAUDE_CONFIG_DIR` profile whose answer reports the same `configDirectory`.
   - **Unknown:** `nao_confirmavel` or any error code (`cli_ausente`, `cli_falhou`,
     `resposta_ilegivel`, `resposta_sem_forma`). A credential-only profile is *always*
     `nao_confirmavel`, because that variable moves only the key.
   - The screen shows unknown as «Não consegui confirmar…» or «Não consegui perguntar…», and
     never as «Não conectado».

   Proof: `src-tauri/src/code_bridge/login.rs` → `claude_auth_status()`, `proveniencia()`;
   the contract is in `src-tauri/src/code_bridge/shim.rs`. This **replaced** the Keychain
   existence probe proposed below, because measurement showed a slot can exist with
   `loggedIn: false`. **Limit today:** the SHVIA-WEB login box asks only about the default
   account (`claudeAuthStatus` with no `accountId`, `public/js/app.js`). So the per-profile
   answer exists on the Desktop side but is not shown yet, and for a credential-only profile it
   would always be «Não consegui confirmar…».

### What `semente()` does today, and what removing it would change

`semente()` runs only inside `carregar()` (`contas_claude.rs`), in three cases:
- there is no registry file;
- the file does not parse;
- the file cannot be read.

It never writes over a file that parses. So no update, and no removal, changes a valid
registry.

| Situation | What the person sees today | If `semente()` were removed |
|---|---|---|
| First install, no `~/.claude-blue3` / `~/.claude-pessoal` (the owner's Mac) | Only «Padrão do sistema». An empty registry is written. Accounts come from the detect button. | **No change.** |
| First install, one or both legacy directories exist (the ADR-033 Linux layout) | «Empresa · Blue3» and/or «Pessoal», as `CLAUDE_CONFIG_DIR`, with no action, written to the file. | Only «Padrão do sistema». The person presses *detect*: this works when a shell alias or function sets the variable (the owner's `claude-me` / `claude-b3` do). A machine with the directories but no alias has **no in-app path**, only a hand edit. |
| Valid registry with a selected account | The saved profiles and the selection, as written. The seed is never consulted. A profile whose directory is gone stays listed as unavailable and refuses turns (`conta_indisponivel`). | **No change.** |
| Registry cannot be loaded: **invalid JSON** | The file is moved aside as `contas-claude.json.unreadable-<seconds>` and a fresh seed is written. The saved profiles leave the picker but their bytes are kept, and the selection returns to «Padrão do sistema». If the move fails, the seed is shown for that read and nothing is written. | The same, but the fresh file holds only «Padrão do sistema». On a legacy-directory machine the two automatic profiles are gone too. |
| Registry cannot be loaded: **no read permission** | The file is left untouched. Every read shows the seed, which is not written. Every write is refused (`escrever()`): selecting or registering does not persist. `claudeAccountAdd` replies success, but the list it returns lacks the new account. | The same, showing only «Padrão do sistema». |

**Saved profiles stay available, with or without the seed:**
- across updates;
- when a directory moves: the profile is listed as unavailable until the directory is back or
  the person logs in there again, with no re-registration;
- when read permission is restored: nothing was overwritten, so every profile comes back.

**Someone has to register again:**
- after invalid JSON, unless they fix the `.unreadable-*` copy and rename it back. *Detect*
  recovers only the profiles a shell alias or function defines, so hand-written ones need a
  hand edit again;
- when an entry is dropped on read: unknown `var`, a directory outside the home, or an invalid `id`;
- without the seed, also after a fresh install or such a reset on a legacy-directory machine.

**What removal gains:**
- one rule instead of two: every profile is something the person registered;
- the owner's two hardcoded names leave a product module;
- after an invalid-JSON reset, the picker shows nothing that looks registered but was guessed.

**What removal loses:**
- zero-action profiles on a fresh install of the Linux layout;
- the only in-app route for a machine with the directories but no alias;
- a non-empty fallback when the registry is unreadable.

**What removal also needs:** the WEB copy `claude_accounts_empty` (SHVIA-WEB `lang/js/*.php`)
still tells the person the app looks only for those two folders and never reads `.zshrc`. That is
already stale, and after removal it would be plainly wrong, so it would change in the same delivery.

### The decision that is still yours

**Delete `semente()`, or keep it?**
- **Delete:** a fresh install starts with «Padrão do sistema» only, and accounts come from
  *detect* or a hand edit.
- **Keep:** the seed stays as it is, and this proposal is closed as answered by 1.4.28–1.39.2.

The historical text below names ADR-034 for this proposal. That number now belongs to the Run,
so none is attached here.

### Recommendation: keep `semente()`, and fix the stale texts instead

- **The seed did not cause the Mac problem.** On the Mac the seed offers exactly what removal
  would: only the default. The Mac problem was solved by `var` plus *detect*, and the seed never
  overrides a saved registry.
- **The proposal's own condition for deleting it is not met.** It said to delete the seed "once
  the gesture exists", meaning a native picker that registers any layout. What shipped is shell
  detection, which misses a machine with directories and no alias. Deleting the seed now leaves
  that machine with only a hand edit.
- **The losses are concrete and the gain is tidiness.** Removal costs real convenience on a fresh
  Linux install and the fallback when the file is unreadable, and buys one rule instead of two.

The small follow-up, separate from this decision, is correcting the stale texts:
- the module header of `contas_claude.rs` (lines 11–27 still say `aplicar()` can express only
  one variable);
- the WEB `claude_accounts_empty` copy.

If you prefer deletion, ship it together with that WEB copy change, and decide first whether a
machine with no alias should get a manual-pair path or a documented hand edit.

---

## Historical proposal (08–09/09/2026, unchanged)

> **Status: proposed, not decided.** WIP under `.continue/` per `CLAUDE.md`. If it is
> accepted it becomes ADR-034 and this file migrates to `docs/`; if it is rejected, the
> rejection is worth writing down too, because the measurement that motivated it stands
> either way.
>
> **The measurement is not part of this proposal** — it is already established and lives in
> [`docs/code/CONTAS-CLAUDE.md`](../docs/code/CONTAS-CLAUDE.md) ("macOS: a variável que
> separa as contas do dono é outra", 08/09/2026). What follows only decides what to build.

---

## The problem in one paragraph

`contas_claude::semente()` offers a named profile only when its directory exists, and it
knows two names: `~/.claude-blue3` and `~/.claude-pessoal`. On the owner's Mac neither
exists, so the picker offers `Padrão do sistema` and nothing else. The accounts *are* there
— behind `CLAUDE_SECURESTORAGE_CONFIG_DIR`, a variable this module cannot express, pointing
at directories that are empty because on macOS that variable is a key into the Keychain and
not a store. Three separate logins exist on the machine and the app can reach exactly one
of them: the default, which is the one nobody chose.

**Widening the hardcoded list does not fix it and is not proposed.** Registering a
`-cred-` directory as a `dir` makes `aplicar()` export it as `CLAUDE_CONFIG_DIR`, which on
Linux gives `Not logged in` and on macOS gives the right credential with a blank
configuration home that forks settings, history and project state in silence. Two operating
systems, two different wrong answers, one registry entry. The failure modes are measured in
the doc linked above.

**Everything below keeps the module's stated principles unchanged:** the page sends an ID
from a closed list and never a path; shell aliases are never parsed; credentials are never
read, moved or created. Where a proposal comes close to one of those lines, the section
says where the line is.

---

## Question 1 — which variable should a profile be allowed to name?

### The three options

**A. Replace `CLAUDE_CONFIG_DIR` with `CLAUDE_SECURESTORAGE_CONFIG_DIR`.**
Matches the owner's Mac exactly: shared configuration, separate logins. Cheapest change to
`aplicar()` — one string.

- 🔴 **It breaks the machine ADR-033 was validated on.** The Linux profiles are
  configuration homes; re-exporting their paths under the other variable would key
  credentials by a path whose Keychain/credential entry was never written, and every
  existing `contas-claude.json` in the fleet silently changes meaning on upgrade.
- 🔴 **It quietly undoes 1.4.19.** A securestorage profile has **no configuration home of
  its own** — that is the whole point of it. So `cli_config.rs` cannot write
  `settings.json` "into the profile": there is no such place. Writing into the
  securestorage directory would put the file somewhere the client never reads — a silent
  no-op, which is the exact defect 1.4.19 fixed for the other variable.

**B. Keep `CLAUDE_CONFIG_DIR` only, and let the user migrate.**
Zero code. The owner would re-`claude login` into `~/.claude-blue3` and `~/.claude-pessoal`
and get separate configuration homes as a bonus.

- Honest and cheap, and for a single-user product not absurd.
- 🔴 But it makes the app dictate the shell layout, and the module's own posture is the
  opposite: it reads the machine and never tells the machine what to be. It also throws
  away the property the owner deliberately chose — one shared `~/.claude` (settings, MCP
  servers, history, `projects/`) with two logins. Migrating means either duplicating all of
  that or losing it in one of the two accounts.
- 🔴 And it leaves the Desktop reaching the *default* login, which is a third account
  nobody selected.

**C. Record the variable per profile. ← recommended**

`contas-claude.json` gains one field per entry, from a **closed enum of exactly two**:

```json
{
  "contas": [
    { "id": "empresa-blue3", "rotulo": "Empresa · Blue3",
      "var": "CLAUDE_SECURESTORAGE_CONFIG_DIR", "dir": "/Users/samir/.claude-cred-blue3" },
    { "id": "pessoal", "rotulo": "Pessoal",
      "var": "CLAUDE_SECURESTORAGE_CONFIG_DIR", "dir": "/Users/samir/.claude-cred-pessoal" }
  ],
  "selecionada": "padrao"
}
```

- `var` is absent in every file written before this change, and **absent means
  `CLAUDE_CONFIG_DIR`** — so every existing registry keeps its exact current meaning and
  the Linux machine needs no edit.
- The enum is closed to two names. Anything else is **discarded** on read, like a bad `id`
  or an out-of-home `dir` — `normalizar` already has that posture and this is one more
  clause in it. An open field would let a hand-edited file inject an arbitrary environment
  variable into a child process, which is a different and much worse feature.
- `var` **never crosses the bridge**, in neither direction. The page still sends an ID and
  still receives `{id, rotulo, disponivel}`. The invariant of ADR-026/ADR-031 is untouched
  because nothing about this field is page-supplied.
- `aplicar()` takes the profile rather than a bare path, and sets the one variable that
  profile names.

**Cost, stated plainly:** the mental model gets harder. `dir` now means two different things
depending on `var` — a configuration home, or a namespace string that is hashed and
otherwise unused. That is genuinely worse to explain than one field with one meaning, and
it is the price of being true on two machines instead of one.

### The consequence that decides it: `cli_config.rs`

"Connect my CLI" writes `settings.json` into the selected profile's directory (1.4.19). For
a securestorage profile that destination **does not exist**, and the correct destination is
the shared `~/.claude/settings.json`.

Only option C can tell the difference. Under A, `cli_config` would write into a
credential-namespace directory the client never reads — no error, no effect, and the user
discovers it by asking why the configuration "didn't take", which is precisely the bug
report 1.4.19 was written to prevent. So the proposal is:

> `Cliente::ClaudeCode.caminho()` receives `None` for a securestorage profile, landing on
> `~/.claude/settings.json`. The native confirmation dialog already shows the exact path
> before writing, so the user sees the shared destination and decides — no new UI needed to
> make it honest.

### What does **not** change under C

`resolver` keeps refusing a profile whose directory is missing (`conta_indisponivel`), for
both variable kinds. On macOS a securestorage directory does not technically need to exist
— the client only hashes the string — so this check is stricter than the platform requires.
**Keep it anyway:** on Linux the directory *is* where the credential file lives, so the
check is load-bearing there; and requiring a deliberate `mkdir` costs the user one command
and buys one rule that reads the same on both operating systems. A per-OS relaxation would
be a second thing to explain for no gain.

---

## Question 2 — how does a profile get registered at all?

> ### ✅ The owner decided, 09/09/2026: it lives in Settings, and the field takes the alias
>
> *"tinha que ficar em configurações essas definições"* and *"conta pessoal: um input para o
> usuário digitar — no meu caso eu colocaria `claude-me`, e na business `claude-b3`"*.
>
> **The alias cannot be executed, and that is measured, not assumed.** `whence -w` says both
> are shell **functions**, not commands, so there is nothing for the app to exec. And the
> body ends in `exec claude "$@"` — it launches the interactive CLI, which is not what the
> app spawns. The app spawns `claude-runner`, which speaks NDJSON. Running the alias would
> replace the process with a client the app cannot talk to. Typing `claude-me` in a field can
> never mean *"run this"*.
>
> **What the alias contributes is one line**, and that line is extractable. Asked for its
> definition, the shell answers:
>
> ```
> $ zsh -ic 'whence -f claude-me'
> claude-me () { ( … CLAUDE_SECURESTORAGE_CONFIG_DIR="$HOME/.claude-cred-pessoal" exec claude "$@" ) }
> ```
>
> So the field takes the alias, and the app **resolves it once, at registration time**, into
> the pair option C stores: the variable and the directory. What is persisted is that pair —
> never the alias name, which would mean resolving it again on every spawn and inheriting its
> fragility forever.
>
> **This does not break "shell aliases are never parsed" — it narrows it.** The rule exists
> because reading someone's `.bashrc` by hand is guesswork. Asking the shell for a definition
> is not reading the file, and the result is shown to the person before anything is stored:
> a resolution that grabbed the wrong line fails in front of them instead of silently running
> a turn on the wrong subscription.
>
> **Two costs, stated:**
>
> - 🔴 `zsh -ic` **sources the interactive config**, which is arbitrary code from the user's
>   own dotfiles. Once, at registration, never per turn — and it is the same code their
>   terminal runs on every open. It still has to be a deliberate act with a visible result,
>   not a background scan.
> - 🔴 **Extracting the variable from the body is a parse**, and it works for the shape
>   measured here. A function that computes the path, sets it conditionally, or uses another
>   name defeats it. The answer is not a cleverer regex: it is to show what was found and let
>   the person correct it, with the manual pair always available as the fallback.
>
> ### The refinement, and the trap in it — canonical alias names
>
> *"ou tornar um padrão: se existir `claude-personal` e `claude-business`, ele já está na
> config"*. Zero typing when the names match, which is the same ergonomics the Linux machine
> already gets from the directory seed.
>
> 🔴 **It is the same weakness as today's rule, moved one level.** Today the app hardcodes two
> DIRECTORY names and a machine that names them differently gets nothing. Hardcoding two
> ALIAS names does the same to a machine whose aliases are `claude-me` and `claude-b3` —
> which is the machine that produced this whole document. The convention only pays if the
> person adopts the names, and asking them to rename their shell is the app dictating the
> shell layout, which is the objection that sank option B.
>
> **So both, and the order matters.** The convention is the default that costs nothing when
> it fits; the typed field is what keeps it from being coercive when it does not. Neither is
> sufficient alone: the convention alone leaves this machine empty, and the field alone makes
> every machine type something it could have guessed.
>
> ⚠️ **And the convention cannot be checked the way the directory seed is.** `is_dir()` is
> free and runs at every boot; asking the shell for a function means starting an interactive
> shell, which is not something to do on every launch. The alias lookup belongs to a
> deliberate gesture — first run, or a "detect accounts" button in Settings — never to the
> boot path.

Today: seeded from two hardcoded names, or hand-edited into
`~/Library/Application Support/cloud.blue3.shvia/contas-claude.json`. There is no UI. On a
machine the seed does not recognise, the feature is invisible and the user is not told it
exists.

### Rejected: scan `$HOME` for `.claude-*` directories

Tempting, and wrong for the same reason parsing aliases is wrong: it infers meaning from a
name. `~/.claude-blue3` and `~/.claude-cred-blue3` are indistinguishable to a glob and mean
**different variables**. A scan would have to guess which, and guessing wrong produces the
silent-fork failure described above. Discovery by naming convention is a closed list whose
contents someone else writes.

### Proposed: a native "Add account…" gesture, and then delete the seed

Same shape as ADR-031's folder fence — **the path comes from the user's gesture**, not from
the page and not from a guess. `tauri-plugin-dialog` already provides the directory picker
the folder fence uses; the profile registration is:

1. native directory picker → `dir` (the page never sees it, never chose it);
2. native confirmation naming the two separations in the user's words, which sets `var`:
   *"Separate only the login (shared settings and history)"* →
   `CLAUDE_SECURESTORAGE_CONFIG_DIR`; *"Separate the whole Claude Code configuration"* →
   `CLAUDE_CONFIG_DIR`;
3. `rotulo` defaults to the directory's basename, `id` is derived from it and passed through
   `id_valido` with a numeric suffix on collision.

**Why not a proper form:** Tauri 2 has no native multi-field prompt, so a real form means a
second native window owned by the shell — a meaningful amount of new surface for a feature
one person uses on two machines. The picker-plus-confirm version above needs no new window
and no new IPC verb that carries a path. If the label matters more than it looks, a native
window is the upgrade path, not a redesign.

**Once the gesture exists, `semente()` should be deleted, not extended.** Its whole job was
to guess what the user had; a gesture asks. Hand-editing stays documented as the escape
hatch and the second-machine path — it is already validated on every read and that does not
change.

**Trade-off:** deleting the seed means the Linux machine, on a fresh install, no longer
gets its two profiles for free — it gets an empty list and one gesture per account. That is
a real regression in convenience for exactly one machine, and the argument for accepting it
is that the same convenience is what made this feature invisible on the other one.

---

## Question 3 — how should the screen say "registered, but no login here"?

`disponivel` means the directory exists. On macOS, for a securestorage profile, that now
reports **only that the user ran `mkdir`** — the client never writes there. It is the
weakest signal in the feature and it is the one the screen renders.

### Rejected: ask the client

The obvious idea — run the control channel and read whether it says logged-in — was tested.
`--modelos` returns an identical catalogue with and without the variable on macOS/2.1.265,
so it discriminates nothing here. Recorded in the doc so it is not proposed again.

### Proposed: a presence check on the credential store, advisory only

The client keys its credential store by `sha256(dir)[0:8]` (documented and measured). So
"does this profile have a login" is answerable by checking whether that **item exists** —
on macOS a Keychain query by service name with no `-w`, so no secret is read, nothing is
decrypted, and no authorization prompt appears.

**This does not cross the module's line.** Its principle is that credentials are never
read, moved or created. Existence is to a credential what `is_dir()` is to a file: the
module already decides `disponivel` by asking whether something is there without opening
it, and this is the same question asked of the right object.

The bridge grows one field alongside the existing ones, which keep their exact meaning:

| field | meaning |
|---|---|
| `disponivel` | unchanged — the directory exists. Still what gates the option. |
| `login` | `"presente"` · `"ausente"` · `"desconhecido"` |

`desconhecido` is the honest answer wherever the check is not implemented (Windows today)
or the derivation did not match, and it is what an older shell reports by simply not
sending the field — capability by presence, the same design as `recursos.conta`.

### 🔴 The constraint that makes this safe: it may inform, never block

This check depends on an **undocumented internal derivation** of the official client. If
the scheme changes, it starts reporting `ausente` for perfectly good profiles.

> `resolver` must **not** gain an arm for `login`. A profile with `login: "ausente"` stays
> selectable and still spawns. The screen may warn — *"no Claude Code login found for this
> profile on this computer"* — and must not disable the option.

This is deliberately the inverse of the module's posture everywhere else, and the reason is
the difference in what we know. `conta_desconhecida` and `conta_indisponivel` fail loudly
because they are facts this code establishes itself and can stand behind. `login` is a
reading of somebody else's private implementation. A check we cannot fully trust must never
be able to refuse a turn — the worst outcome of a stale derivation should be a wrong
warning, never a working account the app declines to use.

---

## What this proposal does not answer

- **Windows.** Untouched, unmeasured, and the credential store is a third mechanism again.
  `login` reports `desconhecido` there until someone measures it.
- **Whether a turn actually differs per account on macOS.** The keying is measured; a real
  turn under each account is not, and it spends quota on two subscriptions. Worth doing
  before shipping option C, and it is the owner's call to spend it.
- **The web half.** A `login` field and an "Add account…" entry both need the compositor
  ruler in SHVIA-WEB. Gated by presence like `recursos.conta`, so an old shell with a new
  page keeps the ruler it has.
