// The tutorial check. Holds the registry (src/data/tutorial.ts) and
// the data-tour attributes in the source together:
//
//   a step whose attribute is nowhere      its feature was moved or removed
//   an attribute with no step              a feature nobody has explained
//   an "i" with no tourSlot, or a tourSlot   an icon that would never show
//   with no "i"
//   a launch switch on over placeholders   words nobody has written
//
// Run by `npm test`, and on its own with `npm run test:tour`.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const lib = await import('../.tmp-tour-lib.mjs');
const root = fileURLToPath(new URL('../src', import.meta.url));

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const at = join(dir, name);
    if (statSync(at).isDirectory()) walk(at);
    else if (/\.(astro|ts)$/.test(name)) files.push(at);
  }
})(root);

// Both ways an element gets the attribute: in markup, and from script.
const MARKUP = /data-tour="([a-zA-Z0-9.]+)"/g;
const SCRIPT = /\.dataset\.tour\s*=\s*'([a-zA-Z0-9.]+)'/g;
// A file's own tuple of anchors (the Files cards), one literal each.
const LITERAL = /'(files\.[a-zA-Z0-9.]+)'/g;
// The place an "i" goes.
const SLOT = /tourSlot\(\s*'([a-zA-Z0-9.]+)'/g;

const anchors = new Set();
const slots = new Set();
for (const f of files) {
  if (f.endsWith('data/tutorial.ts') || f.endsWith('scripts/portal-tour.ts')) continue;
  const text = readFileSync(f, 'utf8');
  for (const re of [MARKUP, SCRIPT]) for (const m of text.matchAll(re)) anchors.add(m[1]);
  // Only where the file sets the attribute from a variable.
  if (/\.dataset\.tour\s*=\s*[a-z]/.test(text)) {
    for (const m of text.matchAll(LITERAL)) anchors.add(m[1]);
  }
  for (const m of text.matchAll(SLOT)) slots.add(m[1]);
}

const problems = lib.tourProblems([...anchors], lib.TOUR_LAUNCHED, lib.TOUR_STEPS, [...slots]);
const steps = lib.TOUR_STEPS.length;
if (problems.length) {
  console.log(`tutorial check: ${problems.length} problem${problems.length === 1 ? '' : 's'}`);
  for (const p of problems) console.log(`  FAIL ${p}`);
  process.exit(1);
}
console.log(`tutorial check: ${steps} steps, ${anchors.size} anchors, ${slots.size} info icons, all matched. Switches: client ${lib.TOUR_LAUNCHED.client ? 'on' : 'off'}, hq ${lib.TOUR_LAUNCHED.hq ? 'on' : 'off'}.`);
