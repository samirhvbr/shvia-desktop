#!/usr/bin/env node
// Finishes a GitHub Release attachment that a publish left pending, without overwriting anything
// (1.46.19).
//
// ── Why ─────────────────────────────────────────────────────────────────────
// `build-local.sh --publish` sends this platform's files to the server, then attaches them to the
// GitHub Release of the version. When that attachment does not happen (no gh, no Release yet, a
// failed upload), `guarda_anexo_pendente` keeps the files in
// src-tauri/target/release-attach-pending/<version>-<run id>/ and records them here (--record).
// 1.46.18 printed `gh release upload … --clobber` for them. Run days later, that command
// would overwrite what another platform attached in between: a Linux publish of the same version
// attaches a release.json that lists macOS AND Linux, and a late macOS `--clobber` would replace it
// with the macOS-only one.
//
// ── What it does ─────────────────────────────────────────────────────────────
// Reads the folder's pending.json. Since 1.46.20 (schema 2) it lists EVERY file the publish sent,
// kept or not, each with its status (kept, kept-unreferenced, incomplete, missing) and, when a
// trusted reference exists, the size and sha256 of what was sent: the checked release.json, proved
// by the generation receipt, for itself and the artifacts; this run's stage receipt for the bytes
// of each `.sha256` file as it was sent. A 1.46.19 record (schema 1) lists only the files that were kept and
// is still read, with that limit said: names it omitted cannot be rebuilt from it. It checks the
// repository and the tag on GitHub, then file by file:
//   - no trusted reference: never uploaded or confirmed (a same-named asset proves nothing), left
//     pending as UNVERIFIABLE with what to check by hand;
//   - not kept, or the kept copy no longer the recorded one: never sent. If the Release already has
//     it with the recorded size and sha256 it is confirmed; otherwise it stays pending as NOT KEPT,
//     with the size and sha256 to put back;
//   - the kept copy must still be the recorded one (size and sha256), or it is not sent;
//   - no asset of that name on the Release: upload it WITHOUT --clobber;
//   - an asset of that name with the same content (size, then the asset's sha256 digest when GitHub
//     gives one, else a download of it and its sha256): already there, skipped;
//   - an asset of that name with other content, or one whose content cannot be compared: the remote
//     is kept as it is and the file stays pending, named in the report. release.json too;
//   - an upload that fails (another process may have attached the same name in between): the
//     Release is read again and the file compared again, never replaced.
// It only reads the Release and adds missing assets. It never builds, never sends anything to the
// server, never creates a tag or a Release, never deletes an asset, and never deletes this folder.
// Exit 0 only when a final, read-only listing confirms EVERY file of pending.json on the Release: an
// asset of that name, upload finished, with the recorded size and sha256 (GitHub's digest, else a
// download hashed on disk). 3 while anything is pending or unconfirmed, including a failed final
// listing (the folder stays, and the same command can be run again); 2 when it cannot start.
//
// The folder holds a copy of this script, so the command printed by the publish keeps working after
// the checkout moves:   node <folder>/attach-pending.mjs   [--repo owner/name]
// It needs only node and gh (GH_BIN overrides the gh binary). Self-contained on purpose: the copy
// imports nothing from the repository.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const RECORD = "pending.json";
const GH = process.env.GH_BIN || "gh";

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

const sha256Of = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isSha = (v) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

/**
 * The trusted references for what went to the server (1.46.20). The checked release.json is trusted
 * only when its sha256 is the one in this run's generation receipt: those are the bytes the publish
 * verified and sent. From it come each artifact of this platform (size and sha256 as declared).
 *
 * The `.sha256` files come from the STAGE RECEIPT that publish-impact.mjs --stage-publish wrote
 * before the scp: the size and sha256 of each checked copy, the bytes that were sent, trusted only
 * when it names this run and this manifest. Their bytes are not rebuilt: the check accepts the line
 * with LF, CRLF or other spacing and sends it as it is, so a rebuilt `<sha256>  <name>` + LF would
 * call a valid CRLF copy incomplete (as the first version of 1.46.20 did). Without that receipt, a
 * `.sha256` file has no reference, and no reference is ever derived from a copy found later.
 * Nothing else has a reference (the pacman database files are sent as found); every gap goes to
 * `limits`.
 */
