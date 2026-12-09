#!/usr/bin/env node
// Rebuilds .agents/skills/dibs-plan/scripts/vendor/yaml.mjs from the pinned `yaml` dev dependency,
// so the skill parses YAML without any npm install in the projects that use it.
//
//   npm run build:vendor
//
// CI runs this and fails if the committed file differs, so the vendored copy always matches the
// version pinned in package.json.

import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "package.json"));
const pkgDir = dirname(require.resolve("yaml/package.json"));
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
const license = readFileSync(join(pkgDir, "LICENSE"), "utf8").trim();
const out = join(root, ".agents/skills/dibs-plan/scripts/vendor/yaml.mjs");

// The `browser` build of yaml is plain ESM with no Node built-ins, so it bundles to one file
// that runs the same in Node and anywhere else.
const result = await build({
  stdin: { contents: 'export { parseDocument, LineCounter, YAMLParseError, isMap, isSeq, isScalar, isPair } from "yaml";', resolveDir: root },
  bundle: true,
  format: "esm",
  platform: "neutral",
  mainFields: ["module", "main"],
  conditions: ["browser", "default"],
  minify: true,
  legalComments: "none",
  write: false,
});

const header = `// yaml ${pkg.version} (https://github.com/eemeli/yaml), bundled for the dibs-plan skill by scripts/build-vendor.mjs.
// Do not edit: run \`npm run build:vendor\` in the DiBS repo.
/*
${license}
*/
`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, header + result.outputFiles[0].text);
console.log(`vendor/yaml.mjs: yaml ${pkg.version}, ${(result.outputFiles[0].contents.length / 1024).toFixed(0)} KB`);
