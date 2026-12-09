<!-- dibs:start · Managed by the DiBS installer (github.com/BambooRaptor/dibs). Text between these markers is replaced on update; put project rules outside them. -->
# DiBS Workflow

DiBS is this project's development workflow: **Di**scuss → **B**uild → **S**ync. Simple changes stay
simple; ambitious ones get the structure they need. The agent decides which is which; the user just
describes what they want.

## Every conversation starts here

- Read `.dibs/PROJECT.yml`: the vision, project decisions, Targets, and active and pending Tracks.
  Complete Tracks are in `.dibs/PROJECT-archive.yml`; read it only when an old Track comes up or a
  request may repeat finished work.
- Read `.docs/CODEBASE.md`, the short map of the codebase. Open an area file it lists only when the
  work touches that area.

## Hierarchy

| Level | ID | What it is | When |
| --- | --- | --- | --- |
| Target | `TG-01` | North star grouping related Tracks | Only for ambitious, multi-track goals |
| Track | `TK-07` | What we're building and how | Always. Most requests are one adhoc Track |
| Section | `S-02` | Steps grouped by concern inside a Track | Only when concerns separate cleanly |
| Step | `ST-03`, or `S-02-ST-01` inside a Section | A testable action, or a human checkpoint | Always |

Decisions are `D-01` for the project and `TK-07-D-01` for a Track.

## Rules that are never skipped

1. Every Track and Target is planned as an HTML plan page, generated from its YAML and a source
   file by the **dibs-plan** skill: `.agents/skills/dibs-plan/SKILL.md` (Claude Code loads it from
   `.claude/skills/dibs-plan`; other agents read the file). Never propose a plan as markdown in chat
   or in a plan file. The skill also holds every YAML key and the checks they must pass.
2. No app code changes until the user approves the plan in chat with an explicit yes.
3. The plan (YAML, source and rendered page) is committed before Build starts. A design change
   during Build updates the page in the same commit as the code.
4. `just plan-check` (or `node .agents/skills/dibs-plan/scripts/render.mjs --check`) passes before
   every Sync commit.

## Phase 1: Discuss

Read-only for app code. If your agent has a plan mode that only writes markdown, don't use it: it
can't produce the plan page.

1. Pick the level: an adhoc Track with steps, or a Target with Tracks under it.
2. Research what the change touches: data flow, files, assumptions, decisions it needs. Use
   subagents if your agent has them; repeat while new questions come up.
3. Ask the questions whose answer changes the design (approach, data model, screens, scope) before
   writing the page, with your agent's question tool if it has one, otherwise in chat. Other
   questions go on the page as open decisions, each with a recommendation.
4. Write the plan with the skill: `.dibs/tracks/TK-XX.yml` and `.dibs/plans/src/TK-XX.html`, then
   `just plan TK-XX`. The bar: a developer could build it from the page without asking how it works.
5. Mark human verification steps `checkpoint: true`.
6. Share the page: publish it as a private Artifact if your agent can, otherwise give the local
   path. Revisions re-render and republish the same page, so the link never changes.
7. Discuss closes only on an explicit approval in chat ("approved", "go ahead"). A comment, an emoji
   or silence is not approval. Open decisions are answered and moved to decided first.
8. Then set the Track to `in-progress`, add it to `PROJECT.yml`, re-render, and commit the YAML,
   source and page together.

Older markdown plans in `.dibs/plans/` stay as they are.

## Phase 2: Build

1. Check `.dibs/PROJECT.yml` for active Tracks. If there are some, ask which one to work on; if
   there are none, go back to Discuss.
2. Read the Track's plan page and ask: did Discuss leave enough clarity to build with confidence? If
   not, resolve the gaps first.
3. List the steps, then work through them on your own until the next checkpoint, where you stop for
   the user to verify.
4. A fix needed at a checkpoint runs a small cycle inline: agree it briefly in chat, build it, update
   statuses and commit, then carry on. Update the page only if the fix changes the design.

## Phase 3: Sync

1. Set step, Section, Track and Target statuses. Move a complete Track's entry from `PROJECT.yml` to
   `PROJECT-archive.yml`.
2. Note on the page anything built differently, re-render, republish; `just plan-check` must pass.
3. Add a `CHANGELOG.md` entry: what changed and why.
4. Comment code only where the logic is not obvious.
5. Commit with conventional commits that name the ID (`feat(TK-07): add CSV export`). Stage specific
   files, never `git commit -a`; ask about unrelated changes rather than sweeping them in. Split large
   changes into focused commits.
6. Push.
7. If your agent keeps memory between sessions, save the decisions and context worth keeping.

## Codebase map

`.docs/` is the living map of the codebase. `CODEBASE.md` stays a short index (overview, key
decisions, a table of area files). Update the matching area file when adding directories, routes or
providers, or changing the architecture, and add a new one for a new major module.
<!-- dibs:end -->
