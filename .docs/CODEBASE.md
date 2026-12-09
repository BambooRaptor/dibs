# Codebase map

DiBS packaged for reuse: the workflow text an agent follows, the skill that renders plan pages,
and an installer that adds both to another project.

## Overview

| Path | What it is |
| --- | --- |
| `AGENTS.md` | The workflow: hierarchy, ID scheme, the three phases. The `dibs:start`/`dibs:end` block is what the installer puts in projects. |
| `.agents/skills/dibs-plan/` | The plan-page skill: `SKILL.md` (instructions), `scripts/render.mjs` (renderer), `scripts/schema.mjs` (YAML file shapes and checker), `scripts/vendor/yaml.mjs` (bundled YAML parser, generated), `assets/shell.html` (page chrome and styles), `assets/source-example.html` (starter source). |
| `.claude/skills/dibs-plan` | Symlink so Claude Code loads the skill. |
| `templates/` | Starter `PROJECT.yml`, `PROJECT-archive.yml`, `CODEBASE.md` and just recipes used by the installer. |
| `install.sh` | Adds or updates DiBS in another project; downloads this repo when piped from curl. |
| `scripts/build-vendor.mjs` | Rebuilds `vendor/yaml.mjs` from the pinned `yaml` dev dependency. |
| `test/` | `node --test` suites for the renderer, schema and installer. |
| `.github/workflows/ci.yml` | Tests, `--check`, shellcheck and the vendor check on Node 20/22/24, Linux and macOS. |
| `.dibs/` | This repo's own DiBS index; TK-01 and TK-02 are filled examples of a plan page. |

## Key decisions

- Plan pages are generated: track YAML + `.dibs/plans/src/TK-XX.html` + shell, rendered by `render.mjs`. Never edit a rendered page by hand.
- Output is deterministic, so `--check` can fail CI when a page is stale.
- The renderer finds the project root by walking up to `.dibs/PROJECT.yml` and parses YAML with the vendored parser, so projects install nothing.
- Every YAML file is checked against `schema.mjs` before rendering; problems print as `file:line:col key: message`.
