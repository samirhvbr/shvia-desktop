#!/usr/bin/env node
// The update server of the Windows updater rehearsal (1.46.3). Test infrastructure, never a server
// anyone else talks to: it listens on 127.0.0.1 only.
//
// It answers the one route the app's updater calls, the way SHVIA-WEB's
// app/Http/Controllers/Api/DesktopUpdateController.php `show()` answers it (master of 04/12/2026):
//
//   GET /api/v1/desktop/update/{target}/{current}?bundle={bundle}
//     200 {version, notes, platforms: {<target>: {signature, url}}, pub_date?}   an update exists
//     204                                                                         no update
//
// The decision is a line-by-line port of `show()`, `artefatoPara()` and `maior()`, so the rehearsal
// measures the app against the contract production serves, and the reason for each answer is written
// to the request log next to it. The manifest is the `release.json` that scripts/release-manifest.mjs
// writes at the end of build-local.ps1, read again on every request, as the controller reads it from
// the public disk.
//
// It also serves:
//   GET /storage/desktop/<file>   the artifact the 200 points at, from --files (production's public disk)
//   GET /__rehearsal/health       readiness, for the script that starts it
//   GET anything else             a small HTML page, so the app's window loads something from the server
//
// Every request is one JSON line in --log: time, method, path, status, bytes sent, the user agent and,
// for the update route, the target, the version, the bundle and the reason.
//
// Usage (scripts/windows-updater-rehearsal.ps1 starts it):
//   node scripts/updater-rehearsal-server.mjs --port 8443 --pfx server.pfx --manifest release.json \
//        --files <dir> --log requests.jsonl [--notes "text"]
//   The PFX passphrase comes from the environment, REHEARSAL_PFX_PASSPHRASE, never from the command line.
//   Without --pfx it serves plain http (the app refuses http in a release build: only for a local look).
import { createReadStream, existsSync, readFileSync, statSync, appendFileSync } from "node:fs";
import { createServer as createHttps } from "node:https";
import { createServer as createHttp } from "node:http";
import { basename, join, resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};

const port = Number(opt("--port", "8443"));
const pfx = opt("--pfx");
const manifestPath = opt("--manifest") ? resolve(opt("--manifest")) : null;
const filesDir = opt("--files") ? resolve(opt("--files")) : null;
const logPath = opt("--log") ? resolve(opt("--log")) : null;
const notes = opt("--notes", "Windows updater rehearsal: test build, never published.");
const scheme = pfx ? "https" : "http";
// The URL the app asked for is https://localhost:<port>; the artifact URL is built on the same origin,
// as production builds it on config('app.url').
const baseUrl = opt("--base-url", `${scheme}://localhost:${port}`);

function log(entry) {
  const line = JSON.stringify({ t: new Date().toISOString(), ...entry });
  console.log(line);
  if (logPath) appendFileSync(logPath, `${line}\n`);
}

// ── The port of DesktopUpdateController ─────────────────────────────────────────────────────────────

