#!/usr/bin/env bash
# Adds DiBS to a project, or updates it in one that already has it.
#
#   curl -fsSL https://raw.githubusercontent.com/BambooRaptor/dibs/main/install.sh | bash -s -- PATH
#   ./install.sh PATH                      (from a clone of the DiBS repo)
#
#   DIBS_REF=v1.0.0   install a tag, branch or commit instead of main (when piped from curl)
#
# Safe to re-run. What it writes in the project:
#   .agents/skills/dibs-plan/     replaced every run: it belongs to DiBS, so local edits there are lost
#   .claude/skills/dibs-plan      symlink so Claude Code finds the skill, created if missing
#   AGENTS.md                     only the text between <!-- dibs:start --> and <!-- dibs:end -->;
#                                 created, appended or updated, never anything outside the markers
#   .dibs/PROJECT.yml, archive    created if missing
#   .docs/CODEBASE.md             created if missing
#   justfile                      created, or the plan recipes appended once
set -euo pipefail

say() { printf '  %-30s %s\n' "$1" "$2"; }
die() { echo "dibs: $*" >&2; exit 1; }

target="${1:-}"
[[ -n "$target" ]] || die "usage: install.sh /path/to/project"
[[ -d "$target" ]] || die "$target is not a directory"
target="$(cd "$target" && pwd)"

# Where the DiBS files come from: beside this script in a clone, otherwise a downloaded copy.
here=""
if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi
if [[ -z "$here" || ! -d "$here/.agents/skills/dibs-plan" ]]; then
  ref="${DIBS_REF:-main}"
  url="${DIBS_TARBALL_URL:-https://codeload.github.com/BambooRaptor/dibs/tar.gz/$ref}"
  here="$(mktemp -d "${TMPDIR:-/tmp}/dibs.XXXXXX")"
  trap 'rm -rf "$here"' EXIT
  echo "Downloading DiBS ($ref)"
  curl -fsSL "$url" | tar -xz -C "$here" --strip-components=1 || die "could not download $url"
  [[ -d "$here/.agents/skills/dibs-plan" ]] || die "$url does not contain the dibs-plan skill"
fi
[[ "$target" != "$here" ]] || die "point install.sh at another project, not the DiBS repo itself"

echo "DiBS → $target"

# 1. The dibs-plan skill: always refreshed.
skill="$target/.agents/skills/dibs-plan"
if [[ -d "$skill" ]]; then state=updated; else state=added; fi
mkdir -p "$target/.agents/skills"
rm -rf "$skill"
cp -R "$here/.agents/skills/dibs-plan" "$skill"
say ".agents/skills/dibs-plan/" "$state"

# 2. Claude Code finds skills under .claude/skills; point it at the shared copy.
link="$target/.claude/skills/dibs-plan"
if [[ -e "$link" || -L "$link" ]]; then
  say ".claude/skills/dibs-plan" "kept"
else
  mkdir -p "$target/.claude/skills"
  ln -s ../../.agents/skills/dibs-plan "$link"
  say ".claude/skills/dibs-plan" "linked"
fi

# 3. AGENTS.md: DiBS owns only the marked block.
START='<!-- dibs:start'
END='<!-- dibs:end -->'
block="$(mktemp "${TMPDIR:-/tmp}/dibs-block.XXXXXX")"
awk -v s="$START" -v e="$END" 'index($0, s) == 1 { on = 1 } on { print } index($0, e) == 1 { on = 0 }' "$here/AGENTS.md" > "$block"
[[ -s "$block" ]] || die "AGENTS.md in the DiBS repo has no dibs:start/dibs:end block"
agents="$target/AGENTS.md"
if [[ ! -f "$agents" ]]; then
  cp "$block" "$agents"
  say "AGENTS.md" "added"
elif grep -q "^$START" "$agents"; then
  grep -q "^$END" "$agents" || die "$agents has a dibs:start marker but no dibs:end"
  updated="$(mktemp "${TMPDIR:-/tmp}/dibs-agents.XXXXXX")"
  # Print everything outside the markers as is; swap what is between them for the new block.
  awk -v s="$START" -v e="$END" -v f="$block" '
    index($0, s) == 1 { while ((getline line < f) > 0) print line; skip = 1; next }
    skip && index($0, e) == 1 { skip = 0; next }
    !skip { print }
  ' "$agents" > "$updated"
  if cmp -s "$updated" "$agents"; then
    rm -f "$updated"
    say "AGENTS.md" "kept (DiBS block up to date)"
  else
    mv "$updated" "$agents"
    say "AGENTS.md" "DiBS block updated"
  fi
elif grep -q '^# DiBS Workflow' "$agents"; then
  say "AGENTS.md" "kept: DiBS section has no markers"
  echo "    To let re-runs update it, replace that section with the block between the markers in"
  echo "    https://github.com/BambooRaptor/dibs/blob/main/AGENTS.md, then run this again."
else
  { printf '\n'; cat "$block"; } >> "$agents"
  say "AGENTS.md" "DiBS block appended"
fi
rm -f "$block"

# 4. .dibs/ project index. The folder name is inserted as a quoted YAML string, by plain string
#    splitting, so characters like & / \ " in it can't break the file.
mkdir -p "$target/.dibs/tracks" "$target/.dibs/plans/src"
if [[ -f "$target/.dibs/PROJECT.yml" ]]; then
  say ".dibs/PROJECT.yml" "kept"
else
  name="$(basename "$target")"
  name="${name//\\/\\\\}"
  name="${name//\"/\\\"}"
  tpl="$(cat "$here/templates/PROJECT.yml")"
  printf '%s%s%s\n' "${tpl%%__NAME__*}" "$name" "${tpl#*__NAME__}" > "$target/.dibs/PROJECT.yml"
  say ".dibs/PROJECT.yml" "added"
fi
if [[ -f "$target/.dibs/PROJECT-archive.yml" ]]; then
  say ".dibs/PROJECT-archive.yml" "kept"
else
  cp "$here/templates/PROJECT-archive.yml" "$target/.dibs/PROJECT-archive.yml"
  say ".dibs/PROJECT-archive.yml" "added"
fi

# 5. .docs/ codebase map.
if [[ -f "$target/.docs/CODEBASE.md" ]]; then
  say ".docs/CODEBASE.md" "kept"
else
  mkdir -p "$target/.docs"
  cp "$here/templates/CODEBASE.md" "$target/.docs/CODEBASE.md"
  say ".docs/CODEBASE.md" "added"
fi

# 6. just recipes for rendering plan pages.
jf=""
for f in justfile Justfile .justfile; do
  if [[ -f "$target/$f" ]]; then jf="$target/$f"; break; fi
done
if [[ -z "$jf" ]]; then
  cp "$here/templates/justfile" "$target/justfile"
  say "justfile" "added"
elif grep -qE '^plan-check:' "$jf"; then
  say "$(basename "$jf")" "kept"
else
  { printf '\n'; cat "$here/templates/justfile"; } >> "$jf"
  say "$(basename "$jf")" "plan recipes appended"
fi

# 7. The renderer only needs Node 20 or newer; the YAML parser ships inside the skill.
echo
node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if (( node_major >= 20 )); then
  echo "Ready. Render a plan page with: just plan TK-01   (or: node .agents/skills/dibs-plan/scripts/render.mjs TK-01)"
else
  echo "Installed. Plan pages need Node 20 or newer to render: https://nodejs.org"
fi
