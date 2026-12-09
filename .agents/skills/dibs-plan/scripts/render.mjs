#!/usr/bin/env node
// Renders DiBS plan pages: track YAML + hand-written source + shell → .dibs/plans/<plan>.html
//
//   node render.mjs TK-74            render one page (TK-XX or TG-XX)
//   node render.mjs --all            render every page that has a source file
//   node render.mjs --check [IDs]    check every .dibs file, then list pages that differ from a fresh render
//
// Sources live in .dibs/plans/src/<ID>.html and must contain the markers for the generated
// sections: <!-- dibs:files -->, <!-- dibs:decisions -->, <!-- dibs:steps --> for a Track,
// <!-- dibs:tracks --> for a Target. Output is deterministic, so --check is stable.
//
// Every YAML file is checked against schema.mjs first; mistakes are printed as file:line:col.
// YAML is parsed by the bundled vendor/yaml.mjs, so no project needs an npm install.

const [major] = process.versions.node.split(".").map(Number);
if (major < 20) {
  console.error(`dibs-plan: needs Node 20 or newer (this is ${process.versions.node})`);
  process.exit(1);
}

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { LineCounter, parseDocument } from "./vendor/yaml.mjs";
import { check, format } from "./schema.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const SHELL = join(here, "..", "assets", "shell.html");

function fail(msg) {
  console.error(`dibs-plan: ${msg}`);
  process.exit(1);
}

function findRoot(start) {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, ".dibs", "PROJECT.yml"))) return dir;
    const up = dirname(dir);
    if (up === dir) fail("no .dibs/PROJECT.yml found above " + start);
    dir = up;
  }
}

const root = findRoot(process.cwd());
const dibs = join(root, ".dibs");
const plansDir = resolve(dibs, "plans");
const rel = (p) => relative(root, p);

// ── Reading and checking YAML ────────────────────────────────────────────────────────────────
// Problems are collected across files so one run reports all of them, then printed together.
const problems = [];
const cache = new Map();

function load(path, kind) {
  if (cache.has(path)) return cache.get(path);
  const file = rel(path);
  const lineCounter = new LineCounter();
  const doc = parseDocument(readFileSync(path, "utf8"), { lineCounter, prettyErrors: false });
  let data = null;
  if (doc.errors.length) {
    for (const e of doc.errors) {
      const pos = lineCounter.linePos(e.pos?.[0] ?? 0);
      // The parser's message ends with a code excerpt; the first line is the useful part.
      problems.push({ file, line: pos.line, col: pos.col, path: "(syntax)", message: e.message.split("\n")[0].replace(/ at line \d+, column \d+:?$/, ""), level: "error" });
    }
  } else {
    const found = check(doc, lineCounter, kind, file);
    problems.push(...found);
    if (!found.some((p) => p.level === "error")) data = doc.toJS() ?? {};
  }
  cache.set(path, data);
  return data;
}

// Prints collected problems; exits 1 if any is an error.
function report() {
  for (const p of problems.splice(0)) console.error(format(p));
}
function reportAndStop() {
  const errors = problems.some((p) => p.level === "error");
  report();
  if (errors) process.exit(1);
}

// ── HTML pieces ──────────────────────────────────────────────────────────────────────────────
const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// Plain YAML text → HTML: escaped, `backticks` become <code>, whitespace collapsed.
const inline = (s) => esc(String(s ?? "").replace(/\s+/g, " ").trim()).replace(/`([^`]+)`/g, "<code>$1</code>");

const STATUSES = new Set(["pending", "in-progress", "complete", "blocked", "abandoned", "deferred", "wishlist"]);
const chipStatus = (s) => (STATUSES.has(s) ? `status-${s}` : "status-pending");

function header({ id, level, status, heading, lede, meta }) {
  const rows = meta
    .filter(([, v]) => v)
    .map(([k, v]) => `    <div><dt>${esc(k)}</dt><dd>${v}</dd></div>`)
    .join("\n");
  return `<header class="head">
  <div class="chips">
    <span class="chip id">${esc(id)}</span>
    <span class="chip">${esc(level)}</span>
    <span class="chip ${chipStatus(status)}">${esc(status || "pending")}</span>
  </div>
  <h1>${inline(heading)}</h1>
  <p class="lede">${inline(lede)}</p>
  <dl class="meta">
${rows}
  </dl>
</header>`;
}

function filesSection(files) {
  files = files ?? [];
  if (!files.length) return `<section id="files">\n  <h2>Files</h2>\n  <p>None.</p>\n</section>`;
  const rows = files
    .map((f) => {
      const kind = ["new", "edit", "delete"].includes(f.change) ? f.change : "edit";
      return `        <tr><td class="path">${esc(f.path)}</td><td><span class="kind ${kind}">${esc(f.change || "edit")}</span></td><td>${inline(f.why)}</td></tr>`;
    })
    .join("\n");
  return `<section id="files">
  <h2>Files</h2>
  <div class="table-box">
    <table>
      <thead><tr><th>Path</th><th>Change</th><th>What and why</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
  </div>
