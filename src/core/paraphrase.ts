// English → English pre-edits for the free machine-translation path.
//
// Free MT renders plain, literal English far more naturally than some slang
// ("with zero proof" → 在零證明方面, "paycheck talking" → 薪水說話). Before a
// paragraph goes to Google/Microsoft we rewrite a SHORT, hand-checked list of
// phrases into plain equivalents. Rewrites NEVER inject Chinese (that would
// flip Google's auto language detection). The displayed original and the
// glossary correction both keep using the untouched source text.
//
// Rule for adding an entry: the phrase must have NO common literal reading.
// The old ~1000-entry community idiom list was removed in 1.5.11 because it
// rewrote ordinary sentences ("opened the door" → "provided opportunities",
// "rainy day" → "financial hardship", "can't stand up" → "dislike intensely up").
// Google already handles real idioms reasonably well; a wrong rewrite is far
// worse than a slightly literal translation. scripts/paraphrase-test.mjs keeps
// a list of literal sentences that must pass through unchanged.
//
// Never rewrite anything that can describe self-harm: "killing myself" was
// once turned into "overworking myself", which hid real distress in the
// translation.

const PRE_EDITS: Array<[RegExp, string]> = [
  // "that's his business paycheck talking" → 那只是他的商業偏見
  [/\bthat's his business paycheck talking\b/gi, 'that just shows his business bias'],
  [/\b(\w+) paycheck talking\b/gi, '$1 bias talking'],
  // "with zero proof" → 沒有任何證據 (not 在零證明方面)
  [/\bwith zero proof\b/gi, 'without any evidence'],
  // "with zero runs between the two of you" → 你們兩個連一次都沒跑過
  [/\bwith zero runs between the two of you\b/gi, 'when neither of you has run a single test'],
  [/\bwith zero runs\b/gi, 'without running a single test'],
  // "co-signed it with one word" → 用一個詞表示贊同 (not 連署)
  [/\bco-signed it with one word\b/gi, 'agreed with it in one word'],
  // "fuck around and find out" → 自己試試看就知道了
  [/\bfuck around and find out\b/gi, 'try it yourself and find out'],
  [/\bfafo\b/gi, 'try it yourself and find out'],
  // "touch grass" → 出門走走
  [/\btouch grass\b/gi, 'go outside'],
  // "skill issue" → 技術不足
  [/\bskill issue\b/gi, 'lack of skill'],
  // "serve one model well" → 先把一個模型跑好
  [/\bserve one model well\b/gi, 'get one model working well'],
  // "a fresh coat of paint" → 表面功夫 (not 重新粉刷)
  [/\bmore than a fresh coat of paint\b/gi, 'more than a superficial change'],
  [/\ba fresh coat of paint\b/gi, 'a superficial change'],
];

export function paraphraseForMT(text: string): string {
  let out = text;
  for (const [re, fix] of PRE_EDITS) {
    re.lastIndex = 0;
    out = out.replace(re, (...args) => {
      const hit = String(args[0]);
      // Expand $1-style groups, then keep a capital first letter at a sentence start.
      const rep = fix.replace(/\$(\d)/g, (_, n) => String(args[Number(n)] ?? ''));
      return /^[A-Z]/.test(hit) ? rep[0].toUpperCase() + rep.slice(1) : rep;
    });
  }
  return out;
}
