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
// It only reads. It never changes `release.json`, never blocks the publish and always exits 0
// unless called wrongly: the publish policy is unchanged, and refusing a partial publish is a
// separate decision.
//
// USAGE:
//   node scripts/publish-impact.mjs --published <file> [--candidate release.json]
//   node scripts/publish-impact.mjs --nothing-published   # first publish: the server had no manifest
//   node scripts/publish-impact.mjs --published-unknown   # the published manifest could not be read
//   add --replacing when SHVIA_PUBLISH_SEM_MESCLAR=1: the published manifest is replaced, never merged
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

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

  if (state === "unknown") {
    out.push("    ⚠️ The published manifest was NOT read, so this preview cannot say what the other");
    out.push("       platforms lose. The upload REPLACES the server's release.json with the candidate below.");
  } else if (state === "none") {
    out.push(`    No manifest was published before: this is the first publish. Candidate: ${candVersion}.`);
  } else if (replacing) {
    out.push(`    Published: ${pubVersion ?? "?"} · candidate: ${candVersion}. SHVIA_PUBLISH_SEM_MESCLAR=1: the published`);
    out.push("    manifest is REPLACED by the candidate, not merged, whatever the versions.");
  } else if (pubVersion === candVersion) {
    out.push(`    Published: ${pubVersion} · candidate: ${candVersion}. Same version: this build's platform was`);
    out.push("    merged into the published manifest, and the other platforms are kept.");
  } else {
    out.push(`    Published: ${pubVersion ?? "?"} · candidate: ${candVersion}. A new version STARTS THE MANIFEST OVER:`);
    out.push(`    nothing of ${pubVersion ?? "the published version"} is kept, and only the platforms below with ${candVersion}`);
    out.push("    stay on offer.");
  }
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

  if (state === "unknown") return out;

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
  out.push("    This preview does not stop the publish: the publish policy is unchanged.");
  return out;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function main(argv) {
  const opt = (n) => {
    const i = argv.indexOf(n);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : null;
  };
  const publishedPath = opt("--published");
  const state = argv.includes("--nothing-published") ? "none" : argv.includes("--published-unknown") ? "unknown" : publishedPath ? "read" : null;
  if (!state) {
    console.error("usage: publish-impact.mjs (--published <file> | --nothing-published | --published-unknown) [--candidate <file>]");
    return 2;
  }

  // Both paths are read from the current directory (build-local.sh runs from the repository root);
  // the candidate defaults to the repository's release.json.
  const candidatePath = opt("--candidate") ? resolve(process.cwd(), opt("--candidate")) : join(ROOT, "release.json");
  let candidate;
  try {
    candidate = readJson(candidatePath);
  } catch (e) {
    console.log(`    ⚠️ Could not read the candidate manifest (${candidatePath}): ${e.message}`);
    console.log("       The impact of this upload on each platform is unknown.");
    return 0;
  }

  let published = null;
  let effective = state;
  if (state === "read") {
    try {
      published = readJson(resolve(process.cwd(), publishedPath));
    } catch (e) {
      console.log(`    ⚠️ Could not read the copy of the published manifest (${publishedPath}): ${e.message}`);
      effective = "unknown";
    }
  }

  const thisPlatform = { darwin: "macos", win32: "windows", linux: "linux" }[process.platform] ?? null;
  const rows = impact(published, candidate);
  const replacing = argv.includes("--replacing");
  for (const line of render(rows, { published, candidate, state: effective, thisPlatform, replacing })) console.log(line);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