</section>`;
}

function decisionsSection(decisions) {
  decisions = decisions ?? [];
  if (!decisions.length) return `<section id="decisions">\n  <h2>Decisions</h2>\n  <p>None.</p>\n</section>`;
  // Open decisions first: they are what the reader has to act on.
  const sorted = [...decisions].sort((a, b) => (b.status === "open") - (a.status === "open"));
  const cards = sorted
    .map((d) => {
      const open = d.status === "open";
      const why = open
        ? [d.recommendation && `Recommendation: ${d.recommendation}`, d.reason].filter(Boolean).join(" ")
        : d.reason;
      return `    <div class="decision${open ? " open" : ""}">
      <span class="did">${esc(d.id)} · ${open ? "needs your answer" : "decided"}</span>
      <strong>${inline(d.decision)}</strong>
      <span class="why">${inline(why)}</span>
    </div>`;
    })
    .join("\n");
  return `<section id="decisions">\n  <h2>Decisions</h2>\n  <div class="decisions">\n${cards}\n  </div>\n</section>`;
}

function stepItems(steps) {
  return (steps ?? [])
    .map((s) => {
      const cls = [s.checkpoint && "checkpoint", s.status === "complete" && "done"].filter(Boolean).join(" ");
      const text = s.checkpoint ? `<strong>Checkpoint:</strong> ${inline(s.description)}` : inline(s.description);
      const test = s.testable ? `<span class="test">${s.checkpoint ? "You check" : "Check"}: ${inline(s.testable)}</span>` : "";
      return `    <li${cls ? ` class="${cls}"` : ""}><span class="sid">${esc(s.id)}</span><span>${text}</span>${test}</li>`;
    })
    .join("\n");
}

function stepsSection(track) {
  const intro = `  <p>Amber steps are checkpoints: work stops there until you have checked the result.</p>`;
  let body;
  if (track.sections?.length) {
    body = track.sections
      .map(
        (sec) => `  <div class="steps-group">
    <h3>${esc(sec.id)} · ${inline(sec.concern)} <span class="chip ${chipStatus(sec.status)}">${esc(sec.status || "pending")}</span></h3>
  <ol class="steps">
${stepItems(sec.steps)}
  </ol>
  </div>`
      )
      .join("\n");
  } else if (track.steps?.length) {
    body = `  <ol class="steps">\n${stepItems(track.steps)}\n  </ol>`;
  } else {
    return `<section id="steps">\n  <h2>Steps</h2>\n  <p>None yet.</p>\n</section>`;
  }
  return `<section id="steps">\n  <h2>Steps</h2>\n${intro}\n${body}\n</section>`;
}

function tracksSection(target, project) {
  const index = new Map((project.tracks ?? []).map((t) => [t.id, t]));
  const rows = (target.tracks ?? [])
    .map((id) => {
      const t = index.get(id) || { id };
      let plan = "";
      const file = t.file && join(dibs, t.file);
      if (file && existsSync(file)) {
        const y = load(file, "track");
        // Link relative to the Target page's own folder, so pages in subfolders still link.
        if (y?.plan) plan = `<a href="${esc(relative(dirname(target.plan), y.plan))}">plan page</a>`;
      }
      return `        <tr><td class="path">${esc(id)}</td><td>${inline(t.what)}</td><td><span class="chip ${chipStatus(t.status)}">${esc(t.status || "pending")}</span></td><td>${plan}</td></tr>`;
    })
    .join("\n");
  return `<section id="tracks">
  <h2>Tracks</h2>
  <div class="table-box">
    <table>
      <thead><tr><th>Track</th><th>What</th><th>Status</th><th>Plan</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
  </div>
