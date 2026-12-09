// install.sh tests: run the installer against throwaway projects, from a clone and piped like curl.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const INSTALL = join(REPO, "install.sh");
const RENDER = ".agents/skills/dibs-plan/scripts/render.mjs";
const BLOCK = readFileSync(join(REPO, "AGENTS.md"), "utf8").match(/<!-- dibs:start[\s\S]*?<!-- dibs:end -->\n?/)[0];

const temp = (name = "app") => {
  const dir = join(mkdtempSync(join(tmpdir(), "dibs-install-")), name);
  mkdirSync(dir);
  return dir;
};
const install = (dir, opts = {}) => {
  const r = spawnSync("bash", [INSTALL, dir], { encoding: "utf8", ...opts });
  return { code: r.status, out: r.stdout + r.stderr };
};
const read = (dir, f) => readFileSync(join(dir, f), "utf8");

test("empty project: every file is added and renders without node_modules", () => {
  const dir = temp();
  const r = install(dir);
  assert.equal(r.code, 0, r.out);
  for (const f of [".agents/skills/dibs-plan/SKILL.md", ".claude/skills/dibs-plan", ".dibs/PROJECT.yml", ".dibs/PROJECT-archive.yml", ".docs/CODEBASE.md", "justfile"])
    assert.ok(existsSync(join(dir, f)), f);
  assert.equal(read(dir, "AGENTS.md"), BLOCK);
  assert.match(read(dir, ".dibs/PROJECT.yml"), /^name: "app"$/m);
  const check = spawnSync(process.execPath, [RENDER, "--check"], { cwd: dir, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /No plan sources yet/);
});

test("re-run: the skill is updated and everything else is kept", () => {
  const dir = temp();
  install(dir);
  const r = install(dir);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /\.agents\/skills\/dibs-plan\/\s+updated/);
  assert.match(r.out, /AGENTS\.md\s+kept \(DiBS block up to date\)/);
  assert.doesNotMatch(r.out, /added|appended/);
});

test("existing AGENTS.md and justfile: the DiBS parts are appended once", () => {
  const dir = temp();
  writeFileSync(join(dir, "AGENTS.md"), "# My rules\n\nUse tabs.\n");
  writeFileSync(join(dir, "justfile"), "test:\n    echo hi\n");
  install(dir);
  install(dir);
  const agents = read(dir, "AGENTS.md");
  assert.ok(agents.startsWith("# My rules\n\nUse tabs.\n\n<!-- dibs:start"));
  assert.equal(agents.match(/dibs:start/g).length, 1);
  assert.equal(read(dir, "justfile").match(/^plan-check:/gm).length, 1);
  assert.match(read(dir, "justfile"), /^test:/m);
});

test("marked block: only the text between the markers is replaced", () => {
  const dir = temp();
  writeFileSync(join(dir, "AGENTS.md"), "# Top\n\n<!-- dibs:start old -->\nold rules\n<!-- dibs:end -->\n\n# Bottom\nkeep me\n");
  const r = install(dir);
  assert.match(r.out, /DiBS block updated/);
  assert.equal(read(dir, "AGENTS.md"), "# Top\n\n" + BLOCK + "\n# Bottom\nkeep me\n");
});

test("legacy unmarked DiBS section: left alone with a hint", () => {
  const dir = temp();
  const legacy = "# DiBS Workflow\n\nold text\n";
  writeFileSync(join(dir, "AGENTS.md"), legacy);
  const r = install(dir);
  assert.equal(r.code, 0);
  assert.match(r.out, /DiBS section has no markers/);
  assert.equal(read(dir, "AGENTS.md"), legacy);
});

test("bug 7: a folder name with &, quotes and \\ stays intact", async () => {
  const dir = temp('a&b "c" \\d');
  assert.equal(install(dir).code, 0);
  // Parsed rather than rendered from that folder: Node refuses to load a module whose path has a backslash.
  const { parseDocument } = await import(join(REPO, ".agents/skills/dibs-plan/scripts/vendor/yaml.mjs"));
  const doc = parseDocument(read(dir, ".dibs/PROJECT.yml"));
  assert.deepEqual(doc.errors, []);
  assert.equal(doc.toJS().name, 'a&b "c" \\d');
});

test("piped like curl: downloads the repo and installs from it", () => {
  // Stand-in for GitHub's tarball: the working tree under one top folder, served over file://.
  const stage = mkdtempSync(join(tmpdir(), "dibs-tar-"));
  cpSync(REPO, join(stage, "dibs-main"), { recursive: true, filter: (p) => !/\/(node_modules|\.git)(\/|$)/.test(p) });
  const tgz = join(stage, "dibs.tgz");
  assert.equal(spawnSync("tar", ["-czf", tgz, "-C", stage, "dibs-main"]).status, 0);
  const dir = temp();
  const r = spawnSync("bash", ["-s", "--", dir], {
    input: readFileSync(INSTALL), encoding: "utf8",
    env: { ...process.env, DIBS_TARBALL_URL: `file://${tgz}` },
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /Downloading DiBS/);
  assert.equal(read(dir, "AGENTS.md"), BLOCK);
  assert.ok(existsSync(join(dir, ".agents/skills/dibs-plan/scripts/vendor/yaml.mjs")));
});

test("refuses the DiBS repo itself and a missing folder", () => {
  assert.equal(install(REPO).code, 1);
  assert.equal(install(join(REPO, "no-such-folder")).code, 1);
});
