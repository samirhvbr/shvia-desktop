# J5 — where a `shvia://` link would go, in the macOS Diagnostics panel (05/12/2026)

> Activity record for queue item J5 (checks that only run with the app open). This round prepares the
> `shvia://` part and does not rehearse it. **Functional validation pending.**

## The request

From the owner, 05/12/2026, in short:

- **The new line.** The native Diagnostics panel on macOS gets a line «Destino dos links shvia://». It says whether a link
  would open the ShvIA copy in use, another installation, or no application.
- **How to ask.** Ask macOS through `NSWorkspace`'s read API, without opening the URL. Compare the bundle the system picks
  with the current process's bundle, keeping in mind that two copies can share an identifier in different places.
- **What it shows.** The target's version when there is one, and four cases: «esta instalação», «outra instalação»,
  «nenhum aplicativo registrado» and «não foi possível determinar». A development build whose identity cannot be confirmed
  is reported as such.
- **The copyable report.** The same line, with labels that need no personal path.
- **What stays as it is.** The scheme registration, the global shortcut and the other platforms. The lookup only reports
  the system's pick: receiving the link and its effect on the window stay with the J5 rehearsal.
- **Out of this round.** No tests written or run, no link opened, no shortcut pressed, no change to the default
  application. Independent of SHVIA-WEB's diagnostics download.

## What was delivered (1.46.9)

- **`src-tauri/src/diagnostico/links.rs` (new).**
  - **The reader** (macOS only, `ler_no_macos`) runs inside an autorelease pool:
    - `NSBundle.mainBundle` gives this process's bundle.
    - `+[NSWorkspace sharedWorkspace]` and `-[NSWorkspace URLForApplicationToOpenURL:]` give the target for
      `shvia://`, read from Launch Services' registry. The URL is never opened.
    - `NSBundle bundleWithURL:` on the target gives its identifier and `CFBundleShortVersionString`.
    - Both paths go through `std::fs::canonicalize`, and only an `.app` counts as a bundle.
  - **The decision** (`item`) is plain Rust, compiled on every platform:
    - **Same canonical path:** «esta instalação (versão X)», verdict ok.
    - **Same identifier, another path:** «outra instalação do ShvIA (versão X, em /Applications)», attention.
    - **Another identifier:** «outra instalação: outro aplicativo (id, versão X, …)», attention.
    - **No application:** «nenhum aplicativo registrado», attention.
    - **No answer:** «não foi possível determinar (motivo)», attention.
    - **No `.app` bundle (development build):** «build de desenvolvimento: não dá para confirmar se seria esta cópia ·
      o sistema abriria …», attention.
    - **This copy runs from App Translocation:** «não foi possível determinar: esta cópia roda num local temporário do
      macOS · …», with a hint to move the app to Aplicativos.
  - **Locations by kind, never by path:** `/Applications`, `~/Applications`, a mounted volume, a user folder, a temporary
    macOS location, or another folder. The value goes into the copyable report as it is (`relatorio()` prints
    `rotulo: valor` and the hint), so the report carries no home folder.
- **`src-tauri/src/diagnostico.rs`.** `mod links` (`allow(dead_code)` outside macOS) and item 4b in `coletar`, under
  `#[cfg(target_os = "macos")]`. The Linux and Windows panels are unchanged.
- **Unchanged:** `esquema.rs`, the `deep-link` configuration (`tauri.conf.json`, scheme `shvia`), the single-instance
  hand-off, the global shortcut (`rapida.rs`), and `Cargo.toml`/`Cargo.lock` (no new crate: `objc2` 0.6 and
  `objc2-foundation` 0.3 were already direct macOS dependencies).

## Evidence read

- **`diagnostico.rs`.** `coletar` returns `Item { rotulo, veredito, valor, dica }`. The modal and the copyable report
  both print those fields, so a path in `valor` would reach the report: that is why the value names locations by kind.
- **The scheme.** `esquema.rs` (`ESQUEMA = "shvia"`) and `tauri.conf.json` (`plugins.deep-link.desktop.schemes = ["shvia"]`).
- **The macOS dependencies.** `Cargo.toml` and `Cargo.lock`: `objc2` 0.6.4 and `objc2-foundation` 0.3.2, all features on
  by default. In the local registry:
  - `AnyClass::get(&CStr)` and `AnyObject::downcast_ref` (objc2 0.6.4);
  - safe `NSBundle::mainBundle`, `bundleWithURL`, `bundleIdentifier` and `objectForInfoDictionaryKey`, and
    `NSURL::URLWithString` and `path` (objc2-foundation 0.3.2).
