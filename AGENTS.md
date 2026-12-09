# `.docs/` — Living Codebase Map

> Always check `.docs/` first to understand the codebase before discussing or building.

The `.docs/` directory holds a living map of the codebase — directory structure, component hierarchy, data flow, API routes, and key technical decisions. It is the single source of truth for codebase architecture knowledge.

**How to use:**
- **Agent**: Read `.docs/CODEBASE.md` at the start of a conversation to load the big picture. It is a short index; read an area file it lists (`directory.md`, `api.md`, `data.md`, …) only when the work touches that area
- **Agent**: Update the matching `.docs/` area file when adding new directories, routes, providers, or changing architecture; keep `CODEBASE.md` itself to the overview, key decisions and the area table
- **Human**: Review `.docs/` to understand the project structure without reading every file

**Rules:**
- Keep `.docs/` up to date as the codebase evolves
- Add new files to `.docs/` when creating new major modules
- Reference `.docs/` in place of inline architectural explanations

---

# DiBS Workflow

DiBS is the development workflow for this project: **Di**scuss → **B**uild → **S**ync.

It replaces ceremony-heavy planning frameworks. Simple changes stay simple. Ambitious changes get the structure they need. Agent identifies which is which — the user just describes what they want.

---

## The Hierarchy

Documentation is organized into three levels. Agent assigns the level automatically based on the request.

| Level                | What it is                                                  | Required?                                          |
| -------------------- | ----------------------------------------------------------- | -------------------------------------------------- |
| **Target** (`TG-XX`) | Abstract north star grouping related Tracks                 | No — only for ambitious multi-track goals          |
| **Track** (`TK-XX`)  | What we're building and how                                 | Always                                             |
| **Section** (`S-XX`) | Grouping of steps by concern within a Track                 | Only when a Track has clear separation of concerns |
| **Step** (`ST-XX`)   | Discrete, testable action, or human verification checkpoint | Always                                             |

**Adhoc changes** are standalone Tracks with no Target. This is the default for most requests.

---

## DO NOT SKIP: When starting a conversation load the main project context ('./.dibs/PROJECT.yml') into Agent's memory before discussing the request. This ensures Agent can reference existing Targets, Tracks, and decisions to maintain consistency and avoid duplication. `PROJECT.yml` lists only active and pending Tracks; complete ones are in `.dibs/PROJECT-archive.yml`, which is not loaded up front — read or grep it only when an old Track is referenced or a new request may repeat finished work.

## DO NOT SKIP: Document the plan in `.dibs/` files before moving to Build. This ensures the plan is preserved and can be referred back to during Build, and that decisions are recorded for future reference.

## DO NOT SKIP: Every Track and Target is planned as an HTML plan page with diagrams, generated from its YAML and a source file, published as a private Artifact and saved in `.dibs/plans/`. Never propose a plan as markdown in chat or in a plan file. How to write, render and publish the page is in the **dibs-plan** skill: `.agents/skills/dibs-plan/SKILL.md` (Claude Code loads it through `.claude/skills/dibs-plan`; agents without skill support read the file directly).

## Phase 1: Discuss

**Does not use plan mode.** Plan mode only allows writing its markdown plan file, so it cannot produce the HTML plan page. Discuss is read-only for source code: no app files are edited until the plan is approved.

1. Agent reads the request and **self-identifies** the hierarchy level:
   - Simple/adhoc → propose a standalone Track + Steps
   - Ambitious/multi-part → propose a Target (new or existing) + Tracks under it
2. Agent spawns agents to gather information needed to analyse data flow requirements, files to be touched, and surfaces any ambiguities or architectural decisions, and exposes any underlying assumptions (e.g. "Which files are affected by this change?"). This step is recursive — if new questions arise during planning, Agent can spawn more agents to resolve them before finalizing the plan.
3. **Blocking questions first.** Questions whose answer changes the design (approach, data model, screens, scope) are asked with `AskUserQuestion` before the page is written, so the page describes one design. Non-blocking questions go on the page as open decisions marked "needs your answer", each with a recommendation.
4. **Write the plan page** with the dibs-plan skill: the track YAML (files, decisions, steps) and `.dibs/plans/src/TK-XX.html` (the explanation and Mermaid diagrams), rendered with `just plan TK-XX`. The bar: a developer could build the Track from the page without asking how it works.
5. IMPORTANT: Mark checkpoints for human verification during Build (`checkpoint: true` on the step)
6. **Publish and review.** Publish the rendered page as a private Artifact and give the user the link. The user replies in chat or comments on the page. Each revision re-renders and republishes the same path, so the link never changes.
7. **Discuss closes only on an explicit approval in chat** ("approved", "go ahead", or the approve button). A comment, emoji or silence is not approval. Open decisions are answered and moved to decided on the page before approval.
8. DO NOT SKIP: After approval, set the track to `in-progress`, add the `PROJECT.yml` entry, re-render, and commit the YAML, the source and the rendered page together before moving to Build. This ensures the plan is preserved and can be referred back to during Build, and that decisions are recorded for future reference.

Existing markdown plans in `.dibs/plans/` stay as they are; they are not converted.

---

## Phase 2: Build

**Before writing any code**, Agent first checks `.dibs/PROJECT.yml` for active Tracks:

