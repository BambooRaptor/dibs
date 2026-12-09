---
name: dibs-plan
description: Write, render, publish and update DiBS plan pages, the HTML pages with diagrams that explain how a Track or Target will work in technical detail. Use in the DiBS Discuss phase whenever a new Track or Target is planned, in Build when its design changes, and in Sync when it is marked as built.
---

# DiBS plan pages

Every DiBS Track and Target is planned as an HTML page, never as markdown in chat or in a plan file.
The page explains exactly how each feature will work, with diagrams of the real mechanism, so a
developer could build it without asking how it works. The DiBS phases themselves are in `AGENTS.md`.

A page is generated from two files the agent writes:

| File | Holds |
| --- | --- |
| `.dibs/tracks/TK-XX.yml` | Header, files, decisions, steps and status (Targets: their entry in `.dibs/PROJECT.yml`) |
| `.dibs/plans/src/TK-XX.html` | The explanation: at a glance, before and after, how it works, data, risks, testing |

`node .agents/skills/dibs-plan/scripts/render.mjs TK-XX` (or `just plan TK-XX`) combines them with
`assets/shell.html` into `.dibs/plans/<plan key>`, the file that is committed and published. Never
edit a rendered page by hand: edit the YAML or the source and re-render.

## Discuss

1. Research read-only. Ask the questions whose answer changes the design (approach, data model,
   screens, scope) before writing anything, so the page describes one design. Questions that don't
   block it become open decisions on the page.
2. Write the track YAML with `title`, `plan` (`plans/TK-XX-slug.html`), `status: pending`, `files`,
   `decisions` and `steps` (see YAML keys below). Mark human verification steps `checkpoint: true`.
3. Copy `assets/source-example.html` to `.dibs/plans/src/TK-XX.html` and fill it. Keep the markers
   `<!-- dibs:files -->`, `<!-- dibs:decisions -->` and `<!-- dibs:steps -->`; a Target source uses
   `<!-- dibs:tracks -->`. Don't write those sections by hand.
4. Render. If your agent can publish an Artifact (Claude), publish the rendered file as a private
   Artifact and put its link in the YAML `artifact` key, then render again so the page shows it.
   Otherwise give the user the local path to open.
5. The user replies in chat or comments on the page. Revise the YAML or source, re-render and
   republish the same path, so the link never changes.
6. Discuss closes only on an explicit approval in chat. Move answered decisions to decided
   (remove `status: open`), set the track to `in-progress`, re-render, republish, and commit the
   YAML, the source and the rendered page together before Build.

Not in this repo's index yet? Add the Track to `.dibs/PROJECT.yml` in the same commit.

## Build and Sync

- When the design changes during Build (a new field, a different flow, a dropped or added step),
  update the YAML or source, re-render and republish in the same commit as the code.
- In Sync, set step and track statuses in the YAML, note anything built differently in the source,
  re-render and republish. `just plan-check` must pass before the Sync commit.
- When a Track is complete, move its index entry from `.dibs/PROJECT.yml` to
  `.dibs/PROJECT-archive.yml` (same shape). A Target's Tracks table reads both files.
- Small fixes made inline at a checkpoint need no new page, only a re-render if they change the YAML.

## What the source must contain

Keep every section; "None." is a valid answer.

- **At a glance**: what a user, admin or developer notices, 2–5 lines.
- **Before and after**: current behaviour, what changes, and a diagram of the difference.
- **How it works**: one `<article>` per feature with the exact behaviour and edge cases (offline,
  retries, errors, permissions), at least one diagram of the real mechanism, and the key code shapes
  (types, signatures, payloads, config).
- **Data**: collections, fields, env vars, routes and config added or changed, with writer and reader.
- **Risks and rollback**: what could break, how we would notice, how to undo it.
- **Testing**: commands, test files, manual walks, devices.

## Diagrams

