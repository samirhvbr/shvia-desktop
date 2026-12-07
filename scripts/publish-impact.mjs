#!/usr/bin/env node
// What a publish does to the update each platform is offered, shown before any upload (1.46.14).
//
// ── Why this exists ──────────────────────────────────────────────────────────
// `release-manifest.mjs` merges this build's platform into the published `release.json` only
// when both are the SAME version. A new version starts the manifest over, with this build's
// platform alone: mixing two versions under one `version` would make the updater download one
// release on macOS and another on Linux as if they were the same. That rule stays.
//
// What was missing is saying so before the upload. The Mac publish of 1.46.7 replaced a 1.46.2
// manifest that had macOS and Linux. From then on the server answered 204 to every Linux
// install, including those below 1.46.2, which had been offered 1.46.2 until then. The log
// said "the new manifest merges on top of this" and listed nothing that would be lost.
//
// ── What it compares ─────────────────────────────────────────────────────────
// The manifest published before this publish (the copy `build-local.sh` keeps when it
// downloads it) against the candidate: the `release.json` that is about to go up, as
// `release-manifest.mjs` wrote it. For each platform and each updater channel it answers what
// the server would offer, with the server's own rule (shvia-web
// `app/Http/Controllers/Api/DesktopUpdateController.php`, `show()` and `artefatoPara()`):
//   - the platform's version is `platforms.<p>.version` when present, else the manifest's;
//   - macOS is served the `.app.tar.gz`; Linux the `.AppImage`, or the `.deb`/`.rpm` asked for
//     by `?bundle=`; Windows the `-setup.exe` or the `.msi`, each falling back to the other;
//   - an artifact without `signature` does not exist for the updater (the `.dmg` and the Arch
//     `.pkg.tar.zst` are downloads, never updates).
//
// ── Only a candidate THIS run generated (1.46.15) ─────────────────────────────
// `release.json` is overwritten in place, and it is also what the merge downloads into. When the
// generator fails, or finds no artifact and exits 0 without writing, `release.json` still holds
// the published copy or a leftover of an earlier build, and comparing it would report every
// platform "preserved". So the candidate is accepted only with the receipt `release-manifest.mjs`
// writes as its last step (`src-tauri/target/release-manifest.receipt.json`):
//   - the receipt's `run_id` is the one `build-local.sh` gave this run, so a receipt left by an
//     earlier run never vouches for this one;
//   - its `sha256` is the hash of the exact bytes it wrote, so a `release.json` that is not those
//     bytes (a leftover, or a later change) is refused whatever its date;
//   - its `status` tells a generation that found no artifact (`no-artifacts`) from one that wrote
//     a manifest (`ok`); no receipt at all means the generation failed or did not finish;
// and then the manifest itself must be complete: valid JSON, the version of `version.md`, a
// platforms object, every artifact with file, size and sha256, and this build's artifacts under
// the platform being built. A generator exit code other than 0 is a failure too, but never the
// only test, and the file's date is never used. Anything short of that prints that the impact
// could NOT be determined, and why, with no comparison and no reassuring line.
//
// The preview only reads. It never changes `release.json`, never blocks the publish and always
// exits 0 unless called wrongly: a partial publish with a valid manifest is allowed, and the
// losses it shows are information.
//
// ── The mandatory integrity check before an upload (1.46.17) ───────────────────
// A separate use of the same rules, decided by the owner on 07/12/2026: a publish is REFUSED when
// it cannot be proved that release.json is this run's manifest and that it describes the files
// that go up. `build-local.sh` calls it twice inside `publish_release`, before anything is sent:
//   --check-publish     first thing: `checkCandidate` with the receipt (the run, its status, its
//                       list of files, the sha256 of release.json, version.md's version, this
//                       platform), so a leftover or a failed generation is refused before any other
//                       check runs;
//   --stage-publish D   right before the `scp`: the same check, then every artifact release.json
//                       lists for THIS platform is found in the bundle (once, like the old `find`),
//                       its size and sha256 compared with release.json, its `.sha256` file compared
//                       too, and it is copied into D (under src-tauri/target) and hashed again there.
//                       release.json is written into D from the very bytes that were checked. The
//                       paths in D, printed one per line, are exactly what the `scp` sends and what
//                       is attached to the GitHub Release, so nothing can change between the check
//                       and the upload. D also gets the stage receipt (STAGE_RECEIPT, 1.46.21): the
//                       size and sha256 of every checked copy, bound to the run and the manifest,
//                       which a pending attachment later uses as the reference for the .sha256 files.
// A refusal prints the reason and what to do (regenerate the manifest, or rebuild the package),
// says nothing was sent, and exits 3. Other platforms' entries, kept by a same-version merge, are
// checked for completeness only: their files are not on this machine and do not go up from it.
// `SHVIA_PUBLISH_SEM_MESCLAR=1` changes the merge only; nothing here can be waived.
//
// USAGE (build-local.sh passes the run's id and the generator's exit code):
//   node scripts/publish-impact.mjs --published <file> --run-id <id> [--generation-exit <code>]
//   node scripts/publish-impact.mjs --nothing-published ...   # first publish: the server had no manifest
//   node scripts/publish-impact.mjs --published-unknown ...   # the published manifest could not be read
//   add --replacing when SHVIA_PUBLISH_SEM_MESCLAR=1: the published manifest is replaced, never merged
//   --candidate <file> (default release.json), --receipt <file> (default the generator's)
//   --unverified-candidate instead of --run-id compares any two files by hand, and says so
import { createHash } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Written by scripts/release-manifest.mjs (its RECEIPT): the same path in both files.
const RECEIPT = join(ROOT, "src-tauri/target/release-manifest.receipt.json");
const TARGET = join(ROOT, "src-tauri/target");
// Where publish_release looked for the files to upload (`find … -maxdepth 3`), and still does through here.
const BUNDLE = join(TARGET, "release/bundle");