- If **active Tracks exist** → present them and ask the user which one to work on
- If **no Tracks exist** → switch to Discuss and ask the user what they'd like to work on

Once a Track is selected, Agent reads its plan page (the track YAML's `plan` key) and runs the context gate:

> "Did Discuss provide enough clarity — ambiguities resolved, architectural patterns agreed on — to proceed confidently?"

- If **yes** → present all steps upfront, then execute autonomously until each checkpoint
- If **no** → surface the gaps first, resolve them, then proceed

**At checkpoints**, execution pauses for human verification.

**If the design changes during Build** (a new field, a different flow, a dropped or added step), update the YAML or source, re-render (`just plan TK-XX`) and republish to the same link in the same commit as the code, so the page always describes what is being built.

**If fixes or changes are needed during verification**, a mini DiBS cycle runs inline:

1. Discuss the fix (briefly in chat; small fixes need no plan page, but update the page if the fix changes the design it describes)
2. Build the fix
3. Sync the fix (update statuses, commit)

Then resume the parent Build.

---

## Phase 3: Sync

After a full Discuss + Build cycle closes:

1. **Update `.dibs/PROJECT.yml`** — mark Track/Target statuses, add any project-level decisions reached during Build. Move a complete Track's entry to `.dibs/PROJECT-archive.yml` (same shape)
2. **Update `.dibs/tracks/TK-XX.yml`** — mark step/section statuses, capture track-level decisions
3. **Update the plan page** — note anything built differently in the source, re-render, republish to the same link; `just plan-check` must pass
4. **Update `CHANGELOG.md`** — summarize what changed and why
5. **Add inline comments** where logic is non-obvious (only where genuinely needed)
6. **Commit** with conventional commits (`feat:`, `fix:`, `docs:`, `refactor:`, etc.) with a clear message referencing the Track/Target ID (e.g. `feat(TK-03): add divisional planetary table`) and a detailed description in the commit body if needed. NEVER RUN `git commit -a` — always stage specific files to ensure only intended changes are committed. If the change is large, consider breaking it into multiple commits for clarity, each with a focused scope and clear message. If files unrelated to the change at hand are also present, review them carefully and decide whether to include them in the commit or leave them for a separate commit, or ask the user for guidance if unsure.
7. **Push** to GitHub (`.dibs/` is committed alongside code)
8. **Update Agent memory** with decisions or context worth preserving across sessions

---

## .dibs File Structure

### `.dibs/PROJECT.yml`

```yaml
name: string
description: string
vision: string

decisions:
  - id: D-01
    decision: string
    reason: string
    date: YYYY-MM-DD

targets:
  - id: TG-01
    aim: string
    reason: string
    status: pending | in-progress | complete | blocked | abandoned | deferred | wishlist
    dependencies: [TG-XX] # other Targets this depends on
    tracks: [TK-XX, TK-XX]
    plan: plans/TG-01-slug.html # HTML plan page, relative to .dibs/
    artifact: https://claude.ai/artifact/… # published link of the same page

tracks: # index of active and pending Tracks - adhoc and under Targets; complete ones move to PROJECT-archive.yml
  - id: TK-01
    what: string
    status: pending | in-progress | complete | blocked | abandoned | deferred | wishlist
    target: TG-XX | null
    file: tracks/TK-01.yml
```

### `.dibs/tracks/TK-XX.yml`

```yaml
id: TK-01
what: string
why: string
how: string
status: pending | in-progress | complete | blocked | abandoned | deferred | wishlist
target: TG-XX | null
title: Short Page Name # page <title>, stable once published
plan: plans/TK-01-slug.html # rendered plan page, relative to .dibs/ (source: plans/src/TK-01.html)
artifact: https://claude.ai/artifact/… # published link of the same page

files: # rendered as the plan page's Files table
  - path: string
    change: new | edit | delete
    why: string

decisions:
  - id: TK-01-D-01
    decision: string
    reason: string
    status: open # only while it needs the user's answer
    recommendation: string # for open decisions

# Use sections when the Track has clear separation of concerns
sections:
  - id: S-01
    concern: string
    status: pending | in-progress | complete | blocked | abandoned | deferred | wishlist
    dependencies: [S-XX] # other Sections in this Track this depends on
    steps:
      - id: S-01-ST-01
        description: string
        status: pending | in-progress | complete
        testable: string # how to verify this step is done
        checkpoint: true # human verification step (optional)

# Use steps directly when the Track is simple (no sections needed)
steps:
  - id: ST-01
    description: string
    status: pending | in-progress | complete
    testable: string
    checkpoint: true # optional
```

---

## ID Reference

| Type              | Format                   | Example      |
| ----------------- | ------------------------ | ------------ |
| Target            | `TG-XX`                  | `TG-01`      |
| Track             | `TK-XX`                  | `TK-03`      |
| Section           | `S-XX` (scoped to Track) | `S-02`       |
| Step (in section) | `ST-XX`                  | `S-02-ST-01` |
| Step (no section) | `ST-XX`                  | `ST-04`      |
| Project decision  | `D-XX`                   | `D-01`       |
| Track decision    | `TK-XX-D-XX`             | `TK-03-D-02` |