- Default to Mermaid in `<pre class="mermaid">`: `flowchart` for data flow, `sequenceDiagram` for
  requests, `stateDiagram-v2` for lifecycles, `erDiagram` for data models. The shell loads one pinned
  Mermaid file from jsDelivr, checked by its integrity hash, and renders them wherever the page is
  opened (Artifact viewer, local file, any host). Offline, the diagram source stays readable. Don't
  load Mermaid yourself.
- Use real names on nodes (paths, functions, collections, fields, routes) and label every arrow with
  what happens (`onSnapshot`, `POST /api/x`, `every 30 s`).
- At most one hand-drawn inline SVG per page, for a comparison where layout carries the meaning
  (usually before and after). Use the shell's classes, listed in `assets/source-example.html`, with
  unique marker ids, `role="img"`, an `aria-label`, and a `<figcaption>` stating the claim.
- Draw what the decision turns on, not the whole system.

## YAML files

Every file below is checked against `scripts/schema.mjs` before a page renders, and `--check`
checks all of them, including Tracks with no page yet. Each mistake is printed with its place, for
example `.dibs/tracks/TK-07.yml:14:7 steps[1].status: "done" must be one of pending, in-progress,
complete`. Unknown keys are warnings, so a project may add its own fields; everything else listed
here is an error. Quote any value that contains `: ` or starts with a special character.

### `.dibs/tracks/TK-XX.yml`

```yaml
id: TK-74                       # required, matches the file name
what: One line, shown as the page heading      # required
status: pending                 # required: pending | in-progress | complete | blocked | abandoned | deferred | wishlist
plan: plans/TK-74-slug.html     # needed to render: output path inside .dibs/plans/
title: Short Page Name          # <title>; keep it stable once published
why: >                          # shown as the page lede; `backticks` become code
  …
how: …
target: TG-01                   # or null for an adhoc Track
artifact: https://claude.ai/…   # published link, once there is one
updated: 2026-11-27             # optional, shown in the header
files:
  - path: app/x.ts
    change: new                 # new | edit | delete
    why: What changes and why
decisions:
  - id: TK-74-D-01
    decision: The question or the decision
    status: open                # only while it needs the user's answer; omit once decided
    recommendation: Required while open
    reason: Why
steps:                          # either steps, or sections (not both)
  - id: ST-01
    description: What is done
    status: pending             # pending | in-progress | complete
    testable: How it is checked
    checkpoint: true            # human verification; true or false
sections:
  - id: S-01
    concern: What this group of steps is about
    status: pending             # same values as the Track
    dependencies: [S-02]
    steps:
      - id: S-01-ST-01          # ...same keys as steps above
```

### `.dibs/PROJECT.yml` and `.dibs/PROJECT-archive.yml`

```yaml
name: "my-app"
description: …
vision: …
decisions:
  - id: D-01
    decision: …
    reason: …
    date: 2026-12-10
targets:
  - id: TG-01
    aim: The north star, shown as the page heading
    reason: Why, shown as the lede
    status: pending
    dependencies: [TG-02]
    tracks: [TK-07, TK-08]
    plan: plans/TG-01-slug.html
    artifact: https://claude.ai/…
tracks:                         # PROJECT.yml: active and pending; the archive: complete ones
  - id: TK-07
    what: …
    status: in-progress
    target: TG-01               # or null
    file: tracks/TK-07.yml
```

A Target's page source uses the `<!-- dibs:tracks -->` marker, which lists its Tracks (archived
ones too) with links to their pages.

## Commands

```bash
node .agents/skills/dibs-plan/scripts/render.mjs TK-74       # one page (or just plan TK-74)
node .agents/skills/dibs-plan/scripts/render.mjs --all       # every page with a source
node .agents/skills/dibs-plan/scripts/render.mjs --check     # check every file; exit 1 on a problem or a stale page
```

Needs Node 20 or newer and nothing else: the YAML parser ships in `scripts/vendor/yaml.mjs`. It
exits 1 with the reason for a schema problem, a missing marker, source file, track file or `plan`
key, or a `plan` path outside `.dibs/plans/`.

Reference: the DiBS repo ships filled examples, `.dibs/plans/src/TK-01.html` and `TK-02.html`, and
their rendered pages.