export const PLATFORMS = ["macos", "linux", "windows"];

// The server's channels, in the order it tries the suffixes (`artefatoPara`).
export const CHANNELS = {
  macos: [{ name: "app.tar.gz", suffixes: [".app.tar.gz"] }],
  linux: [
    { name: "AppImage", suffixes: [".AppImage"] },
    { name: "deb", suffixes: [".deb"] },
    { name: "rpm", suffixes: [".rpm"] },
  ],
  windows: [
    { name: "setup.exe", suffixes: ["-setup.exe", ".msi"] },
    { name: "msi", suffixes: [".msi", "-setup.exe"] },
  ],
};

const SEMVER = /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/;

export function compareVersions(a, b) {
  const pa = String(a).split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b).split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0) ? 1 : -1;
  }
  return 0;
}

/** The version and file the server would offer on this channel, or null (it answers 204). */
export function offer(manifest, platform, channel) {
  const release = manifest?.platforms?.[platform];
  if (!release || typeof release !== "object" || Array.isArray(release)) return null;
  let version;
  if (Object.hasOwn(release, "version")) {
    version = release.version;
    if (typeof version !== "string" || !SEMVER.test(version)) return null;
  } else {
    version = String(manifest?.version ?? "");
  }
  if (version === "" || !Array.isArray(release.artifacts)) return null;
  for (const suffix of channel.suffixes) {
    for (const a of release.artifacts) {
      const file = String(a?.file ?? "");
      if (file === "" || !file.endsWith(suffix)) continue;
      if (String(a?.signature ?? "").trim() === "") continue;
      return { version, file };
    }
  }
  return null;
}

