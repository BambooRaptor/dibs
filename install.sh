#!/usr/bin/env bash
# Adds DiBS to a project, or updates the dibs-plan skill in one that already has it.
#
#   ./install.sh /path/to/project
#
# Safe to re-run. It never overwrites the project's own files:
#   - .agents/skills/dibs-plan/        replaced (DiBS-owned; this is the update path)
#   - .claude/skills/dibs-plan         symlink, created if missing
#   - AGENTS.md                        created, or the DiBS section appended if it has none
#   - .dibs/PROJECT.yml, archive       created if missing
#   - .docs/CODEBASE.md                created if missing
#   - justfile                         created, or the plan recipes appended if missing
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
target="${1:-}"
if [[ -z "$target" ]]; then
  echo "usage: ./install.sh /path/to/project" >&2
  exit 1
fi
if [[ ! -d "$target" ]]; then
  echo "dibs: $target is not a directory" >&2
  exit 1
fi
target="$(cd "$target" && pwd)"
if [[ "$target" == "$here" ]]; then
  echo "dibs: point install.sh at another project, not the DiBS repo itself" >&2
  exit 1
fi

say() { printf '  %-34s %s\n' "$1" "$2"; }
echo "DiBS → $target"

# 1. The dibs-plan skill: always refreshed from this repo.
skill="$target/.agents/skills/dibs-plan"
existed=$([[ -d "$skill" ]] && echo yes || echo no)
mkdir -p "$target/.agents/skills"
rm -rf "$skill"
cp -R "$here/.agents/skills/dibs-plan" "$skill"
say ".agents/skills/dibs-plan/" "$([[ $existed == yes ]] && echo updated || echo added)"

# 2. Claude Code finds skills under .claude/skills; point it at the shared copy.
link="$target/.claude/skills/dibs-plan"
if [[ -e "$link" || -L "$link" ]]; then
  say ".claude/skills/dibs-plan" "kept"
else
  mkdir -p "$target/.claude/skills"
  ln -s ../../.agents/skills/dibs-plan "$link"
  say ".claude/skills/dibs-plan" "linked"
fi

# 3. AGENTS.md carries the workflow itself.
agents="$target/AGENTS.md"
if [[ ! -f "$agents" ]]; then
  cp "$here/AGENTS.md" "$agents"
  say "AGENTS.md" "added"
elif grep -q '^# DiBS Workflow' "$agents"; then
  if diff -q <(sed -n '/^# DiBS Workflow/,$p' "$agents") <(sed -n '/^# DiBS Workflow/,$p' "$here/AGENTS.md") >/dev/null; then
    say "AGENTS.md" "kept (DiBS section up to date)"
  else
    say "AGENTS.md" "kept; DiBS section differs, compare with:"
    echo "    diff <(sed -n '/^# DiBS Workflow/,\$p' $agents) <(sed -n '/^# DiBS Workflow/,\$p' $here/AGENTS.md)"
  fi
else
  { printf '\n---\n\n'; cat "$here/AGENTS.md"; } >> "$agents"
  say "AGENTS.md" "DiBS section appended"
fi

# 4. .dibs/ project index.
mkdir -p "$target/.dibs/tracks" "$target/.dibs/plans/src"
if [[ -f "$target/.dibs/PROJECT.yml" ]]; then
  say ".dibs/PROJECT.yml" "kept"
else
  sed "s/__NAME__/$(basename "$target")/" "$here/templates/PROJECT.yml" > "$target/.dibs/PROJECT.yml"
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
  say ".docs/CODEBASE.md" "added (fill it in, or ask your agent to)"
fi

# 6. just recipes for rendering plan pages.
jf=""
for name in justfile Justfile .justfile; do
  [[ -f "$target/$name" ]] && jf="$target/$name" && break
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

# 7. The renderer parses YAML with the project's own yaml or js-yaml package.
echo
if [[ -d "$target/node_modules/yaml" || -d "$target/node_modules/js-yaml" ]]; then
  echo "Ready. Render plan pages with: just plan TK-01"
elif [[ -f "$target/package.json" ]]; then
  echo "Next: cd $target && npm i -D yaml"
else
  echo "Next: cd $target && npm init -y && npm i -D yaml"
  echo "      (the plan renderer needs Node and the yaml package)"
fi