function references({ manifestPath, receiptPath, stageReceiptPath, runId, platform }) {
  const refs = new Map();
  const limits = [];
  let bytes = null;
  let receipt = null;
  try {
    bytes = readFileSync(manifestPath);
  } catch (e) {
    limits.push(`the checked release.json could not be read (${e.message})`);
  }
  try {
    receipt = JSON.parse(readFileSync(receiptPath, "utf8"));
  } catch (e) {
    limits.push(`the generation receipt could not be read (${e.message})`);
  }
  if (bytes && receipt) {
    if (!isSha(receipt.sha256) || sha256Of(bytes) !== receipt.sha256) {
      limits.push("the checked release.json is not the one the generation receipt names");
    } else if (runId && receipt.run_id !== runId) {
      limits.push("the generation receipt is not from this run");
    } else {
      refs.set("release.json", { kind: "generation receipt", size: bytes.length, sha256: receipt.sha256 });
      try {
        const m = JSON.parse(bytes.toString("utf8"));
        for (const a of m?.platforms?.[platform]?.artifacts ?? []) {
          if (typeof a?.file !== "string" || !Number.isFinite(a.size) || !isSha(a.sha256)) continue;
          refs.set(a.file, { kind: "release.json", size: a.size, sha256: a.sha256 });
        }
      } catch (e) {
        limits.push(`the checked release.json could not be parsed (${e.message})`);
      }
      // The .sha256 files: their own bytes, as staged and sent, from this run's stage receipt.
      let stage = null;
      try {
        stage = JSON.parse(readFileSync(stageReceiptPath, "utf8"));
      } catch (e) {
        limits.push(`the stage receipt could not be read (${e.message}), so the .sha256 files have no reference`);
      }
      if (stage) {
        if (!runId || stage.run_id !== runId) {
          limits.push(`the stage receipt is from another run (${stage.run_id ?? "none"}), so the .sha256 files have no reference`);
        } else if (stage.manifest_sha256 !== receipt.sha256) {
          limits.push("the stage receipt names another release.json, so the .sha256 files have no reference");
        } else {
          for (const f of Array.isArray(stage.files) ? stage.files : []) {
            if (typeof f?.name !== "string" || !f.name.endsWith(".sha256") || !Number.isFinite(f.size) || !isSha(f.sha256)) continue;
            refs.set(f.name, { kind: "stage receipt (the checked copy that was sent)", size: f.size, sha256: f.sha256 });
          }
        }
      }
    }
  }
  return { refs, limits };
}

