import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { criarIsolamento, ganchoRodaCodigo, lerAjuste, rodaCodigo } from "./isolamento.mjs";

// What the SDK does with these is measured by `prova:isolamento`, with the real one. Here is what is decided before it.

test("a line that runs code nobody has read is told from one that does what it says", () => {
  const codigo = [
    "npm test", "cd x && npx vitest run 2>&1 | tail -5", "node a.js", "python3 - <<EOF\nprint(1)\nEOF", "php artisan test", "vendor/bin/phpunit",
    "./run.sh", "bash run.sh", 'sh -c "npm test"', "timeout 60 npm test", "xargs -n1 npm test", 'find . -name "*.sh" -exec sh {} \;', "make",
    "source .venv/bin/activate && pytest", "for f in *.js; do node $f; done", "if true; then make; fi", "nohup ./server &", "FOO=1 cargo test",
    "/usr/bin/python3 x.py", "node_modules/.bin/rg x", "um-programa-que-ninguem-conhece", "sudo ./x", "git status; npm test",
    "git bisect run npm test", 'git submodule foreach "npm i"', 'git rebase --exec "npm test" main', "awk -f x.awk a", "sed -i -f x.sed a",
    "find s -name '*.sh' | xargs -n1 sh", "parallel < lista", "brew bundle", "brew install ./x.rb", "open run.command", "open -a Terminal x.sh",
    "launchctl load x.plist", "sudo dpkg -i ./x.deb", "tar xzf d.tgz", "tar -C out -xf d.tar", "unzip d.zip", "cp -R dist/. .", "git apply x.patch",
    "x=$(( $(node a.js) + 1 ))", "f() { npm test; }; f", "PATH=./bin:$PATH git status", 'export PATH="$PWD/node_modules/.bin:$PATH"; ls', "PATH=/projeto/bin ls",
  ];
  const doSistema = [
    "git status --short", 'git add -A && git commit -m "npm test"', "gh pr view 12", "timeout 60 gh pr checks 36", "cd x && ls -la | grep npm",
    "docker compose ps", "for f in *.js; do echo $f; done", "find . -name x", 'find . -name "*.txt" -exec wc -l {} +', "xargs -I{} grep x {}",
    "sed -i s/a/b/ f", 'bash -c "ls | wc -l"', "[ -f x ] && echo y", "sudo -u root systemctl status x", "source ~/.nvm/nvm.sh", "command -v node",
    "ps aux | grep node", "while read l; do echo $l; done < f", "/usr/bin/git log", "X=1; echo $X", "awk -F: '{print $1}' a", "sed -n 1,5p a",
    'export PATH="$HOME/.nvm/versions/node/v22/bin:$PATH"; gh pr view 1', "open https://x.dev/a", 'open -a "Google Chrome" index.html', "open .",
    "n=$((n + (2 * 3))); echo $n", "show() { git log -1 $1; }; show a", "d=$(mktemp -d); ls $d", "brew install jq", "brew services list", "launchctl list", "tar tzf d.tgz", "tar -czf d.tgz dist", "cp a b", "find . -name x | xargs rm",
  ];
  assert.deepEqual(codigo.filter((l) => !rodaCodigo(l, "/projeto").length), [], "these run code");
  assert.deepEqual(doSistema.filter((l) => rodaCodigo(l, "/projeto").length), [], "these do what they say");
});

test("a yes to leave the sandbox is good for the program, and for nothing else on the line", () => {
  const quem = (command, plataforma = "linux") => criarIsolamento({ projeto: "/projeto", plataforma, ambiente: { PATH: "/usr/bin" } }).destino({ command });
  assert.deepEqual(quem("cd x && npx playwright test a.spec.ts 2>&1 | tail -5").quem, ["npx playwright"]);
  assert.deepEqual(quem("timeout 60 npm run build && node tools/x.mjs --y; git status").quem, ["npm run", "node tools/x.mjs"]);
  // On macOS the Swift compiler and Xcode do not work in there: the question comes before the attempt, and once.
  assert.deepEqual(quem("cd app && xcodebuild -scheme App build | tail -3", "darwin"), { onde: "perguntar", quem: ["swift, xcodebuild, xcrun"] });
  assert.deepEqual(quem("swift build && npm test", "darwin").onde, "dentro");
  const i = criarIsolamento({ projeto: "/projeto", plataforma: "darwin", ambiente: { PATH: "/usr/bin" } });
  i.liberar(i.destino({ command: "swift build" }).quem);
  assert.deepEqual([i.destino({ command: "xcrun simctl list" }).onde, i.destino({ command: "npm test" }).onde], ["fora", "dentro"]);
});

