#!/usr/bin/env node
// Renders DiBS plan pages: track YAML + hand-written source + shell → .dibs/plans/<plan>.html
//
//   node render.mjs TK-74            render one page (TK-XX or TG-XX)
//   node render.mjs --all            render every page that has a source file
//   node render.mjs --check [IDs]    exit 1 and list pages that differ from a fresh render
//
// Sources live in .dibs/plans/src/<ID>.html and must contain the markers for the generated
// sections: <!-- dibs:files -->, <!-- dibs:decisions -->, <!-- dibs:steps --> for a Track,
// <!-- dibs:tracks --> for a Target. Output is deterministic, so --check is stable.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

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

// Uses the project's yaml or js-yaml package, so the skill has no install step of its own.
function loadYamlParser() {
  const req = createRequire(join(root, "package.json"));
  try { return req("yaml").parse; } catch {}
  try { return req("js-yaml").load; } catch {}
  fail("needs the `yaml` (or `js-yaml`) npm package in this project: npm i -D yaml");
}
const parseYaml = loadYamlParser();
const readYaml = (p) => parseYaml(readFileSync(p, "utf8"));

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

function filesSection(files = []) {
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

function decisionsSection(decisions = []) {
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

function stepItems(steps = []) {
  return steps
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
  } else {
    body = `  <ol class="steps">\n${stepItems(track.steps)}\n  </ol>`;
  }
  return `<section id="steps">\n  <h2>Steps</h2>\n${intro}\n${body}\n</section>`;
}

function tracksSection(target, project) {
  const index = new Map((project.tracks || []).map((t) => [t.id, t]));
  const rows = (target.tracks || [])
    .map((id) => {
      const t = index.get(id) || { id };
      let plan = "";
      const file = t.file && join(dibs, t.file);
      if (file && existsSync(file)) {
        const y = readYaml(file);
        if (y.plan) plan = `<a href="${esc(relative("plans", y.plan))}">plan page</a>`;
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
    if (!out.includes(tag)) fail(`${relative(root, srcPath)} is missing the marker ${tag}`);
    out = out.replace(tag, html);
  }
  return out;
}

function build(id) {
  const srcPath = join(dibs, "plans", "src", `${id}.html`);
  if (!existsSync(srcPath)) fail(`no source file ${relative(root, srcPath)}`);
  const src = readFileSync(srcPath, "utf8").trim();
  const project = readYaml(join(dibs, "PROJECT.yml"));
  // Complete Tracks live in PROJECT-archive.yml; a Target's table still lists them.
  const archive = join(dibs, "PROJECT-archive.yml");
  if (existsSync(archive)) project.tracks = [...(project.tracks || []), ...(readYaml(archive).tracks || [])];
  let rec, head, markers, trackFile;

  if (id.startsWith("TG-")) {
    rec = (project.targets || []).find((t) => t.id === id);
    if (!rec) fail(`${id} is not in .dibs/PROJECT.yml targets`);
    head = header({
      id, level: "Target", status: rec.status, heading: rec.aim, lede: rec.reason,
      meta: [
        ["Tracks", esc((rec.tracks || []).join(", "))],
        ["Plan file", esc(`.dibs/${rec.plan}`)],
        ["Link", rec.artifact && `<a href="${esc(rec.artifact)}">${esc(rec.artifact)}</a>`],
        ["Updated", esc(rec.updated)],
      ],
    });
    markers = { tracks: tracksSection(rec, project) };
  } else {
    trackFile = join(dibs, "tracks", `${id}.yml`);
    if (!existsSync(trackFile)) fail(`no track file ${relative(root, trackFile)}`);
    rec = readYaml(trackFile);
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
  if (!rec.plan) fail(`${id} has no \`plan\` key (e.g. plan: plans/${id}-slug.html)`);

  const body = fill(src, markers, srcPath);
  const shell = readFileSync(SHELL, "utf8");
  const html = shell
    .replace("{{title}}", esc(rec.title || id))
    .replace("{{body}}", () => `${head}\n\n${nav(body)}\n\n${body}`);
  return { out: join(dibs, rec.plan), html };
}

function sourceIds() {
  const dir = join(dibs, "plans", "src");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => /^(TK|TG)-\d+\.html$/.test(f)).map((f) => f.replace(/\.html$/, "")).sort();
}

const args = process.argv.slice(2);
const check = args.includes("--check");
let ids = args.filter((a) => !a.startsWith("--"));
if (args.includes("--all") || (check && !ids.length)) ids = sourceIds();
if (!ids.length) fail("usage: render.mjs <TK-XX|TG-XX> | --all | --check [IDs]");

let stale = 0;
for (const id of ids) {
  const { out, html } = build(id);
  const current = existsSync(out) ? readFileSync(out, "utf8") : null;
  const rel = relative(root, out);
  if (current === html) {
    console.log(`${id}: up to date  ${rel}`);
  } else if (check) {
    stale++;
    console.log(`${id}: STALE  ${rel}  (run: just plan ${id})`);
  } else {
    writeFileSync(out, html);
    console.log(`${id}: written  ${rel}`);
  }
}
if (stale) process.exit(1);