// ── --record: called by build-local.sh (guarda_anexo_pendente) when an attachment stays pending ──
// It keeps the files AND records every file the publish sent, kept or not (1.46.20). Until then the
// shell kept the files and passed only the ones it managed to keep: a file whose copy failed was
// named once in that day's output and then vanished from pending.json, so a recovery days later
// could confirm the others and exit 0. Now, for each path the publish sent (PUBLICADOS):
//   - a checked copy in the stage directory is moved into the folder; anything else is copied;
//   - with a trusted reference, the kept copy must match it in size and sha256: `kept`. Otherwise it
//     is removed and recorded `incomplete` (a partial copy is never taken as valid);
//   - without a reference, the copy is `kept-unreferenced`: its own size and sha256 are recorded to
//     notice a later change, and the limitation is written next to it;
//   - a copy that fails is `missing`, with the reason, and any partial file is removed.
// Exit 0 with pending.json written (even when nothing could be kept); 4 when the folder could not be
// created (nothing kept, no record); 5 when the record could not be written; 2 on wrong use.
function record(folder, argv) {
  const opt = (n) => {
    const i = argv.indexOf(n);
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
  };
  const dash = argv.indexOf("--");
  const sources = dash >= 0 ? argv.slice(dash + 1) : [];
  const version = opt("--version");
  if (!version || sources.length === 0) {
    console.error("usage: attach-pending.mjs --record <folder> --version V [--repo owner/name] [--reason R] [--run-id ID]");
    console.error("       [--stage <dir>] [--manifest <checked release.json>] [--receipt <generation receipt>]");
    console.error("       [--stage-receipt <the stage receipt of this run>] -- <paths sent…>");
    return 2;
  }
  const platform = { darwin: "macos", win32: "windows", linux: "linux" }[process.platform] ?? process.platform;
  const stage = opt("--stage") ? resolve(opt("--stage")) : null;
  const runId = opt("--run-id") || null;
  const { refs, limits } = references({
    manifestPath: opt("--manifest") ? resolve(opt("--manifest")) : "",
    receiptPath: opt("--receipt") ? resolve(opt("--receipt")) : "",
    stageReceiptPath: opt("--stage-receipt") ? resolve(opt("--stage-receipt")) : "",
    runId,
    platform,
  });
  try {
    mkdirSync(dirname(folder), { recursive: true });
    mkdirSync(folder);
  } catch (e) {
    console.error(`    ✗ the folder ${folder} could not be created (${e.message}): no file was kept.`);
    return 4;
  }

  const expected = [];
  for (const src of sources) {
    const source = resolve(src);
    const name = basename(source);
    const dest = join(folder, name);
    const ref = refs.get(name) ?? null;
    const item = { name, reference: ref ? ref.kind : null, size: ref ? ref.size : null, sha256: ref ? ref.sha256 : null, source };
    let kept = false;
    try {
      if (stage && source.startsWith(stage + sep)) {
        try {
          renameSync(source, dest);
        } catch {
          copyFileSync(source, dest);
        }
      } else {
        copyFileSync(source, dest);
      }
      kept = true;
    } catch (e) {
      item.status = "missing";
      item.note = `it could not be kept (${e.message})`;
      try {
        rmSync(dest, { force: true });
      } catch {}
    }
    if (kept) {
      try {
        const size = statSync(dest).size;
        const sha = hashFile(dest);
        if (ref && size === ref.size && sha === ref.sha256) {
          item.status = "kept";
        } else if (ref) {
          item.status = "incomplete";
          item.note = `the kept copy (${size} bytes, sha256 ${sha}) is not the one that was sent; it was removed`;
          rmSync(dest, { force: true });
        } else {
          item.status = "kept-unreferenced";
          item.kept_size = size;
          item.kept_sha256 = sha;
          item.note = "no trusted reference of what went to the server: this size and sha256 are those of the copy kept from its source, not proof that it is what was sent";
        }
      } catch (e) {
        item.status = "incomplete";
        item.note = `the kept copy could not be checked (${e.message})`;
        try {
          rmSync(dest, { force: true });
        } catch {}
      }
    }
    if (!ref && !item.note) item.note = "no trusted reference of what went to the server";
    expected.push(item);
    const label = { kept: "kept and checked", "kept-unreferenced": "kept, NO reference", incomplete: "NOT kept (incomplete)", missing: "NOT kept" }[item.status];
    console.error(`      ${label.padEnd(22)} ${name}${item.status === "kept" ? "" : ` — ${item.note}`}`);
  }

  const data = {
    schema: 2,
    version,
    repo: opt("--repo") || null,
    platform,
    reason: opt("--reason") || null,
    run_id: runId,
    kept_at: new Date().toISOString(),
    reference_limits: limits,
    expected,
  };
  try {
    writeFileSync(join(folder, RECORD), `${JSON.stringify(data, null, 2)}\n`);
    copyFileSync(SELF, join(folder, "attach-pending.mjs"));
  } catch (e) {
    console.error(`    ✗ the recovery record could not be written in ${folder} (${e.message}).`);
    return 5;
  }
  return 0;
}