- **`engineStatus`** (`code_bridge/motores.rs`) has a `path` field, the same kind of value this line keeps out of the
  report.
- **ADR-038, "How to check it"** (`docs/decisoes.md`), step 4: `open 'shvia://chat?q=oi'` on macOS should give a new
  window at the chat, with the text in the composer and not sent. This is the rehearsal the line prepares for.
- **What was checked without running the app:**
  - the pure part of `links.rs`, compiled alone with `rustc --edition 2021 -D warnings` against a stand-in parent with
    the same `Item` and `Veredito`;
  - `rustfmt` on the new file.
- **What was not checked:**
  - the macOS reader. The `aarch64-apple-darwin` target cannot be checked from this Linux machine (objc2 builds C with
    Apple's clang). CI's `macOS (clippy + test)` job is the first compiler that sees it;
  - no `cargo` build or test ran, no link was opened, no shortcut was pressed, and the default application was not changed.

## What is left to validate

On a Mac, with the panel open from Ajuda → Diagnóstico…, and **Copiar** pasted for each case:

1. **One installation** (`/Applications/ShvIA.app`, opened from there).
   - Expected: «esta instalação (versão X)» with the installed version, verdict ok.
   - The copied report has the same line, with no `/Users/…`.
2. **Two copies with the same identifier.** For example, `/Applications/ShvIA.app` and an older `~/Downloads/ShvIA.app`.
   - Run the one macOS does not pick. Expected: «outra instalação do ShvIA (versão Y, em /Applications)», or the
     location of the other one, with the attention verdict.
   - Run the picked one: «esta instalação».
   - From Downloads, a quarantined copy may run translocated. Expected then: the «local temporário do macOS» line instead
     of a wrong «outra instalação».
   - Do not change the default handler to set this up: install the two copies and let macOS choose.
3. **Scheme with no associated application.** A Mac where no ShvIA bundle is registered, a clean VM or user account,
   run from a bundle that has not been registered. Expected: «nenhum aplicativo registrado», or «build de
   desenvolvimento …» if the run is not from an `.app`.
4. **Development process** (`npm run tauri dev`, the app run from `target/` with no `.app` bundle).
   - Expected: «build de desenvolvimento: não dá para confirmar se seria esta cópia · o sistema abriria …», naming what
     macOS would open (an installed ShvIA, or nothing).
5. **Then the J5 rehearsal itself,** ADR-038's "How to check it", step 4 on macOS: `open 'shvia://chat?q=oi'` and
   `open 'shvia://configuracoes/github'`.
   - It checks that the copy the panel named receives the link: a new window at the chat, with the text in the composer
     and not sent.
   - Steps 1–3 and 5 of that list (the quick window and its shortcut) belong to the same item and stay open.

Tests for `links::item` belong to the test batch, and run on any platform: the four cases, the development build,
translocation, the locations by kind, and the absence of the home folder in the value.

## A folder named AppTranslocation is not App Translocation (10/12/2026, 1.47.7)

> The sections above are the 1.46.9 delivery and its validation plan, kept as they were. This round changes only how
> the line recognises App Translocation. **Functional validation pending.**

### The request

From the owner, 10/12/2026, translated from Portuguese:

> In shvia-desktop on samirb3, fix the App Translocation classification in Ajuda → Diagnóstico → Destino dos links
> shvia://.
> - If I open `~/Projetos/AppTranslocation/ShvIA.app` and macOS points to that same copy, I want to read «esta
>   instalação».
> - If it points to another ShvIA copy in that folder, show «outra instalação» and the category «numa pasta do
>   usuário».
> - The panel and the Copiar report must still not expose the personal path.
>
> Check the two checks in `src-tauri/src/diagnostico/links.rs`: the one that classifies the target's location and the
> one that classifies the running copy. Use one common criterion that recognises macOS translocation and keeps the
> warning for a copy that really is translocated. Keep:
> - the behavior of development builds;
> - the read-only query to macOS;
> - the default application.
>
> Recheck master, the PRs, the worktrees and the next free version. If the defect persists, publish a single
> independent draft PR, without labels, following the Desktop's convention.
>
> In this record, keep the history and add in US English the request, the answer and the script, with the copied text
> in each case:
> - the same copy in an ordinary folder named AppTranslocation;
> - another copy in that folder;
> - a real translocation.
>
> Static review and `git diff --check` only. Tests, opening the Desktop or links, and functional acceptance stay for the
> batch. No merge, tag, release or deploy.

### The answer

**The defect persisted on `origin/master` `dea73e2` (1.47.6).** Both checks used `contains("/AppTranslocation/")`:
- **`onde()`**, the target's location, at line 62;
- **`item()`**, the running copy, at line 140.

With `~/Projetos/AppTranslocation/ShvIA.app`:
- **The running copy** matched, so `item()` returned «não foi possível determinar: esta cópia roda num local temporário
  do macOS · …» before comparing paths, even when macOS pointed to that same copy.
- **Another copy in that folder,** as the target, matched in `onde()` and was called «num local temporário do macOS».

**Starting point:**
- no open PR;
- no earlier PR about translocation;
- tag `1.47.7` free;
- worktree `~/x/_wt/SHVIA-DESKTOP/20261210-j5-apptranslocation-user-folder`, branch
  `fix/j5-apptranslocation-user-folder`, from `dea73e2`.

**The change (1.47.7)** is in `links.rs` only, plus the version and the CHANGELOG.
- **New `translocada(caminho)`**, the common criterion. A path is translocated only when:
  - it starts with `/private/var/folders/`, macOS's per-user temporary area, where Gatekeeper mounts a translocated app
    as `$TMPDIR/AppTranslocation/<id>/d/<App>.app`;
  - or with `/var/folders/`, the same place when `canonico()` could not resolve the `/var` symlink and kept the path
    as macOS gave it;
  - and one whole path component after that prefix is exactly `AppTranslocation`.
  A folder under the home folder never matches, whatever it is called, and neither does a component such as
  `AppTranslocationX`.
- **Both checks now use it:** `onde()` (`if translocada(caminho)`) and `item()` (`if translocada(&atual.caminho)`).
  The comments say why.
- **Unchanged:**
  - the development build branch (`atual` is `None`);
  - `ler_no_macos()`, still `URLForApplicationToOpenURL:` (read only, nothing opened) and `canonicalize`;
  - the default application, never changed;
  - every value text, and the locations by kind, so no personal path reaches the panel or the copied report;
  - `diagnostico.rs`, and the other platforms.

**What each case now gives**, read from the code:

| Running copy | What macOS would pick | Line (verdict) |
|---|---|---|
| `~/Projetos/AppTranslocation/ShvIA.app` | the same bundle | «esta instalação (versão X)» (ok) |
| `/Applications/ShvIA.app`, or another copy | `~/Projetos/AppTranslocation/ShvIA.app` (same identifier) | «outra instalação do ShvIA (versão Y, numa pasta do usuário)» (attention) |
| `~/Projetos/AppTranslocation/ShvIA.app` | another ShvIA under `~/Projetos/AppTranslocation/…` | «outra instalação do ShvIA (versão Y, numa pasta do usuário)» (attention) |
| `/private/var/folders/…/T/AppTranslocation/<id>/d/ShvIA.app` (real) | `~/Downloads/ShvIA.app` | «não foi possível determinar: esta cópia roda num local temporário do macOS · o sistema abriria uma instalação do ShvIA (versão X, numa pasta do usuário)» (attention, with the hint to move it to Aplicativos) |
| any | a translocated path | «… (versão X, num local temporário do macOS)» |
| none (development build) | any | unchanged: «build de desenvolvimento: não dá para confirmar se seria esta cópia · …» |

**Checked statically:**
- `git diff --check`;
- `rustfmt --edition 2021 --check` on `links.rs`: no deviation, as on master;
- `prova:bump`, `prova:doc`, `prova:guarda` and `prova:tauri-par` pass;
- the two call sites and the scenarios above, by reading.

**Not run:** no `cargo` build, test or clippy, no Desktop, no link opened, no Mac. CI's macOS job is the first compiler
that sees the change on macOS.

**Remaining risks:**
- **The translocation layout is not measured here.** The prefix and the `AppTranslocation` component are the layout
  macOS uses for translocated apps. If a macOS version put translocated apps elsewhere, such a copy would be compared by
  path like any other, and the line could say «outra instalação» instead of the translocation warning. Scenario 3 below
  measures it.
- **A real translocation is only recognised by its path.** The Security framework's own query is not used: it would add
  macOS-only code to a decision that is plain Rust and runs everywhere.

### Script for the test batch

**Setup:**
- a Mac with a packaged ShvIA 1.47.7 (`.app`, not `tauri dev`);
- open Ajuda → Diagnóstico… and press **Copiar** in each case;
- keep the pasted text.

**Every case also checks:**
- the panel line and the copied line are the same text. The report's format (`relatorio()` in `diagnostico.rs`) is the
  mark (`[ok]  ` or `[!]   `), a space, `rótulo: valor`, and the hint on its own line after `        -> `;
- neither contains `/Users/`, the home folder's name or `Projetos`.

Do not change the default handler to set a case up: install the copies and let macOS choose. Steps that touch Launch
Services (`lsregister`) are the tester's choice and must be written down with the result.

1. **The same copy in an ordinary folder named AppTranslocation.**
   - Put the only ShvIA at `~/Projetos/AppTranslocation/ShvIA.app`, not quarantined (`xattr -dr com.apple.quarantine`
     on the copy, or built locally), and open it from there.
   - Expected: «Destino dos links shvia://: esta instalação (versão 1.47.7)», verdict ok, and no hint.
   - Copied text, expected exactly (one line, no hint line):

     ```text
     [ok]   Destino dos links shvia://: esta instalação (versão 1.47.7)
     ```
2. **Another copy in that folder.**
   - Keep `~/Projetos/AppTranslocation/ShvIA.app`, and run another copy that macOS does not pick, for example
     `/Applications/ShvIA.app` (or `~/Projetos/AppTranslocation/outra/ShvIA.app`).
   - Expected: «outra instalação do ShvIA (versão Y, numa pasta do usuário)», attention, with the hint «Um link shvia://
     abriria outra cópia do ShvIA, não esta. …».
   - Copied text, expected (Y is the other copy's version):

     ```text
     [!]    Destino dos links shvia://: outra instalação do ShvIA (versão Y, numa pasta do usuário)
             -> Um link shvia:// abriria outra cópia do ShvIA, não esta. Com uma só cópia instalada, na pasta Aplicativos, os links chegam a ela. Esta verificação só pergunta ao macOS: não abre o link e não muda o aplicativo padrão.
     ```
   - Then run the picked copy. Expected: «esta instalação».
3. **A real translocation.**
   - Download a quarantined copy (the `.dmg` from the Release, or a copy with the quarantine attribute kept) to
     `~/Downloads`, and open it from there without moving it.
   - Gatekeeper should run it translocated. The tester confirms that the running path is under
     `/private/var/folders/…/AppTranslocation/…`, for example with `ps -o comm= -p <pid>`. That path stays in the test
     notes, not in the report.
   - Expected: «não foi possível determinar: esta cópia roda num local temporário do macOS · o sistema abriria …»,
     attention, with the hint «Mova o ShvIA para a pasta Aplicativos e abra de lá; aí a comparação volta a valer.».
   - Copied text, expected (X is the version macOS would open):

     ```text
     [!]    Destino dos links shvia://: não foi possível determinar: esta cópia roda num local temporário do macOS · o sistema abriria uma instalação do ShvIA (versão X, numa pasta do usuário)
             -> Mova o ShvIA para a pasta Aplicativos e abra de lá; aí a comparação volta a valer.
     ```
4. **Regressions:**
   - `/Applications/ShvIA.app` alone gives «esta instalação»;
   - a development process (`npm run tauri dev`) gives the «build de desenvolvimento …» line;
   - the J5 scenarios 1 to 5 above still hold.
5. **The tests for `links::item` and `translocada()`, on any platform.**
   - `/Users/u/Projetos/AppTranslocation/ShvIA.app` is not translocated.
   - `/private/var/folders/ab/xyz/T/AppTranslocation/UUID/d/ShvIA.app` and the same under `/var/folders/` are.
   - `/private/var/folders/…/AppTranslocationX/…` is not.
   - The three cases of the table above give their exact value and verdict.
   - No value contains the home folder.

## Branch and PR (1.47.7)

- **Branch:** `fix/j5-apptranslocation-user-folder`, from `origin/master` `dea73e2` (1.47.6).
- **Commits:**
  - `15bd46d`: "1.47.7 - The shvia:// link line tells a real App Translocation from a folder of the person's named
    AppTranslocation" (`links.rs`, CHANGELOG, version);
  - `dbe5a20`: the commit that adds this section;
  - the commit that adds the PR link.
- **PR:** [#312](https://github.com/samirhvbr/shvia-desktop/pull/312), draft, no labels, opened on 10/12/2026 at head
  `dbe5a20`.
- Validation stays pending until the batch runs the script above.
