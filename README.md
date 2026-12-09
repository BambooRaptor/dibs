# DiBS

**Discuss → Build → Sync.** A lightweight development workflow for coding agents (Claude Code,
Codex, Cursor, anything that reads `AGENTS.md`), where every plan is an HTML page with real
diagrams and every decision is written down next to the code.

DiBS replaces ceremony-heavy planning frameworks. Simple changes stay simple. Ambitious changes get
the structure they need. The agent decides which is which; you just describe what you want.

```mermaid
flowchart LR
  D["Discuss<br/>research, ask, write plan page"] -->|"you approve in chat"| B["Build<br/>steps run until a checkpoint"]
  B -->|"you verify at checkpoints"| B
  B --> S["Sync<br/>statuses, changelog, commit, push"]
  S -.->|next request| D
```

## Why

- **Plans you can actually review.** The agent never proposes a plan as a wall of markdown in chat.
  It writes a page with before/after diagrams, sequence diagrams of the real mechanism, the exact
  files it will touch, open decisions with recommendations, and numbered steps.
- **Checkpoints, not babysitting.** Steps run on their own; work stops only at steps marked as
  human checkpoints.
- **Memory that outlives the chat.** Targets, Tracks, steps and decisions live in `.dibs/` as YAML,
  committed with the code. A new session reads `.dibs/PROJECT.yml` and picks up where the last one
  stopped.
- **A codebase map.** `.docs/CODEBASE.md` is a short index the agent reads first, so it stops
  rediscovering the architecture every conversation.

## Install

One line, run from anywhere, with the path to your project:

```bash
curl -fsSL https://raw.githubusercontent.com/BambooRaptor/dibs/main/install.sh | bash -s -- ~/code/my-app
```

It downloads this repo into a temporary folder, installs from it, and deletes it. To pin a version,
set `DIBS_REF` to a tag, branch or commit: `... | DIBS_REF=v1.0.0 bash -s -- ~/code/my-app`. From a
clone, `./install.sh ~/code/my-app` does the same without downloading.

Re-run the same command to update a project. What it writes:

| Path in your project | First run | Re-run |
| --- | --- | --- |
| `.agents/skills/dibs-plan/` | added | **replaced** from this repo: it belongs to DiBS, so edits made there are lost |
| `.claude/skills/dibs-plan` | symlink for Claude Code | kept |
| `AGENTS.md` | created, or the DiBS block appended | only the text between `<!-- dibs:start -->` and `<!-- dibs:end -->` is replaced; the rest of the file is never touched |
| `.dibs/PROJECT.yml`, `PROJECT-archive.yml` | created | kept |
| `.docs/CODEBASE.md` | starter map | kept |
| `justfile` | created, or `plan` recipes appended | kept |

An `AGENTS.md` from before the markers existed (a `# DiBS Workflow` section with no markers) is left
alone, and the installer says how to switch it to the marked block.

Requirements: Node 20 or newer, and [`just`](https://github.com/casey/just) if you want the short
commands. Nothing to `npm install`: the YAML parser ships inside the skill.

## Using it

You don't run DiBS; your agent does. Talk to it normally:

> "Add CSV export to the admin table."

The agent then:

1. **Discuss.** Reads `.dibs/PROJECT.yml` and `.docs/`, researches the code, asks only the
   questions that change the design, then writes a Track (`.dibs/tracks/TK-07.yml`) and its plan
   page source (`.dibs/plans/src/TK-07.html`), renders it, and gives you the link. You comment or
   reply; it revises the same page. Nothing is built until you say *approved*.
2. **Build.** Runs the steps in order and stops at each checkpoint for you to verify. If the design
   changes mid-build, the plan page is updated in the same commit as the code.
3. **Sync.** Marks steps and the Track complete, notes anything built differently on the page,
   updates `CHANGELOG.md`, commits with `feat(TK-07): …` and pushes.

### The hierarchy

| Level | ID | What it is | Required? |
| --- | --- | --- | --- |
| Target | `TG-01` | North star grouping related Tracks | Only for ambitious multi-track goals |
| Track | `TK-07` | What we're building and how | Always |
| Section | `S-02` | Steps grouped by concern inside a Track | Only with clear separation of concerns |
| Step | `ST-03` / `S-02-ST-01` | A testable action, or a human checkpoint | Always |

Most requests are a single adhoc Track with a handful of steps.

### Files

```text
AGENTS.md                         the workflow your agent follows
.agents/skills/dibs-plan/         plan-page skill: SKILL.md, renderer, page shell, starter source
.claude/skills/dibs-plan          symlink so Claude Code loads the skill
.dibs/
  PROJECT.yml                     vision, project decisions, Targets, active Tracks
  PROJECT-archive.yml             complete Tracks (read on demand)
  tracks/TK-07.yml                one Track: files, decisions, steps, statuses (checked on render)
  plans/src/TK-07.html            hand-written explanation and diagrams
  plans/TK-07-csv-export.html     rendered page (generated; never edit by hand)
.docs/CODEBASE.md                 short codebase index, with area files beside it
```

## Plan pages

A page is generated from the Track YAML plus a source file. The YAML drives the header, the Files
table, the Decisions cards (open ones first, marked *needs your answer*) and the Steps list
(checkpoints in amber). The source holds what only a human-quality explanation can: at a glance,
before and after, how it works, data, risks and rollback, testing.

```bash
just plan TK-07      # render one page
just plan            # render every page that has a source
just plan-check      # check every .dibs file, exit 1 on a problem or a stale page (good for CI)
```

Every YAML file is checked before a page renders. A mistake is reported with its file, line and
key, for example:

```text
.dibs/tracks/TK-07.yml:14:7 steps[1].status: "done" must be one of pending, in-progress, complete
```

Diagrams are Mermaid (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram`) plus at
most one hand-drawn SVG per page for a before/after comparison. Pages are a single responsive HTML
file with light and dark themes; Mermaid loads from jsDelivr, one pinned file checked by its integrity hash, wherever the page is
opened; offline, the diagram source stays readable. In Claude,
the agent publishes each page as a private Artifact so you get a stable link to comment on;
elsewhere, open the file locally.

See a filled example in this repo: [`.dibs/tracks/TK-01.yml`](.dibs/tracks/TK-01.yml) +
[`.dibs/plans/src/TK-01.html`](.dibs/plans/src/TK-01.html) →
[`.dibs/plans/TK-01-installer.html`](.dibs/plans/TK-01-installer.html) (download and open it
locally to see the diagrams render).

## Customizing

- **Workflow rules**: put your own rules in `AGENTS.md` outside the `dibs:start` / `dibs:end`
  markers. Text between the markers is replaced when you update.
- **Page look**: edit `.agents/skills/dibs-plan/assets/shell.html` here, not in a project, or the
  next install overwrites it. Then `just plan` re-renders every page.
- **What a plan must contain**: `.agents/skills/dibs-plan/SKILL.md`.

## Contributing to DiBS itself

This repo uses DiBS on itself: see [`.dibs/`](.dibs). Run `npm i` once, then:

```bash
npm test                 # renderer, schema and installer tests
just plan && just plan-check
npm run build:vendor     # after changing the pinned yaml version in package.json
```

CI runs the same on Node 20, 22 and 24, on Linux and macOS.