</section>`;
}

function nav(body) {
  const links = [...body.matchAll(/<section id="([^"]+)">\s*<h2>([\s\S]*?)<\/h2>/g)].map(
    ([, id, h]) => `<a href="#${id}">${h.replace(/<[^>]+>/g, "").trim()}</a>`
  );
  return `<nav class="toc" aria-label="Sections">\n  ${links.join("")}\n</nav>`;
}

function fill(src, markers, srcPath) {
  let out = src;
  for (const [name, html] of Object.entries(markers)) {
    const tag = `<!-- dibs:${name} -->`;
    if (!out.includes(tag)) fail(`${rel(srcPath)} is missing the marker ${tag}`);
    out = out.replace(tag, () => html);
  }
  return out;
}

// ── Building one page ────────────────────────────────────────────────────────────────────────
function loadProject() {
  const project = load(join(dibs, "PROJECT.yml"), "project");
  // Complete Tracks live in PROJECT-archive.yml; a Target's table still lists them.
  const archivePath = join(dibs, "PROJECT-archive.yml");
  const archive = existsSync(archivePath) ? load(archivePath, "archive") : null;
  reportAndStop();
  return { ...project, tracks: [...(project.tracks ?? []), ...(archive?.tracks ?? [])] };
}

// The output path must stay inside .dibs/plans/, whatever the YAML says.
function outputPath(plan, id) {
  const out = resolve(dibs, plan);
  if (!out.startsWith(plansDir + sep)) fail(`${id}: plan path ${plan} is outside .dibs/plans/`);
  return out;
}

function build(id) {
  const srcPath = join(dibs, "plans", "src", `${id}.html`);
  if (!existsSync(srcPath)) fail(`no source file ${rel(srcPath)}`);
  const src = readFileSync(srcPath, "utf8").trim();
  const project = loadProject();
  let rec, head, markers;

  if (id.startsWith("TG-")) {
    rec = (project.targets ?? []).find((t) => t.id === id);
    if (!rec) fail(`${id} is not in .dibs/PROJECT.yml targets`);
    if (!rec.plan) fail(`${id} has no \`plan\` key (e.g. plan: plans/${id}-slug.html)`);
    head = header({
      id, level: "Target", status: rec.status, heading: rec.aim, lede: rec.reason,
      meta: [
        ["Tracks", esc((rec.tracks ?? []).join(", "))],
        ["Plan file", esc(`.dibs/${rec.plan}`)],
        ["Link", rec.artifact && `<a href="${esc(rec.artifact)}">${esc(rec.artifact)}</a>`],
        ["Updated", esc(rec.updated)],
      ],
    });
    markers = { tracks: tracksSection(rec, project) };
    reportAndStop();
  } else {
    const trackFile = join(dibs, "tracks", `${id}.yml`);
    if (!existsSync(trackFile)) fail(`no track file ${rel(trackFile)}`);
    rec = load(trackFile, "track");
    reportAndStop();
    if (rec.id !== id) fail(`${rel(trackFile)} has id ${rec.id}, expected ${id}`);
    head = header({
      id, level: rec.target ? `Track under ${rec.target}` : "Adhoc track", status: rec.status,
      heading: rec.what, lede: rec.why,
      meta: [
        ["Target", esc(rec.target || "none")],
        ["Plan file", esc(`.dibs/${rec.plan}`)],
        ["Track file", esc(`.dibs/tracks/${id}.yml`)],
        ["Link", rec.artifact && `<a href="${esc(rec.artifact)}">${esc(rec.artifact)}</a>`],
        ["Updated", esc(rec.updated)],
      ],
    });
    markers = { files: filesSection(rec.files), decisions: decisionsSection(rec.decisions), steps: stepsSection(rec) };
  }

  const body = fill(src, markers, srcPath);
  const shell = readFileSync(SHELL, "utf8");
  // Replacement functions, not strings: a `$` in a title or body must stay literal.
  const html = shell
    .replace("{{title}}", () => esc(rec.title || id))
    .replace("{{body}}", () => `${head}\n\n${nav(body)}\n\n${body}`);
  return { out: outputPath(rec.plan, id), html };
}

function sourceIds() {
  const dir = join(dibs, "plans", "src");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^(TK|TG)-\d+\.html$/.test(f)).map((f) => f.replace(/\.html$/, "")).sort();
}

// --check looks at every .dibs file, including Tracks that have no plan page yet.
function checkAllFiles() {
  loadProject();
  const dir = join(dibs, "tracks");
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".yml")).sort()) load(join(dir, f), "track");
  }
  const errors = problems.some((p) => p.level === "error");
  report();
  return errors;
}

// ── Main ─────────────────────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const check_ = args.includes("--check");
let ids = args.filter((a) => !a.startsWith("--"));
const bad = ids.find((id) => !/^(TK|TG)-\d+$/.test(id));
if (bad) fail(`${bad} is not a Track or Target id (TK-07, TG-01)`);
if (args.includes("--all") || (check_ && !ids.length)) ids = sourceIds();

let failed = check_ ? checkAllFiles() : false;
if (!ids.length) {
  if (args.includes("--all") || check_) {
    console.log("No plan sources yet in .dibs/plans/src/");
    process.exit(failed ? 1 : 0);
  }
  fail("usage: render.mjs <TK-XX|TG-XX> | --all | --check [IDs]");
}

for (const id of ids) {
  const { out, html } = build(id);
  const current = existsSync(out) ? readFileSync(out, "utf8") : null;
  if (current === html) {
    console.log(`${id}: up to date  ${rel(out)}`);
  } else if (check_) {
    failed = true;
    console.log(`${id}: STALE  ${rel(out)}  (run: just plan ${id})`);
  } else {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, html);
    console.log(`${id}: written  ${rel(out)}`);
  }
}
if (failed) process.exit(1);
