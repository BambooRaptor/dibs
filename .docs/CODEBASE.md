# Codebase map

DiBS packaged for reuse: the workflow text an agent follows, the skill that renders plan pages,
and an installer that adds both to another project.

## Overview

| Path | What it is |
| --- | --- |
| `AGENTS.md` | The workflow: hierarchy, the three phases, `.dibs/` file shapes, ID scheme. Copied into projects. |
| `.agents/skills/dibs-plan/` | The plan-page skill: `SKILL.md` (instructions), `scripts/render.mjs` (renderer), `assets/shell.html` (page chrome and styles), `assets/source-example.html` (starter source). |
| `.claude/skills/dibs-plan` | Symlink so Claude Code loads the skill. |
| `templates/` | Starter `PROJECT.yml`, `PROJECT-archive.yml`, `CODEBASE.md` and just recipes used by the installer. |
| `install.sh` | Adds or updates DiBS in another project. |
| `.dibs/` | This repo's own DiBS index; TK-01 is a filled example of a plan page. |

## Key decisions

- Plan pages are generated: track YAML + `.dibs/plans/src/TK-XX.html` + shell, rendered by `render.mjs`. Never edit a rendered page by hand.
- Output is deterministic, so `--check` can fail CI when a page is stale.
- The renderer finds the project root by walking up to `.dibs/PROJECT.yml` and uses the project's `yaml` or `js-yaml`.
