// Regression tests for the free-engine EN->plain-EN pre-edit layer.
// Run: node scripts/paraphrase-test.mjs  (bundles src/core/paraphrase.ts)
import { execSync } from 'node:child_process';

execSync(
  'npx esbuild src/core/paraphrase.ts --bundle --platform=node --format=esm --outfile=/tmp/paraphrase.test.mjs --log-level=error',
  { cwd: new URL('..', import.meta.url).pathname, stdio: 'inherit' },
);
const { paraphraseForMT } = await import('/tmp/paraphrase.test.mjs');

// Hand-written rewrites that must still fire.
const rewrites = [
  ["That's his business paycheck talking.", 'That just shows his business bias.'],
  ['He said it with zero proof.', 'He said it without any evidence.'],
  ['Go touch grass.', 'Go go outside.'],
  ['Classic skill issue.', 'Classic lack of skill.'],
];

// Ordinary sentences with a literal reading. Every one of these was corrupted
// by the old idiom list; they must reach the engine untouched.
const literal = [
  'She opened the door and walked in.',
  "I can't stand up after the surgery.",
  'FedEx will deliver the package tomorrow.',
  'There was a power blackout last night.',
  'People around the world use this app.',
  'It was a rainy day in Taipei.',
  'SpaceX rockets blast off from Florida.',
  'I want to buy a lemon at the market.',
  'Engineers build bridges across the river.',
  'Tonight there is a full moon.',
  'Stop at the red light.',
  'Here is some behind the scenes footage.',
  'The red flag was raised over the square.',
  'We sat in the dark waiting.',
  'Camels live in the desert.',
  'I need to climb the ladder to fix the roof.',
  'This is a piece of the puzzle I lost.',
  'Turn the page to see the chart.',
  'Hold the key while you start the engine.',
  'We had fast food for lunch.',
  "I keep thinking about killing myself.",
];

let pass = 0;
const total = rewrites.length + literal.length;
for (const [input, expected] of rewrites) {
  const got = paraphraseForMT(input);
  if (got === expected) pass++;
  else {
    console.log('FAIL rewrite', JSON.stringify(input), '\n  got:     ', JSON.stringify(got), '\n  expected:', JSON.stringify(expected));
    process.exitCode = 1;
  }
}
for (const input of literal) {
  const got = paraphraseForMT(input);
  if (got === input) pass++;
  else {
    console.log('FAIL literal changed', JSON.stringify(input), '\n  got:', JSON.stringify(got));
    process.exitCode = 1;
  }
}
console.log(`paraphrase regression: ${pass}/${total} passed`);
