# DiBS plan pages: render one (just plan TK-01) or every page with a source (just plan)
plan *args:
    node .agents/skills/dibs-plan/scripts/render.mjs {{ if args == "" { "--all" } else { args } }}

# Check every .dibs file and list plan pages that differ from a fresh render (exit 1 if any)
plan-check:
    node .agents/skills/dibs-plan/scripts/render.mjs --check
