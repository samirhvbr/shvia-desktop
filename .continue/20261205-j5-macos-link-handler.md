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
