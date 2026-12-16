// Offline regression for findTermMatches(): which source terms the glossary
// locks. No network. Run: node scripts/glossary-offline-test.mjs
import { execSync } from 'node:child_process';

execSync(
  'npx esbuild src/core/glossary.ts --bundle --platform=node --format=esm --outfile=/tmp/glossary.offline.mjs --log-level=error',
  { cwd: new URL('..', import.meta.url).pathname, stdio: 'inherit' },
);
const { findTermMatches, lookupGlossary } = await import('/tmp/glossary.offline.mjs');
const terms = (s, hint = '') => findTermMatches(s, hint).map((m) => `${m.en}→${m.zh}`).sort();

const cases = [
  // everyday English: nothing may be locked
  ['A llama and a falcon at the zoo.', []],
  ['Hold the phone in the palm of your hand.', []],
  ['Watch this short video clip of the match.', []],
  ['She wiped the table with a dirty rag.', []],
  ['Born under the Gemini sign, he loves astrology.', []],
  ['Our moonshot project needs a copilot for the long flight.', []],
  ['I heard a whisper in the hallway.', []],
  ['Ideas that cohere, to my perplexity.', []],
  ['Can you nick a pen for me?', []],
  // names: kept when capitalised
  ['Nick and Sarah went to the store.', ['Nick→Nick', 'Sarah→Sarah']],
  // AI pages still get the product names
  ['Claude and Gemini both beat Llama 3 on this benchmark.', ['Claude→Claude', 'Gemini→Gemini', 'Llama 3→Llama 3', 'benchmark→基準']],
  ['We fine-tuned the model with RAG and CLIP embeddings.', ['CLIP→CLIP', 'RAG→RAG', 'embeddings→嵌入', 'fine-tuned→微調', 'model→模型']],
  ['The LLM perplexity dropped; Perplexity raised money.', ['LLM→LLM', 'Perplexity→Perplexity', 'perplexity→困惑度']],
];

let pass = 0;
for (const [input, expected] of cases) {
  const got = terms(input);
  const want = [...expected].sort();
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else {
    console.log('FAIL', JSON.stringify(input), '\n  got: ', JSON.stringify(got), '\n  want:', JSON.stringify(want));
    process.exitCode = 1;
  }
}
// double-click lookup: everyday words go to the dictionary, not verbatim
for (const [w, want] of [['clip', null], ['palm', null], ['RLHF', 'RLHF'], ['Nick', 'Nick'], ['nick', null]]) {
  const got = lookupGlossary(w);
  if (got === want) pass++;
  else { console.log('FAIL lookup', w, 'got', got, 'want', want); process.exitCode = 1; }
}
console.log(`glossary offline: ${pass}/${cases.length + 5} passed`);