test("the settings are the ones anna reads, and only at the top level of the file", () => {
  const texto = 'url = "x"\nsandbox = "off"\nsandbox_write = [\n  "~/a",\n  "/b", "relative"\n]\nsandbox_ports = [3307, 0]\n[perfil]\nsandbox = "on"\n';
  assert.deepEqual(lerAjuste(texto, "/home/x"), { modo: "off", grava: ["/home/x/a", "/b"], portas: [3307] });
  assert.deepEqual(lerAjuste("sandbox = false"), { modo: "false", grava: [], portas: [] });
  assert.deepEqual(lerAjuste(""), { modo: "", grava: [], portas: [] });
});

test("on by itself on macOS, and only when asked for on Linux", () => {
  // Wanted: it is on, or it says why it cannot be.
  const quer = (plataforma, SHVIA_SANDBOX = "") => {
    const i = criarIsolamento({ projeto: import.meta.dirname, plataforma, ambiente: { SHVIA_SANDBOX, XDG_CONFIG_HOME: import.meta.filename } });
    return i.ativo() || i.aviso() !== "";
  };
  assert.deepEqual([quer("darwin"), quer("darwin", "off"), quer("linux"), quer("linux", "on"), quer("win32", "on")], [true, false, false, true, false]);
});

test("a line whose git would use a repository that is not the project's is told from one that would not", (t) => {
  const P = realpathSync(mkdtempSync(join(tmpdir(), "shvia-git-")));
  t.after(() => rmSync(P, { recursive: true, force: true }));
  for (const d of [".git", "a", "outro/.git", "outro/sub"]) mkdirSync(join(P, d), { recursive: true });
  symlinkSync(homedir(), join(P, "link"));
  const quem = (command, cwd = P) => criarIsolamento({ projeto: P, plataforma: "darwin", ambiente: { PATH: "/usr/bin:/bin" } }).destino({ command }, cwd).quem;
  const outro = [`git em ${P}/outro`];
  for (const l of ["git status", "cd a && git add . && git commit -m x", "cd .. && git status", "git -C a log", "for r in a .; do git -C $r status; done", "ls outro; git status", 'cd "$X"; ls | grep git']) {
    assert.deepEqual(quem(l), [], l);
  }
  for (const l of ["cd outro && git status", "git -C outro/sub commit -m x", "(cd /); cd outro; git status", "W=outro; cd $W/sub && git status", 'for r in a "outro"; do (cd "$r" && git status); done', "cd outro && gh pr create"]) {
    assert.deepEqual(quem(l), outro, l);
  }
  assert.deepEqual(quem("git status", join(P, "outro/sub")), outro);
  assert.deepEqual(quem("cd link && git status"), [`git em ${P}/link`]);
  for (const l of ['cd "$X" && git status', "ls | xargs -I{} git -C {} status", "for d in */; do git -C $d status; done", "GIT_DIR=x git status", "git --git-dir=x status"]) assert.deepEqual(quem(l), [l], l);
});

test("a git hook counts when it calls something of the project, and not for its own shell", () => {
  const sh = "#!/usr/bin/env bash\n";
  const proprio = `${sh}set -euo pipefail
# a note (with a parenthesis) and one more)
subject="$(grep -v '^#' "$1" | head -n 1 || true)"
case "$subject" in
  "Merge "*|"Revert "*) exit 0 ;;
  *) ;;
esac
die() { echo "rejected - $1" >&2; exit 1; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
[ -n "$subject" ] || die "empty: node scripts/x.mjs"
n=$((\${#subject} + 1)); git diff --cached --name-only | grep -Eq '^version' || exit 0
git lfs post-commit "$@"
`;
  assert.equal(ganchoRodaCodigo(proprio, "/projeto"), false);
  for (const linha of ["node scripts/x.mjs", "npx lint-staged", ". \"$(dirname -- \"$0\")/_/husky.sh\"", "./scripts/x.sh", "make lint", "trap 'node x.mjs' EXIT", 'eval "$(cat x)"', '"$BIN" run', "confere() { npm test; }; confere"]) {
    assert.equal(ganchoRodaCodigo(`${proprio}${linha}\n`, "/projeto"), true, linha);
  }
  assert.equal(ganchoRodaCodigo("#!/usr/bin/env node\nconsole.log(1)\n", "/projeto"), true);
});
