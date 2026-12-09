// Renderer and schema tests. Each builds a throwaway project in a temp folder and runs render.mjs
// the way a user would, so they also prove the skill needs no node_modules in the project.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RENDER = join(dirname(fileURLToPath(import.meta.url)), "..", ".agents/skills/dibs-plan/scripts/render.mjs");
const MARKERS = "<section id=\"glance\"><h2>At a glance</h2></section>\n<!-- dibs:files -->\n<!-- dibs:decisions -->\n<!-- dibs:steps -->\n";

function project(files = {}) {
  const dir = mkdtempSync(join(tmpdir(), "dibs-test-"));
  const all = { ".dibs/PROJECT.yml": "name: test\ntracks: []\n", ...files };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

function render(dir, ...args) {
  const r = spawnSync(process.execPath, [RENDER, ...args], { cwd: dir, encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

const track = (body) => `id: TK-01\nwhat: Example\nstatus: pending\nplan: plans/TK-01-example.html\n${body}`;

test("bug 6: --all with no plan sources exits 0 with a message", () => {
  const r = render(project(), "--all");
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /No plan sources yet/);
});

test("bug 1: a plan path outside .dibs/plans/ is refused and nothing is written", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": "id: TK-01\nwhat: x\nstatus: pending\nplan: ../../escaped.html\n",
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  const r = render(dir, "TK-01");
  assert.equal(r.code, 1);
  assert.match(r.err, /tracks\/TK-01\.yml:4:7 plan: "\.\.\/\.\.\/escaped\.html" must look like plans\//);
  assert.equal(existsSync(join(dir, "..", "escaped.html")), false);
});

test("bug 1: plans/../ is refused too", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": "id: TK-01\nwhat: x\nstatus: pending\nplan: plans/../x.html\n",
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  assert.equal(render(dir, "TK-01").code, 1);
});

test("bug 2: a $ pattern in the title stays literal", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": track('title: "Costs $& more $1"\n'),
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  assert.equal(render(dir, "TK-01").code, 0);
  const html = readFileSync(join(dir, ".dibs/plans/TK-01-example.html"), "utf8");
  assert.match(html, /<title>Costs \$&amp; more \$1<\/title>/);
});

test("bug 3: empty steps, files and decisions render instead of crashing", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": track("files:\ndecisions:\nsteps:\n"),
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  const r = render(dir, "TK-01");
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(dir, ".dibs/plans/TK-01-example.html"), "utf8");
  assert.match(html, /<h2>Steps<\/h2>\n  <p>None yet\.<\/p>/);
  assert.match(html, /<h2>Files<\/h2>\n  <p>None\.<\/p>/);
});

test("bug 4: a plan path in a new subfolder is created", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": "id: TK-01\nwhat: x\nstatus: pending\nplan: plans/archive/2026/TK-01.html\n",
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  assert.equal(render(dir, "TK-01").code, 0);
  assert.ok(existsSync(join(dir, ".dibs/plans/archive/2026/TK-01.html")));
});

test("bug 5: bad YAML names the file and line, with no stack trace", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": "id: TK-01\nwhat: Plain: colon in a value\nstatus: pending\nplan: plans/x.html\n",
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  const r = render(dir, "TK-01");
  assert.equal(r.code, 1);
  assert.match(r.err, /^\.dibs\/tracks\/TK-01\.yml:2:7 \(syntax\): /m);
  assert.doesNotMatch(r.err, /\n\s+at /);
});

test("duplicate keys are an error", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": track("status: complete\n"),
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  const r = render(dir, "TK-01");
  assert.equal(r.code, 1);
  assert.match(r.err, /TK-01\.yml:5:1 \(syntax\): Map keys must be unique/);
});

test("schema: every problem is listed with its line, column and key", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": track(
      "steps:\n  - id: ST-01\n    description: First\n    status: done\n  - id: step-2\n    description: Second\n    status: pending\n    checkpoint: yes\n"
    ),
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  const r = render(dir, "TK-01");
  assert.equal(r.code, 1);
  assert.match(r.err, /TK-01\.yml:8:13 steps\[0\]\.status: "done" must be one of pending, in-progress, complete/);
  assert.match(r.err, /TK-01\.yml:9:9 steps\[1\]\.id: "step-2" must look like ST-01 or S-02-ST-01/);
  assert.match(r.err, /TK-01\.yml:12:17 steps\[1\]\.checkpoint: must be true or false, got "yes"/);
});

test("schema: an open decision needs a recommendation; steps and sections can't both be set", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": track(
      "decisions:\n  - id: TK-01-D-01\n    decision: Which?\n    status: open\nsteps: []\nsections: []\n"
    ),
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  const r = render(dir, "TK-01");
  assert.equal(r.code, 1);
  assert.match(r.err, /decisions\[0\]: an open decision needs a recommendation/);
  assert.match(r.err, /\(file\): use either steps or sections, not both/);
});

test("schema: unknown keys warn but still render", () => {
  const dir = project({
    ".dibs/tracks/TK-01.yml": track("owner: Sam\n"),
    ".dibs/plans/src/TK-01.html": MARKERS,
  });
  const r = render(dir, "TK-01");
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /TK-01\.yml:5:1 owner: warning: unknown key/);
});

test("--check checks track files that have no plan page yet", () => {
  const dir = project({ ".dibs/tracks/TK-09.yml": "id: TK-09\nwhat: x\nstatus: started\nplan: plans/x.html\n" });
  const r = render(dir, "--check");
  assert.equal(r.code, 1);
  assert.match(r.err, /TK-09\.yml:3:9 status: "started" must be one of/);
});

test("--check reports a stale page and passes once rendered", () => {
  const dir = project({ ".dibs/tracks/TK-01.yml": track(""), ".dibs/plans/src/TK-01.html": MARKERS });
  assert.equal(render(dir, "--check").code, 1);
  assert.equal(render(dir, "TK-01").code, 0);
  const r = render(dir, "--check");
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /TK-01: up to date/);
});

test("a Target page links its Tracks, including archived ones", () => {
  const dir = project({
    ".dibs/PROJECT.yml":
      "tracks:\n  - id: TK-01\n    what: First\n    status: in-progress\n    file: tracks/TK-01.yml\ntargets:\n  - id: TG-01\n    aim: Ship it\n    status: in-progress\n    tracks: [TK-01, TK-02]\n    plan: plans/TG-01-ship.html\n",
    ".dibs/PROJECT-archive.yml": "tracks:\n  - id: TK-02\n    what: Second\n    status: complete\n    file: tracks/TK-02.yml\n",
    ".dibs/tracks/TK-01.yml": track(""),
    ".dibs/tracks/TK-02.yml": "id: TK-02\nwhat: Second\nstatus: complete\nplan: plans/TK-02-second.html\n",
    ".dibs/plans/src/TG-01.html": "<!-- dibs:tracks -->\n",
  });
  const r = render(dir, "TG-01");
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(dir, ".dibs/plans/TG-01-ship.html"), "utf8");
  assert.match(html, /href="TK-01-example\.html"/);
  assert.match(html, /href="TK-02-second\.html"/);
});

test("an id argument that is not TK-XX or TG-XX is refused", () => {
  const r = render(project(), "TK-1x");
  assert.equal(r.code, 1);
  assert.match(r.err, /not a Track or Target id/);
});
