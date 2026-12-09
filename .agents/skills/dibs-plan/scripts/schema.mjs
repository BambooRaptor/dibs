// The shape of DiBS files, and a checker that reports every mistake with its file, line and key.
//
//   check(doc, lineCounter, kind, file) → Problem[]
//   kind: "track" | "project" | "archive"
//   Problem: { file, line, col, path, message, level: "error" | "warning" }
//
// It walks the parsed YAML nodes rather than plain objects, so every problem points at a line.
// Unknown keys are warnings: a project may add its own fields. Everything else is an error.

import { isMap, isScalar, isSeq } from "./vendor/yaml.mjs";

export const STATUS = ["pending", "in-progress", "complete", "blocked", "abandoned", "deferred", "wishlist"];
export const STEP_STATUS = ["pending", "in-progress", "complete"];
export const CHANGE = ["new", "edit", "delete"];

// ── Rule builders ────────────────────────────────────────────────────────────────────────────
const text = { kind: "text" };
const bool = { kind: "bool" };
const oneOf = (values) => ({ kind: "enum", values });
const pattern = (re, example) => ({ kind: "pattern", re, example });
const nullable = (rule) => ({ ...rule, nullable: true });
const list = (item) => ({ kind: "list", item });
const map = (required, optional = {}, extra) => ({ kind: "map", required, optional, extra });

const date = pattern(/^\d{4}-\d{2}-\d{2}$/, "2026-12-10");
// A plan page lives under .dibs/plans/; no `..` segments, so it can never be written elsewhere.
const planPath = pattern(/^plans\/(?!(?:.*\/)?\.\.?(?:\/|$))[A-Za-z0-9._/-]+\.html$/, "plans/TK-07-csv-export.html");

const step = map(
  { id: pattern(/^(?:S-\d+-)?ST-\d+$/, "ST-01 or S-02-ST-01"), description: text, status: oneOf(STEP_STATUS) },
  { testable: text, checkpoint: bool }
);

const decisionOfTrack = map(
  { id: pattern(/^(?:TK|TG)-\d+-D-\d+$/, "TK-07-D-01"), decision: text },
  { reason: text, status: oneOf(["open"]), recommendation: text, date },
  (node, value, report) => {
    if (value.status === "open" && !value.recommendation) report(node, "an open decision needs a recommendation");
  }
);

const track = map(
  { id: pattern(/^TK-\d+$/, "TK-07"), what: text, status: oneOf(STATUS) },
  {
    // `plan` is required only to render a page; older Tracks from before plan pages have none.
    plan: planPath, title: text, why: text, how: text, artifact: text, updated: date,
    target: nullable(pattern(/^TG-\d+$/, "TG-01")),
    files: list(map({ path: text, change: oneOf(CHANGE), why: text })),
    decisions: list(decisionOfTrack),
    steps: list(step),
    sections: list(map(
      { id: pattern(/^S-\d+$/, "S-02"), concern: text, steps: list(step) },
      { status: oneOf(STATUS), dependencies: list(pattern(/^S-\d+$/, "S-01")) }
    )),
  },
  (node, value, report) => {
    if (value.steps != null && value.sections != null) report(node, "use either steps or sections, not both");
  }
);

const trackEntry = map(
  { id: pattern(/^TK-\d+$/, "TK-07"), what: text, status: oneOf(STATUS), file: pattern(/^tracks\/TK-\d+\.yml$/, "tracks/TK-07.yml") },
  { target: nullable(pattern(/^TG-\d+$/, "TG-01")) }
);

const target = map(
  { id: pattern(/^TG-\d+$/, "TG-01"), aim: text, status: oneOf(STATUS) },
  {
    reason: text, plan: planPath, artifact: text, updated: date, title: text,
    dependencies: list(pattern(/^TG-\d+$/, "TG-01")), tracks: list(pattern(/^TK-\d+$/, "TK-07")),
  }
);

const project = map(
  {},
  {
    name: text, description: text, vision: text,
    decisions: list(map({ id: pattern(/^D-\d+$/, "D-01"), decision: text }, { reason: text, date })),
    targets: list(target),
    tracks: list(trackEntry),
  }
);

const archive = map({}, { tracks: list(trackEntry), targets: list(target) });

export const RULES = { track, project, archive };

// ── Checker ──────────────────────────────────────────────────────────────────────────────────
const describe = (rule) =>
  rule.kind === "enum" ? `one of ${rule.values.join(", ")}`
  : rule.kind === "pattern" ? `like ${rule.example}`
  : rule.kind === "bool" ? "true or false"
  : rule.kind === "list" ? "a list"
  : rule.kind === "map" ? "a set of keys"
  : "text";

const show = (v) => (typeof v === "string" ? JSON.stringify(v) : String(v));

export function check(doc, lineCounter, kind, file) {
  const problems = [];
  const at = (node) => {
    const offset = node?.range?.[0] ?? 0;
    const { line, col } = lineCounter.linePos(offset);
    return { line, col };
  };
  const push = (node, path, message, level = "error") =>
    problems.push({ file, ...at(node), path: path || "(file)", message, level });

  function walk(node, rule, path) {
    const empty = node == null || (isScalar(node) && node.value == null);
    if (empty) {
      // A key written with no value (`steps:`) is an empty list, not a crash.
      if (rule.kind === "list" || rule.nullable) return;
      return push(node, path, `must be ${describe(rule)}, got nothing`);
    }
    switch (rule.kind) {
      case "map": {
        if (!isMap(node)) return push(node, path, "must be a set of keys");
        const seen = new Map();
        for (const pair of node.items) {
          const key = isScalar(pair.key) ? String(pair.key.value) : String(pair.key);
          seen.set(key, pair);
        }
        for (const [key, sub] of Object.entries(rule.required)) {
          const pair = seen.get(key);
          if (!pair) push(node, path, `missing required key "${key}"`);
          else walk(pair.value, sub, join(path, key));
        }
        for (const [key, pair] of seen) {
          if (key in rule.required) continue;
          if (key in rule.optional) walk(pair.value, rule.optional[key], join(path, key));
          else push(pair.key, join(path, key), "unknown key (kept, but nothing reads it)", "warning");
        }
        if (rule.extra) rule.extra(node, node.toJSON(), (n, message) => push(n, path, message));
        return;
      }
      case "list":
        if (!isSeq(node)) return push(node, path, "must be a list (one `- ` item per line)");
        node.items.forEach((item, i) => walk(item, rule.item, `${path}[${i}]`));
        return;
      case "text":
        if (!isScalar(node) || typeof node.value !== "string")
          return push(node, path, `must be text, got ${isScalar(node) ? show(node.value) : "a list or set of keys"} (wrap it in quotes)`);
        return;
      case "bool":
        if (!isScalar(node) || typeof node.value !== "boolean") return push(node, path, `must be true or false, got ${show(node.value)}`);
        return;
      case "enum":
        if (!isScalar(node) || !rule.values.includes(node.value))
          return push(node, path, `${show(node?.value)} must be one of ${rule.values.join(", ")}`);
        return;
      case "pattern":
        if (!isScalar(node) || typeof node.value !== "string" || !rule.re.test(node.value))
          return push(node, path, `${show(node?.value)} must look like ${rule.example}`);
        return;
    }
  }

  walk(doc.contents, RULES[kind], "");
  return problems;
}

const join = (path, key) => (path ? `${path}.${key}` : key);

export const format = (p) => `${p.file}:${p.line}:${p.col} ${p.path}: ${p.level === "warning" ? "warning: " : ""}${p.message}`;
