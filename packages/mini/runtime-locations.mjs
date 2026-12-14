// Source locations for mini strings built while the code runs.
//
// The transpiler gives "double quoted" strings their place in the editor. A string that is
// assembled at runtime (e.g. bars kept in 'single quoted' strings, joined, then passed to mini())
// only knows offsets inside itself, so its notes could never be highlighted.
// Here its top-level steps are lined up, in order, with the steps of the code's single quoted
// string literals, so each atom gets the location of the text it came from.

const OPEN = '[<{(';
const CLOSE = ']>})';

// top-level steps of a mini string, with their offsets
function steps(str, base = 0) {
  const out = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i <= str.length; i++) {
    const ch = str[i];
    const space = ch === undefined || (depth === 0 && /\s/.test(ch));
    if (space) {
      if (start >= 0) out.push({ text: str.slice(start, i), offset: base + start });
      start = -1;
      continue;
    }
    if (start < 0) start = i;
    if (OPEN.includes(ch)) depth++;
    if (CLOSE.includes(ch)) depth = Math.max(0, depth - 1);
  }
  return out;
}

// the part of a step that holds its atoms: a trailing @weight is often changed when steps are merged
const head = (text) => text.replace(/@[\d.]+$/, '');
// rests and continuations (_@n) are never highlighted and may be generated, so they are not matched
const isFiller = (text) => /^[~_-]([@!*/:]|$)/.test(text);

let sources; // { list: [{ text, head, offset, literal }], byHead: Map(head -> indices), literals: Map(text -> first index) }
let sink; // array that receives the mapped locations (the transpiler's miniLocations)

/**
 * Called by the transpiler: the code's single quoted string literals and the array of mini locations
 * that becomes the editor's marks.
 * @param {{value: string, offset: number}[]} literals content and source offset of each literal, in code order
 * @param {number[][]} locations
 */
export function setRuntimeSources(literals = [], locations) {
  const list = [];
  const whole = new Map(); // literal text -> index of its first step, for strings used exactly as written
  literals.forEach(({ value, offset }, literal) => {
    if (!whole.has(value)) whole.set(value, list.length);
    for (const step of steps(value, offset)) {
      if (!isFiller(step.text)) list.push({ text: step.text, head: head(step.text), offset: step.offset, literal });
    }
  });
  const byHead = new Map();
  list.forEach((s, i) => {
    if (!byHead.has(s.head)) byHead.set(s.head, []);
    byHead.get(s.head).push(i);
  });
  sources = { list, byHead, literals: whole };
  sink = locations;
}

const RUN = 32; // steps looked at when scoring a candidate
const MIN_SCORE = 6; // evidence needed for a jump: 3 exact steps, or 6 with merged lengths
const MAX_CANDIDATES = 512;
const MAX_WORK = 4e6; // scoring steps per string, so a string that matches nothing stays cheap

/**
 * Lines a runtime mini string up with the source literals.
 * @param {string} str mini string without quotes
 * @returns {undefined | function(number, number): (number[]|undefined)} maps [from, to) in str to the code
 */
export function runtimeLocator(str) {
  if (!sources?.list.length) return undefined;
  const { list, byHead, literals } = sources;
  const runtime = steps(str)
    .filter((s) => !isFiller(s.text))
    .map((s) => ({ ...s, head: head(s.text) }));
  const mapped = new Array(runtime.length); // runtime step -> source index

  // the whole string is one literal, used as is (e.g. note('c e g'))
  const whole = literals.get(str);
  if (whole !== undefined) {
    runtime.forEach((_, i) => (mapped[i] = whole + i));
  } else {
    let work = 0;
    // how well do the steps from (i, k) on line up? exact steps count 2, a changed @length 1
    const score = (i, k, max = RUN) => {
      let total = 0;
      let n = 0;
      for (; n < max && runtime[i + n] && list[k + n]; n++) {
        work++;
        const r = runtime[i + n];
        const s = list[k + n];
        if (r.text === s.text) total += 2;
        else if (r.head === s.head) total += 1;
        else break;
      }
      return { total, n };
    };
    let next = 0; // source index after the last match
    for (let i = 0; i < runtime.length; i++) {
      // carry on where the last step matched: up to the end of that literal is enough,
      // as the code may skip bars (a gap) after it
      const near = list[next];
      if (i > 0 && mapped[i - 1] === next - 1 && near?.head === runtime[i].head) {
        const { total, n } = score(i, next);
        const toLiteralEnd = list[next + n - 1]?.literal !== list[next + n]?.literal;
        if (total >= MIN_SCORE || toLiteralEnd || !runtime[i + n]) {
          mapped[i] = next++;
          continue;
        }
      }
      if (work > MAX_WORK) continue;
      // otherwise look everywhere for the best run; ties go to the candidate nearest after `next`
      const all = byHead.get(runtime[i].head) ?? [];
      let lo = 0;
      let hi = all.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        all[mid] < next ? (lo = mid + 1) : (hi = mid);
      }
      // forward from `next` first (code after a gap), then from the start (code out of order)
      const candidates = all.slice(lo).concat(all.slice(0, lo));
      let best;
      let bestScore = 0;
      let bestDistance = Infinity;
      for (const k of candidates.slice(0, MAX_CANDIDATES)) {
        const { total } = score(i, k);
        const distance = k >= next ? k - next : list.length + next - k;
        if (total > bestScore || (total === bestScore && distance < bestDistance)) {
          best = k;
          bestScore = total;
          bestDistance = distance;
        }
      }
      if (best === undefined || bestScore < MIN_SCORE) continue;
      mapped[i] = best;
      next = best + 1;
    }
  }

  const starts = runtime.map((r) => r.offset);
  return (from, to) => {
    // step that contains `from`
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      starts[mid] <= from ? (lo = mid) : (hi = mid - 1);
    }
    const r = runtime[lo];
    const k = mapped[lo];
    if (!r || k === undefined || from < r.offset || to > r.offset + r.head.length) return undefined;
    const at = list[k].offset - r.offset;
    const loc = [from + at, to + at];
    sink?.push(loc);
    return loc;
  };
}