// ── gh, always with an argument list (no shell), so paths with spaces pass as they are ──
function gh(args) {
  const r = spawnSync(GH, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return { ok: false, out: "", err: r.error.message };
  return { ok: r.status === 0, out: r.stdout, err: String(r.stderr ?? "").trim() };
}

function ghJson(path) {
  const r = gh(["api", path]);
  if (!r.ok) return { ok: false, err: r.err || "gh api failed" };
  try {
    return { ok: true, data: JSON.parse(r.out) };
  } catch {
    return { ok: false, err: "gh api did not answer JSON" };
  }
}

/** Every asset of the Release, read page by page (gh 2.46 has no --slurp). */
function listAssets(repo, releaseId) {
  const all = [];
  for (let page = 1; page <= 50; page++) {
    const r = ghJson(`repos/${repo}/releases/${releaseId}/assets?per_page=100&page=${page}`);
    if (!r.ok) return { ok: false, err: r.err };
    if (!Array.isArray(r.data)) return { ok: false, err: "the asset list is not a list" };
    all.push(...r.data);
    if (r.data.length < 100) return { ok: true, assets: all };
  }
  return { ok: false, err: "more than 5000 assets" };
}

/**
 * Whether the remote asset has this content: `same`, `different`, or `unknown` (with why).
 * Size first; then GitHub's own `digest` (sha256:…) when the asset has one; else the asset is
 * downloaded to a temporary file (`gh release download`, streamed to disk, not held in memory) and
 * hashed here. Anything that cannot be finished is `unknown`, never `same`. `bytes` comes back only
 * for release.json, for the note on what the Release's manifest lists.
 */
function compareAsset(repo, tag, asset, file) {
  // An upload is finished only when GitHub says so: a missing state is not taken as "uploaded".
  if (asset.state !== "uploaded") {
    return { verdict: "unknown", why: asset.state ? `the asset is in state "${asset.state}" (upload not finished)` : "GitHub does not report the asset's upload state" };
  }
  if (Number(asset.size) !== file.size) {
    return { verdict: "different", why: `${asset.size} bytes on the Release, ${file.size} here`, bytes: smallManifest(repo, tag, file) };
  }
  if (typeof asset.digest === "string" && asset.digest.startsWith("sha256:")) {
    return asset.digest.slice(7).toLowerCase() === file.sha256
      ? { verdict: "same" }
      : { verdict: "different", why: "its sha256 on the Release differs", bytes: smallManifest(repo, tag, file) };
  }
  const got = download(repo, tag, file.name);
  if (!got.ok) return { verdict: "unknown", why: `could not download it to compare (${got.err})` };
  try {
    if (statSync(got.path).size !== file.size) return { verdict: "unknown", why: "the download did not have the asset's size" };
    if (hashFile(got.path) === file.sha256) return { verdict: "same" };
    return { verdict: "different", why: "its sha256 on the Release differs", bytes: file.name === "release.json" ? readFileSync(got.path) : null };
  } finally {
    rmSync(got.dir, { recursive: true, force: true });
  }
}

/** One asset by exact name into a new temporary folder. The name is escaped for gh's glob. */
function download(repo, tag, name) {
  const dir = mkdtempSync(join(tmpdir(), "attach-pending-"));
  const pattern = name.replace(/[\\*?[\]]/g, "\\$&");
  const r = gh(["release", "download", tag, "--repo", repo, "--pattern", pattern, "--dir", dir]);
  const path = join(dir, name);
  if (!r.ok || !existsSync(path)) {
    rmSync(dir, { recursive: true, force: true });
    return { ok: false, err: r.err || "gh release download did not produce the file" };
  }
  return { ok: true, dir, path };
}

/** The Release's release.json, for the note only (it is small); null for any other file or on failure. */
function smallManifest(repo, tag, file) {
  if (file.name !== "release.json") return null;
  const got = download(repo, tag, file.name);
  if (!got.ok) return null;
  try {
    return readFileSync(got.path);
  } finally {
    rmSync(got.dir, { recursive: true, force: true });
  }
}

/** For release.json kept remote: does the Release's manifest already describe this folder's platform the same way? */
function manifestNote(remoteBytes, localPath, platform) {
  try {
    const remote = JSON.parse(Buffer.from(remoteBytes).toString("utf8"));
    const local = JSON.parse(readFileSync(localPath, "utf8"));
    const mine = local?.platforms?.[platform]?.artifacts ?? [];
    const theirs = remote?.platforms?.[platform]?.artifacts ?? [];
    const plats = Object.keys(remote?.platforms ?? {}).join(", ") || "no platform";
    const covered = remote?.version === local?.version && mine.length > 0
      && mine.every((a) => theirs.some((b) => b.file === a.file && b.size === a.size && b.sha256 === a.sha256));
    return covered
      ? `the Release's release.json is ${remote.version} [${plats}] and already lists this folder's ${mine.length} ${platform} file(s) with the same sha256: a later manifest that includes this platform`
      : `the Release's release.json is ${remote?.version ?? "?"} [${plats}] and does NOT list this folder's ${platform} files as they are here`;
  } catch {
    return null;
  }
}

function recover(folder, argv) {
  const recPath = join(folder, RECORD);
  let rec;
  try {
    rec = JSON.parse(readFileSync(recPath, "utf8"));
  } catch (e) {
    console.error(`✗ ${recPath} cannot be read (${e.message}). Nothing was attached.`);
    return 2;
  }
  const i = argv.indexOf("--repo");
  const repo = (i >= 0 && argv[i + 1]) || rec.repo;
  const tag = rec.version;
  // Schema 2 (1.46.20) lists every file the publish sent, kept or not. Schema 1 (1.46.19) lists only
  // the files that were kept, each with the size and sha256 of its kept copy: still read, with its
  // limit said, because a file whose copy failed then is not named and cannot be rebuilt from it.
  const legacy = rec.schema !== 2;
  const items = legacy
    ? (Array.isArray(rec.files) ? rec.files : []).map((f) => ({ ...f, status: "kept", reference: "kept copy (1.46.19 record)" }))
    : Array.isArray(rec.expected) ? rec.expected : [];
  if (!repo || !tag || items.length === 0) {
    console.error(`✗ ${recPath} has no repository, version or file list${repo ? "" : " (pass --repo owner/name)"}. Nothing was attached.`);
    return 2;
  }
  const keptCount = items.filter((f) => f.status === "kept" || f.status === "kept-unreferenced").length;
  console.log(`Pending GitHub Release attachment: ${repo}, tag ${tag}, ${items.length} file(s) expected, ${keptCount} kept in`);
  console.log(`  ${folder}`);
  console.log("Nothing is built, nothing goes to the server, no tag or Release is created, and no asset is replaced.");
  const LEGACY_LIMIT = "This record was written by 1.46.19 and lists only the files that were kept: a file whose copy failed that day is not named here and cannot be rebuilt from it. Check that day's publish output («NOT kept: …») before removing the folder.";
  if (legacy) console.log(`⚠️ ${LEGACY_LIMIT}`);
  for (const l of Array.isArray(rec.reference_limits) ? rec.reference_limits : []) console.log(`⚠️ Reference limit recorded when kept: ${l}.`);

  const repoInfo = ghJson(`repos/${repo}`);
  if (!repoInfo.ok) return stop(`the repository ${repo} could not be read (${repoInfo.err})`, folder);
  if (String(repoInfo.data.full_name).toLowerCase() !== repo.toLowerCase()) {
    return stop(`${repo} answers as ${repoInfo.data.full_name}: check the repository and pass --repo`, folder);
  }
  const rel = ghJson(`repos/${repo}/releases/tags/${encodeURIComponent(tag)}`);
  if (!rel.ok) return stop(`the Release ${tag} of ${repo} could not be read; it may not exist yet (${rel.err})`, folder);
  if (rel.data.tag_name !== tag) return stop(`the Release found is ${rel.data.tag_name}, not ${tag}`, folder);

  let listed = listAssets(repo, rel.data.id);
  if (!listed.ok) return stop(`the Release's assets could not be listed (${listed.err})`, folder);

  const results = [];
  for (const f of items) {
    try {
      attachOne(f);
    } catch (e) {
      results.push({ f, state: "UNVERIFIED", note: `stopped by an error (${e.message}); the remote was not touched` });
    }
  }

  function attachOne(f) {
    const local = join(folder, f.name);
    const hasRef = Number.isFinite(f.size) && isSha(f.sha256);
    // No trusted reference (1.46.20): nothing proves what went to the server, and a file of the same
    // name on the Release is no proof either. It is never uploaded or confirmed here.
    if (!hasRef) {
      const kept = f.status === "kept-unreferenced" && existsSync(local)
        ? `the copy kept here has ${f.kept_size} bytes and sha256 ${f.kept_sha256}, which is not proof of what was sent`
        : `it was not kept here${f.note ? ` (${f.note})` : ""}`;
      results.push({
        f,
        state: "UNVERIFIABLE",
        note: `no trusted reference of what went to the server was recorded; ${kept}. Compare it by hand with the server's copy (storage/desktop/${f.name}) and, if it is the same, attach it with gh release upload without --clobber`,
      });
      return;
    }
    const localOk = existsSync(local) && statSync(local).size === f.size && hashFile(local) === f.sha256;
    if (!localOk) {
      // A file that was not kept, or whose copy changed, is never sent. If the Release already has it with
      // the recorded size and sha256, that is confirmed against the reference, with no local copy needed.
      const asset0 = listed.assets.find((a) => a.name === f.name);
      if (asset0) {
        const cmp0 = compareAsset(repo, tag, asset0, f);
        if (cmp0.verdict === "same") {
          results.push({ f, state: "already there", note: "identical to the recorded reference (no local copy needed)" });
        } else if (cmp0.verdict === "different") {
          results.push({ f, state: "KEPT REMOTE", note: `the Release has other content under this name (${cmp0.why}); it was not overwritten` });
        } else {
          results.push({ f, state: "UNVERIFIED", note: `${cmp0.why}; the remote was not touched` });
        }
        return;
      }
      const why = f.status === "missing" || f.status === "incomplete" ? `it was not kept when the attachment became pending (${f.note})` : "the copy kept here is missing or is no longer the one recorded";
      results.push({
        f,
        state: "NOT KEPT",
        note: `${why}. Put the file back in this folder (${f.size} bytes, sha256 ${f.sha256}${f.source ? `; it came from ${f.source}` : ""}) and run this command again`,
      });
      return;
    }
    let asset = listed.assets.find((a) => a.name === f.name);
    if (!asset) {
      const up = gh(["release", "upload", tag, local, "--repo", repo]);
      if (up.ok) {
        results.push({ f, state: "attached", note: "" });
        return;
      }
      // Another process may have attached the same name in between: read again and compare, never force.
      const again = listAssets(repo, rel.data.id);
      if (again.ok) listed = again;
      asset = again.ok ? again.assets.find((a) => a.name === f.name) : null;
      if (!asset) {
        const reread = again.ok ? "" : ", and the Release could not be read again to see whether it arrived";
        results.push({ f, state: "FAILED", note: `the upload failed (${up.err || "gh release upload failed"})${reread}; nothing was replaced` });
        return;
      }
    }
    const cmp = compareAsset(repo, tag, asset, f);
    if (cmp.verdict === "same") {
      results.push({ f, state: "already there", note: "identical" });
    } else if (cmp.verdict === "different") {
      const extra = f.name === "release.json" && cmp.bytes ? manifestNote(cmp.bytes, local, rec.platform) : null;
      results.push({ f, state: "KEPT REMOTE", note: `the Release has other content under this name (${cmp.why}); it was not overwritten${extra ? `. ${extra}` : ""}` });
    } else {
      results.push({ f, state: "UNVERIFIED", note: `${cmp.why}; the remote was not touched` });
    }
  }

  // ── The final confirmation: read only, at one moment (sixth round of P1, 1.46.19) ──
  // Exit 0 and the advice to remove the folder need every recorded file CONFIRMED on the Release by
  // this last read: an asset of that name, in state `uploaded`, with the recorded size and sha256
  // (compareAsset: GitHub's digest when it gives one, else a download streamed to a temporary file
  // and hashed). That covers `attached` and `already there` alike, so a file replaced by another of
  // the same size, a file that disappeared, or a half-uploaded one is caught here. Until this round
  // only `attached` files were looked at, by name and size. Nothing here uploads, overwrites or
  // deletes. A failed listing confirms nothing, even when every file was already there.
  const isDone = (r) => r.state === "attached" || r.state === "already there";
  const after = listAssets(repo, rel.data.id);
  if (!after.ok) {
    for (const r of results.filter(isDone)) {
      r.state = "UNCONFIRMED";
      r.note = `the final listing of the Release failed (${after.err}), so its presence and content could not be confirmed`;
    }
  } else {
    for (const r of results.filter(isDone)) {
      const was = r.state;
      const a = after.assets.find((x) => x.name === r.f.name);
      if (!a) {
        r.state = "NOT CONFIRMED";
        r.note = "it is not on the Release at the final read (it disappeared or was renamed)";
        continue;
      }
      let cmp;
      try {
        cmp = compareAsset(repo, tag, a, r.f);
      } catch (e) {
        cmp = { verdict: "unknown", why: `the comparison stopped on an error (${e.message})` };
      }
      if (cmp.verdict === "same") {
        r.note = was === "attached"
          ? "confirmed at the final read (uploaded, same size and sha256)"
          : "identical, confirmed at the final read (uploaded, same size and sha256)";
      } else if (cmp.verdict === "different") {
        r.state = "NOT CONFIRMED";
        r.note = `at the final read the Release has other content under this name (${cmp.why}); nothing was replaced`;
      } else {
        r.state = "NOT CONFIRMED";
        r.note = `at the final read ${cmp.why}; nothing was replaced`;
      }
    }
  }

  for (const r of results) console.log(`  ${r.state.padEnd(14)} ${r.f.name}${r.note ? ` — ${r.note}` : ""}`);
  const done = results.filter(isDone);
  const pending = results.filter((r) => !isDone(r));
  if (after.ok && pending.length === 0 && done.length === items.length) {
    console.log(`All ${done.length} file(s) recorded in ${RECORD} are confirmed on the Release ${tag} of ${repo}, by the`);
    console.log("final read: uploaded, with the recorded size and sha256.");
    if (legacy) {
      // An old record cannot prove it named every file: the removal is conditioned on that day's output.
      console.log(`⚠️ ${LEGACY_LIMIT}`);
      console.log(`Once that is checked, the folder can be removed by hand: rm -rf ${shellQuote(folder)}`);
    } else {
      console.log(`This folder is no longer needed and can be removed by hand: rm -rf ${shellQuote(folder)}`);
    }
    return 0;
  }
  if (!after.ok) {
    console.log(`STILL PENDING: the final listing of the Release failed (${after.err}), so nothing can be confirmed,`);
    console.log("even for files that were already there. The folder stays; run the same command again.");
    return 3;
  }
  console.log(`STILL PENDING: ${pending.length} of ${results.length} file(s): ${pending.map((r) => r.f.name).join(", ")}.`);
  console.log("The folder stays as it is. Run the same command again once the cause is dealt with; files already");
  console.log("on the Release are skipped, and confirmed again at the end. A file NOT KEPT is sent once it is put back");
  console.log("with the size and sha256 shown; an UNVERIFIABLE one has no reference and is left to you, by hand.");
  if (legacy) console.log(`⚠️ ${LEGACY_LIMIT}`);
  // Removing the folder by hand is mentioned only when everything else is confirmed and what is left is
  // other content kept on the Release on purpose: never while a check was inconclusive.
  if (pending.every((r) => r.state === "KEPT REMOTE")) {
    console.log("Every file left is one the Release holds with other content, kept on purpose and never replaced here:");
    console.log("if the Release's copies are the ones to keep, nothing is missing there, and the folder can be removed by hand.");
  }
  return 3;
}

function stop(why, folder) {
  console.log(`STILL PENDING: ${why}. Nothing was attached, and the folder stays: ${folder}`);
  return 3;
}

/** A path as a POSIX shell word: single quotes, with any single quote closed, escaped and reopened. */
function shellQuote(s) {
  return `'${String(s).replace(/'/g, "'\\''")}'`;
}

function main(argv) {
  const r = argv.indexOf("--record");
  if (r >= 0) return record(resolve(argv[r + 1] ?? ""), argv);
  const positional = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--repo");
  // The copy inside a pending folder finds its folder by itself, from any working directory.
  const folder = positional[0] ? resolve(positional[0]) : dirname(SELF);
  if (!existsSync(join(folder, RECORD))) {
    console.error(`✗ no ${RECORD} in ${folder}: run the attach-pending.mjs inside a pending folder, or pass that folder.`);
    return 2;
  }
  try {
    return recover(folder, argv);
  } catch (e) {
    console.log(`STILL PENDING: the recovery stopped on an error (${e.message}). Nothing on the Release was replaced,`);
    console.log(`and the folder stays: ${folder}`);
    return 3;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}

