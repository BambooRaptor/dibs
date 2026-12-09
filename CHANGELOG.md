# Changelog

## 2026-12-10

TK-02, hardening after an outside review.

- One-line install: `curl … install.sh | bash -s -- PATH` downloads the repo to a temp folder;
  `DIBS_REF` pins a tag, branch or commit.
- No `npm i -D yaml` in projects any more: the skill ships a single-file build of `yaml` 2.9.1
  (`scripts/vendor/yaml.mjs`, made by `npm run build:vendor`). Node 20 or newer is required.
- Every `.dibs` YAML file is checked against `scripts/schema.mjs`; mistakes print as
  `file:line:col key: message`. Duplicate keys are errors, unknown keys are warnings.
  `render.mjs --check` checks all track files, including those without a page.
- Renderer fixes: a `plan` path can no longer write outside `.dibs/plans/`; `$` in a title stays
  literal; empty `steps:`/`files:`/`decisions:` render; plan subfolders are created; YAML errors name
  the file and line; `--all` with no sources exits 0.
- Plan pages load one pinned Mermaid file (`mermaid.min.js` 11.4.1) with a `sha256` integrity hash.
- `AGENTS.md`: the DiBS part sits between `<!-- dibs:start -->` and `<!-- dibs:end -->`, and the
  installer updates only that block. It is shorter: file shapes moved to the skill's `SKILL.md`, the
  step ID is `S-02-ST-01`, and Claude-only features are described as optional.
- Installer: project names with `&`, `/`, `\` or quotes are written correctly into `PROJECT.yml`.
- Tests (`npm test`) for the renderer, schema and installer, run in GitHub Actions on Node 20, 22
  and 24, on Linux and macOS, with shellcheck and a check that the vendored parser is up to date.

## 2026-12-09

- First public release of DiBS as its own repo, taken from the setup in use on a production
  project: `AGENTS.md` workflow, the dibs-plan skill (renderer, page shell, starter source),
  templates for `.dibs/` and `.docs/`, and `install.sh` to add or update DiBS in any project.
- TK-01: `install.sh`, with this repo's own plan page as a filled example.