/** The version a platform is offered on any channel (all of a platform's channels share it), or null. */
function platformVersion(versions) {
  return versions.find(Boolean) ?? null;
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** A manifest's shape, as release-manifest.mjs writes it: a semver `version` and a `platforms` object. */
export function isManifest(m) {
  return isObject(m) && typeof m.version === "string" && SEMVER.test(m.version) && isObject(m.platforms);
}

/** Every artifact entry the server could read, with file, size and sha256. Returns what is wrong, or []. */
function incompleteEntries(m) {
  const wrong = [];
  for (const [platform, release] of Object.entries(m.platforms)) {
    if (!isObject(release) || !Array.isArray(release.artifacts)) {
      wrong.push(`${platform}: no artifacts list`);
      continue;
    }
    for (const a of release.artifacts) {
      const ok = isObject(a) && typeof a.file === "string" && a.file !== ""
        && Number.isFinite(a.size) && typeof a.sha256 === "string" && /^[0-9a-f]{64}$/.test(a.sha256);
      if (!ok) wrong.push(`${platform}: ${isObject(a) && a.file ? a.file : "an entry"} without file, size or sha256`);
    }
  }
  return wrong;
}

const fail = (kind, reason) => ({ ok: false, kind, reason });

/**
 * Whether `bytes` (release.json as it is now) is a candidate this run generated, and complete.
 * `kind` on failure: `failed` (the generator failed or did not finish), `no-artifacts` (it found
 * nothing to put in a manifest and wrote none), `invalid` (release.json is not that manifest, or
 * not a complete one). With `verify: false` (a comparison by hand) the receipt is not consulted.
 */
export function checkCandidate({ bytes, receipt, runId, generationExit, expectedVersion, thisPlatform, verify = true }) {
  if (generationExit !== null && generationExit !== undefined && String(generationExit) !== "0") {
    return fail("failed", `the manifest generator (scripts/release-manifest.mjs) exited with ${generationExit}`);
  }
  if (verify) {
    if (!isObject(receipt)) {
      return fail("failed", "the manifest generator left no receipt: it failed or did not finish");
    }
    if (!runId || receipt.run_id !== runId) {
      return fail("failed", "the generation receipt is not from this run, so this run generated nothing that can be confirmed");
    }
    if (receipt.status === "no-artifacts") {
      const of = receipt.version ? `${receipt.version} ` : "";
      return fail("no-artifacts", `the manifest generator found no ${of}artifact for ${receipt.platform ?? "this platform"} and wrote no manifest`);
    }
    if (receipt.status !== "ok") {
      return fail("failed", `the generation receipt says "${receipt.status}"`);
    }
    const files = receipt.files;
    if (!Array.isArray(files) || files.length === 0 || files.some((f) => typeof f !== "string" || f === "")
      || new Set(files).size !== files.length) {
      return fail("failed", "the generation receipt has no valid list of this build's files");
    }
    if (receipt.platform !== thisPlatform) {
      return fail("failed", `the generation receipt is for ${receipt.platform}, and this machine builds ${thisPlatform}`);
    }
  }
  if (!bytes) return fail("invalid", "release.json could not be read");
  if (verify && createHash("sha256").update(bytes).digest("hex") !== receipt.sha256) {
    return fail("invalid", "release.json is not the file this run generated (its sha256 is not the receipt's): a leftover or a later change");
  }
  let candidate;
  try {
    candidate = JSON.parse(bytes.toString("utf8"));
  } catch {
    return fail("invalid", "release.json is not valid JSON");
  }
  if (!isManifest(candidate)) return fail("invalid", "release.json has no semver version or no platforms object");
  if (!expectedVersion) return fail("invalid", "version.md could not be read, so the candidate's version cannot be checked");
  if (candidate.version !== expectedVersion) {
    return fail("invalid", `release.json is version ${candidate.version}, and version.md says ${expectedVersion}`);
  }
  if (!thisPlatform) return fail("invalid", `this OS (${process.platform}) is not one the manifest knows`);
  const mine = candidate.platforms[thisPlatform]?.artifacts;
  if (!Array.isArray(mine) || mine.length === 0) {
    return fail("invalid", `release.json has no artifact for ${thisPlatform}, the platform being built`);
  }
  const wrong = incompleteEntries(candidate);
  if (wrong.length > 0) return fail("invalid", `release.json is incomplete: ${wrong.join("; ")}`);
  if (verify) {
    const missing = (Array.isArray(receipt.files) ? receipt.files : []).filter((f) => !mine.some((a) => a.file === f));
    if (missing.length > 0) return fail("invalid", `this build's artifacts are not in it: ${missing.join(", ")}`);
  }
  return { ok: true, candidate };
}

/** The published side's state after a look at its shape: a copy that is not a manifest compares nothing. */
export function checkPublished(state, published) {
  if (state !== "read") return { state, reason: null };
  if (isManifest(published)) return { state, reason: null };
  return { state: "unknown", reason: "the copy of the published manifest has no semver version or no platforms object" };
}

const platformsOf = (m) => Object.keys(isObject(m?.platforms) ? m.platforms : {}).join(", ") || "no platform";

function publishedLine(state, published) {
  if (state === "none") return "nothing was published before (first publish)";
  if (state !== "read") return "not read";
  return `${published.version} [${platformsOf(published)}]`;
}

/** The lines printed when no candidate of this run can be confirmed: why, and nothing reassuring. */
export function renderUndetermined(check, context) {
  const { published, state } = context;
  const out = [];
  out.push(`    ⚠️ The impact of this upload could NOT be determined: ${check.reason}.`);
  if (check.kind === "no-artifacts") {
    out.push("       This run wrote no manifest. release.json still holds what was there before: the published");
    out.push("       copy downloaded for the merge, or a leftover of an earlier build.");
  } else if (check.kind === "failed") {
    out.push("       No manifest of this run can be confirmed. release.json may still hold what was there before:");
    out.push("       the published copy downloaded for the merge, or a leftover of an earlier build.");
  } else {
    out.push("       release.json is not a complete manifest generated by this run, so it is not compared.");
  }
  out.push(`       Published before this publish: ${publishedLine(state, published)}.`);
  out.push("       No comparison is shown. The integrity check before the upload refuses such a candidate, so");
  out.push("       nothing goes up from this run (1.46.17).");
  return out;
}

function statusOf(before, after) {
  if (!before && !after) return "absent";
  if (!before) return "added";
  if (!after) return "removed";
  if (before === after) return "preserved";
  return compareVersions(after, before) < 0 ? "older" : "updated";
}

/**
 * The impact of replacing `published` with `candidate`, platform by platform.
 * `published` is null when nothing was published before (first publish).
 */
export function impact(published, candidate) {
  return PLATFORMS.map((platform) => {
    const channels = CHANNELS[platform].map((channel) => {
      const before = published ? offer(published, platform, channel) : null;
      const after = offer(candidate, platform, channel);
      return { name: channel.name, before: before?.version ?? null, after: after?.version ?? null };
    });
    const before = platformVersion(channels.map((c) => c.before));
    const after = platformVersion(channels.map((c) => c.after));
    const losses = [];
    if (before && !after) {
      losses.push({ kind: "removed", before });
    } else if (before && after) {
      if (compareVersions(after, before) < 0) losses.push({ kind: "older", before, after });
      for (const c of channels) {
        if (c.before && !c.after) losses.push({ kind: "channel", channel: c.name, before: c.before });
      }
    }
    return { platform, before, after, status: statusOf(before, after), channels, losses };
  });
}

const LABEL = {
  added: "added",
  updated: "updated",
  older: "OLDER (downgrade)",
  preserved: "preserved",
  removed: "REMOVED",
  absent: "already absent (not a loss)",
};

/** The lines the publish prints. `context` says what the published side is and which platform this build is. */
export function render(rows, context) {
  const { published, candidate, state, thisPlatform, replacing = false } = context;
  const out = [];
  const pubVersion = published?.version ?? null;
  const candVersion = candidate?.version ?? "?";
  const pub = `published before this publish: ${pubVersion ?? "?"} [${platformsOf(published)}]`;
  const cand = `candidate generated by this run: ${candVersion} [${platformsOf(candidate)}]`;

  if (state === "unknown") {
    out.push(`    ⚠️ The published manifest was NOT read${context.publishedReason ? ` (${context.publishedReason})` : ""}, so this`);
    out.push("       preview cannot say what the other platforms lose. The upload REPLACES the server's release.json");
    out.push(`       with the ${cand}.`);
  } else if (state === "none") {
    out.push(`    No manifest was published before: this is the first publish. The ${cand}.`);
  } else if (replacing) {
    out.push(`    The ${pub}; the ${cand}.`);
    out.push("    SHVIA_PUBLISH_SEM_MESCLAR=1: the published manifest is REPLACED by the candidate, not merged.");
  } else if (pubVersion === candVersion) {
    out.push(`    The ${pub}; the ${cand}.`);
    out.push("    Same version: this build's platform was merged into the published manifest, and the others are kept.");
  } else {
    out.push(`    The ${pub}; the ${cand}.`);
    out.push(`    A new version STARTS THE MANIFEST OVER: nothing of ${pubVersion ?? "the published version"} is kept, and only the`);
    out.push(`    platforms below with ${candVersion} stay on offer.`);
  }
  if (context.unverified) out.push("    (Compared by hand: the candidate was not checked against a generation receipt.)");
  out.push("");

  const fmt = (v) => v ?? "none";
  for (const r of rows) {
    const before = state === "unknown" ? "?" : fmt(r.before);
    const status = state === "unknown" ? (r.after ? "offered after the upload" : "not offered after the upload") : LABEL[r.status];
    const mine = r.platform === thisPlatform ? "   (this build)" : "";
    out.push(`    ${r.platform.padEnd(8)} ${before.padStart(7)} → ${fmt(r.after).padEnd(7)}  ${status}${mine}`);
    // The formats on one more line, separated by " · ", when a platform has more than one and any of
    // them is or was offered.
    if (r.channels.length > 1 && r.channels.some((c) => c.before || c.after)) {
      const parts = r.channels.map((c) => `${c.name} ${state === "unknown" ? "?" : fmt(c.before)} → ${fmt(c.after)}`);
      out.push(`    ${"".padEnd(8)} ${parts.join(" · ")}`);
    }
  }

  if (state === "unknown") {
    out.push("");
    out.push("    No loss can be listed without the published manifest. This preview does not stop the publish;");
    out.push("    the integrity check of the candidate still runs before the upload.");
    return out;
  }

  const losses = rows.flatMap((r) => r.losses.map((l) => ({ ...l, platform: r.platform })));
  out.push("");
  if (losses.length === 0) {
    out.push("    ✓ No platform loses an update it is offered today.");
  } else {
    out.push(`    🔴 ${losses.length === 1 ? "1 update" : `${losses.length} updates`} offered today will NOT be offered after this upload:`);
    for (const l of losses) {
      if (l.kind === "removed") {
        out.push(`       - ${l.platform}: offered ${l.before} today, nothing after (the server answers 204). Every ${l.platform}`);
        out.push(`         install below ${l.before} stops being offered an update until ${l.platform} publishes ${candVersion}.`);
      } else if (l.kind === "older") {
        out.push(`       - ${l.platform}: offered ${l.before} today, ${l.after} after, an OLDER version. Installs from`);
        out.push(`         ${l.after} up to below ${l.before} stop being offered an update.`);
      } else {
        out.push(`       - ${l.platform} (${l.channel}): offered ${l.before} today, nothing after, for installs of that format.`);
      }
    }
  }
  out.push("    This preview does not stop the publish: a partial publish with a valid manifest is allowed,");
  out.push("    and these losses are information. The upload still has to pass the integrity check.");
  return out;
}

// ── The mandatory integrity check (1.46.17) ──────────────────────────────────

/** sha256 of a file, read in 1 MiB pieces so a 300 MB package does not sit in memory. */
export function hashFile(path) {
  const h = createHash("sha256");
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    let n;
    while ((n = readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally {
    closeSync(fd);
  }
  return h.digest("hex");
}

/** Every regular file called `name` up to three levels below `dir`: `find dir -maxdepth 3 -type f -name name`. */
export function findInBundle(dir, name, depth = 3, found = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isFile() && e.name === name) found.push(p);
    else if (e.isDirectory() && depth > 1) findInBundle(p, name, depth - 1, found);
  }
  return found;
}

const rel = (p) => relative(ROOT, p) || p;

/** Whether a `.sha256` file states `sha256  file`, the format release-manifest.mjs writes. */
function sidecarAgrees(path, file, sha256) {
  const [h, n] = readFileSync(path, "utf8").trim().split(/\s+/);
  return h === sha256 && n === file;
}

/**
 * Every artifact release.json lists for `platform`, found once in the bundle, with the size and
 * sha256 release.json declares, and its `.sha256` file (when there is one) stating the same. Other
 * platforms are not looked for: their files are not on this machine and do not go up from it.
 */
export function verifyLocalArtifacts(candidate, platform, bundleDir = BUNDLE) {
  const entries = [];
  for (const a of candidate.platforms[platform].artifacts) {
    const found = findInBundle(bundleDir, a.file);
    if (found.length === 0) return fail("local", `${a.file} is declared in release.json and is not in ${rel(bundleDir)}`);
    if (found.length > 1) {
      return fail("local", `${a.file} is in the bundle more than once (${found.map(rel).join(", ")}), so which one would go up is not certain`);
    }
    const path = found[0];
    const size = statSync(path).size;
    if (size !== a.size) return fail("local", `${rel(path)} has ${size} bytes, and release.json declares ${a.size}`);
    if (hashFile(path) !== a.sha256) return fail("local", `${rel(path)} is not the file release.json declares (its sha256 differs)`);
    let sidecar = null;
    if (existsSync(`${path}.sha256`)) {
      if (!sidecarAgrees(`${path}.sha256`, a.file, a.sha256)) return fail("local", `${rel(path)}.sha256 does not state the sha256 in release.json`);
      sidecar = `${path}.sha256`;
    }
    entries.push({ file: a.file, path, size, sha256: a.sha256, sidecar });
  }
  return { ok: true, entries };
}

/**
 * The stage receipt (1.46.21): the size and sha256 of every checked copy in the stage directory, the
 * bytes the `scp` sends, bound to this run and to the manifest it sends. Written there before the
 * upload, under a name the upload list never includes. attach-pending.mjs --record reads it as the
 * reference for the `.sha256` files: their bytes are whatever format the check accepted (LF, CRLF,
 * other spacing), and only a record of the bytes themselves can confirm them later. The sha256
 * WRITTEN INSIDE a `.sha256` (the installer's) is checked by sidecarAgrees and proves nothing about
 * the text file's own bytes.
 */
export const STAGE_RECEIPT = ".stage-receipt.json";

/**
 * Copies the verified files into `stageDir` and checks the copies again; writes release.json there from
 * the bytes that were checked, then the stage receipt. The returned paths are what the upload sends,
 * in this order: each artifact, its `.sha256`, and release.json last.
 */
export function stageForPublish({ entries, candidateBytes, sha256, stageDir, runId = null, version = null, platform = null }) {
  const dir = resolve(stageDir);
  if (!dir.startsWith(TARGET + sep)) return fail("local", `the upload directory must be under src-tauri/target, not ${stageDir}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const paths = [];
  const files = [];
  for (const e of entries) {
    const copy = join(dir, e.file);
    copyFileSync(e.path, copy);
    if (statSync(copy).size !== e.size || hashFile(copy) !== e.sha256) {
      return fail("local", `${rel(e.path)} changed while it was copied for the upload`);
    }
    paths.push(copy);
    files.push({ name: e.file, kind: "artifact", size: e.size, sha256: e.sha256 });
    if (e.sidecar) {
      const side = `${copy}.sha256`;
      copyFileSync(e.sidecar, side);
      // The private copy is measured, then its content checked: the bytes recorded are the bytes checked,
      // and the bytes the scp sends. Its format is kept as the check accepted it.
      const sideSize = statSync(side).size;
      const sideSha = hashFile(side);
      if (!sidecarAgrees(side, e.file, e.sha256)) return fail("local", `${rel(e.sidecar)} changed while it was copied for the upload`);
      paths.push(side);
      files.push({ name: `${e.file}.sha256`, kind: "sha256 file", size: sideSize, sha256: sideSha });
    }
  }
  const manifest = join(dir, "release.json");
  writeFileSync(manifest, candidateBytes);
  if (hashFile(manifest) !== sha256) return fail("invalid", "the release.json copied for the upload is not the generated one");
  paths.push(manifest);
  files.push({ name: "release.json", kind: "manifest", size: candidateBytes.length, sha256 });
  try {
    writeFileSync(join(dir, STAGE_RECEIPT), `${JSON.stringify({
      schema: 1, run_id: runId, manifest_sha256: sha256, version, platform, staged_at: new Date().toISOString(), files,
    }, null, 2)}\n`);
  } catch (e) {
    // The upload is not affected; a pending attachment of this run will say its .sha256 files cannot be confirmed.
    console.error(`    ⚠️ the stage receipt could not be written (${e.message}): if the GitHub Release attachment stays pending, its .sha256 files cannot be confirmed later.`);
  }
  return { ok: true, paths };
}

const WHAT_TO_DO = {
  failed: "Run ./build-local.sh --publish again. If the generator fails again, fix the error it printed at step [D9].",
  "no-artifacts": "Rebuild the package: ./build-local.sh --publish --force. The bundle has no artifact of this version for this platform.",
  invalid: "Run ./build-local.sh --publish again, so this run regenerates release.json (a reused build regenerates it without recompiling). Never copy, download or edit release.json by hand.",
  local: "Rebuild the package: ./build-local.sh --publish --force, so the bundle and release.json come from the same build.",
};

function refuse(check) {
  console.error("");
  console.error(`  ✗ PUBLISH REFUSED: ${check.reason}.`);
  console.error(`    ${WHAT_TO_DO[check.kind] ?? WHAT_TO_DO.failed}`);
  console.error("    Nothing was sent: no file went to the server, and nothing was attached to the GitHub Release.");
  return 3;
}

/** `--check-publish` and `--stage-publish <dir>`. Exit 0 = proved; 3 = refused; nothing is ever waived. */
function publishGuard(argv, opt) {
  const runId = opt("--run-id");
  const staging = argv.includes("--stage-publish");
  if (!runId || argv.includes("--unverified-candidate") || (staging && !opt("--stage-publish"))) {
    console.error("usage: publish-impact.mjs (--check-publish | --stage-publish <dir>) --run-id <id> --generation-exit <code> [--candidate <file>] [--receipt <file>]");
    return 2;
  }
  try {
    const candidatePath = opt("--candidate") ? resolve(process.cwd(), opt("--candidate")) : join(ROOT, "release.json");
    const receiptPath = opt("--receipt") ? resolve(process.cwd(), opt("--receipt")) : RECEIPT;
    const thisPlatform = { darwin: "macos", win32: "windows", linux: "linux" }[process.platform] ?? null;
    const expectedVersion = (readOrNull(join(ROOT, "version.md"), false)?.toString("utf8") ?? "").trim() || null;
    const bytes = readOrNull(candidatePath, false);
    const receipt = readOrNull(receiptPath, true);
    const check = checkCandidate({
      bytes, receipt, runId, generationExit: opt("--generation-exit") ?? "unknown", expectedVersion, thisPlatform, verify: true,
    });
    if (!check.ok) return refuse(check);
    const mine = check.candidate.platforms[thisPlatform].artifacts.length;
    const stageDir = staging ? opt("--stage-publish") : null;
    if (!stageDir) {
      console.error(`    ✔ release.json is this run's manifest: ${check.candidate.version}, ${mine} ${thisPlatform} artifact(s), sha256 ${receipt.sha256.slice(0, 16)}…`);
      return 0;
    }
    const local = verifyLocalArtifacts(check.candidate, thisPlatform);
    if (!local.ok) return refuse(local);
    const staged = stageForPublish({
      entries: local.entries, candidateBytes: bytes, sha256: receipt.sha256, stageDir,
      runId, version: check.candidate.version, platform: thisPlatform,
    });
    if (!staged.ok) {
      // Partial copies are never left where a later step could pick them up.
      if (resolve(stageDir).startsWith(TARGET + sep)) rmSync(resolve(stageDir), { recursive: true, force: true });
      return refuse(staged);
    }
    console.error(`    ✔ ${local.entries.length} ${thisPlatform} artifact(s) match release.json in size and sha256; the checked copies go up from ${rel(resolve(stageDir))}`);
    for (const p of staged.paths) console.log(p);
    return 0;
  } catch (e) {
    return refuse({ kind: "local", reason: `the integrity check could not finish (${e.message})` });
  }
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function readOrNull(path, parse) {
  try {
    const bytes = readFileSync(path);
    return parse ? JSON.parse(bytes.toString("utf8")) : bytes;
  } catch {
    return null;
  }
}

function main(argv) {
  const opt = (n) => {
    const i = argv.indexOf(n);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : null;
  };
  if (argv.includes("--check-publish") || argv.includes("--stage-publish")) return publishGuard(argv, opt);
  const publishedPath = opt("--published");
  const state = argv.includes("--nothing-published") ? "none" : argv.includes("--published-unknown") ? "unknown" : publishedPath ? "read" : null;
  const runId = opt("--run-id");
  const unverified = argv.includes("--unverified-candidate");
  if (!state || (!runId && !unverified)) {
    console.error("usage: publish-impact.mjs (--published <file> | --nothing-published | --published-unknown)");
    console.error("       (--run-id <id> [--generation-exit <code>] [--receipt <file>] | --unverified-candidate)");
    console.error("       [--candidate <file>] [--replacing]");
    return 2;
  }

  // Both paths are read from the current directory (build-local.sh runs from the repository root);
  // the candidate defaults to the repository's release.json.
  const candidatePath = opt("--candidate") ? resolve(process.cwd(), opt("--candidate")) : join(ROOT, "release.json");
  const receiptPath = opt("--receipt") ? resolve(process.cwd(), opt("--receipt")) : RECEIPT;
  const thisPlatform = { darwin: "macos", win32: "windows", linux: "linux" }[process.platform] ?? null;
  const expectedVersion = (readOrNull(join(ROOT, "version.md"), false)?.toString("utf8") ?? "").trim() || null;

  let published = null;
  let pubState = state;
  let publishedReason = null;
  if (state === "read") {
    try {
      published = readJson(resolve(process.cwd(), publishedPath));
    } catch (e) {
      pubState = "unknown";
      publishedReason = `its copy could not be read: ${e.message}`;
    }
    if (pubState === "read") ({ state: pubState, reason: publishedReason } = checkPublished(pubState, published));
    if (pubState !== "read") published = null;
  }

  const check = checkCandidate({
    bytes: readOrNull(candidatePath, false),
    receipt: unverified ? null : readOrNull(receiptPath, true),
    runId,
    generationExit: opt("--generation-exit"),
    expectedVersion,
    thisPlatform,
    verify: !unverified,
  });
  const context = { published, state: pubState, publishedReason, thisPlatform, replacing: argv.includes("--replacing"), unverified };
  if (!check.ok) {
    for (const line of renderUndetermined(check, context)) console.log(line);
    return 0;
  }
  const rows = impact(published, check.candidate);
  for (const line of render(rows, { ...context, candidate: check.candidate })) console.log(line);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