/** `lerManifesto()`: an absent or unreadable manifest is "no update", never an error. */
function readManifest() {
  if (!manifestPath || !existsSync(manifestPath)) return null;
  try {
    const data = JSON.parse(readFileSync(manifestPath, "utf8"));
    return data !== null && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

/** PHP's `is_array` on a decoded JSON value: an object or a list. */
const isArray = (v) => v !== null && typeof v === "object";

/** `maior($a, $b)`: numeric, field by field, over three fields; anything but digits and dots is dropped. */
function greater(a, b) {
  const parts = (s) => (String(s).replace(/[^\d.]/g, "") || "0").split(".").map((x) => Number.parseInt(x, 10) || 0);
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y;
  }
  return false;
}

/** `artefatoPara()`: the installer this client can install, and only one that carries a signature. */
function artifactFor(release, platform, bundle) {
  const artifacts = release.artifacts;
  if (!isArray(artifacts)) return null;
  let suffixes;
  if (platform === "macos") suffixes = [".app.tar.gz"];
  else if (platform === "linux") suffixes = bundle === "deb" ? [".deb"] : bundle === "rpm" ? [".rpm"] : [".AppImage"];
  else suffixes = bundle === "msi" ? [".msi", "-setup.exe"] : ["-setup.exe", ".msi"];
  for (const suffix of suffixes) {
    for (const a of Object.values(artifacts)) {
      const name = String(a?.file ?? "");
      if (name === "" || !name.endsWith(suffix)) continue;
      if (String(a?.signature ?? "").trim() === "") continue;
      return a;
    }
  }
  return null;
}

/** `show()`. Returns {status, body?, reason}. */
function show(target, current, bundleRaw) {
  const none = (reason) => ({ status: 204, reason });
  const manifest = readManifest();
  if (manifest === null) return none("no manifest published");
  const os = target.split("-")[0] ?? "";
  const platform = { darwin: "macos", windows: "windows", linux: "linux" }[os] ?? null;
  if (platform === null) return none(`unknown target ${target}`);
  const release = isArray(manifest.platforms) ? manifest.platforms[platform] : undefined;
  if (!isArray(release)) return none(`no ${platform} platform in the manifest`);

  let version;
  if (Object.prototype.hasOwnProperty.call(release, "version")) {
    version = release.version;
    if (typeof version !== "string" || !/^(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}$/.test(version)) {
      return none(`bad ${platform} version`);
    }
  } else {
    version = String(manifest.version ?? "");
  }
  if (version === "" || !greater(version, current)) return none(`${version || "no version"} is not newer than ${current}`);

  const bundle = String(bundleRaw ?? "").trim().toLowerCase();
  const artifact = artifactFor(release, platform, bundle);
  if (artifact === null) return none(`no signed ${platform} installer for bundle '${bundle}'`);

  const body = {
    version,
    notes,
    platforms: {
      [target]: {
        signature: String(artifact.signature ?? ""),
        url: `${baseUrl.replace(/\/+$/, "")}/storage/desktop/${String(artifact.file).replace(/^\/+/, "")}`,
      },
    },
  };
  const published = release.generated_at ?? manifest.generated_at ?? null;
  if (typeof published === "string" && published.trim() !== "") body.pub_date = published.trim();
  return { status: 200, body, reason: `offers ${version}: ${artifact.file}` };
}

// ── HTTP ────────────────────────────────────────────────────────────────────────────────────────────

const PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>ShvIA update rehearsal</title></head>
<body style="font-family:system-ui;margin:2rem"><h1>ShvIA update rehearsal</h1>
<p>Servidor de teste do ensaio do atualizador no Windows. Nada aqui é produção.</p></body></html>`;

function handler(req, res) {
  const url = new URL(req.url, baseUrl);
  const entry = { method: req.method, path: url.pathname, query: url.search, ua: req.headers["user-agent"] ?? "" };
  const done = (status, extra = {}) => log({ ...entry, status, ...extra });

  const update = url.pathname.match(/^\/api\/v1\/desktop\/update\/([^/]+)\/([^/]+)$/);
  if (req.method === "GET" && update) {
    const target = decodeURIComponent(update[1]);
    const current = decodeURIComponent(update[2]);
    const bundle = url.searchParams.get("bundle") ?? "";
    const r = show(target, current, bundle);
    const meta = { kind: "update-check", target, current, bundle, reason: r.reason };
    if (r.status === 204) {
      res.writeHead(204);
      res.end();
      return done(204, meta);
    }
    const json = JSON.stringify(r.body);
    res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(json) });
    res.end(json);
    return done(200, { ...meta, offered: r.body.version, url: r.body.platforms[target].url });
  }

  const file = url.pathname.match(/^\/storage\/desktop\/([^/]+)$/);
  if (req.method === "GET" && file) {
    // basename: the name is one path segment, and nothing outside --files is ever served.
    const name = basename(decodeURIComponent(file[1]));
    const full = filesDir ? join(filesDir, name) : null;
    if (!full || !existsSync(full) || !statSync(full).isFile()) {
      res.writeHead(404);
      res.end();
      return done(404, { kind: "download", file: name });
    }
    const size = statSync(full).size;
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": size });
    const stream = createReadStream(full);
    let sent = 0;
    stream.on("data", (chunk) => {
      sent += chunk.length;
    });
    res.on("close", () => done(200, { kind: "download", file: name, size, sent, complete: sent === size }));
    stream.pipe(res);
    return undefined;
  }

  if (url.pathname === "/__rehearsal/health") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
    return undefined; // not logged: the script polls it
  }

  if (req.method === "GET" && !url.pathname.startsWith("/api/") && url.pathname !== "/favicon.ico") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(PAGE) });
    res.end(PAGE);
    return done(200, { kind: "page" });
  }

  res.writeHead(404);
  res.end();
  return done(404, { kind: "other" });
}

// Both loopback addresses: Windows resolves `localhost` to ::1 before 127.0.0.1, and a refused
// connection there costs about two seconds before the next address is tried. Never a public interface.
const tls = pfx ? { pfx: readFileSync(pfx), passphrase: process.env.REHEARSAL_PFX_PASSPHRASE ?? "" } : null;
for (const host of ["127.0.0.1", "::1"]) {
  const server = tls ? createHttps(tls, handler) : createHttp(handler);
  server.on("error", (e) => {
    log({ kind: "listen-error", host, error: e.message });
    if (host === "127.0.0.1") process.exit(1); // IPv6 may be off; IPv4 loopback is required
  });
  server.listen(port, host, () => {
    log({ kind: "listening", host, url: baseUrl, manifest: manifestPath, files: filesDir });
  });
}
