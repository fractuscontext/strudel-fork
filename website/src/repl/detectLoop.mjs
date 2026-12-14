// Finds how long a pattern takes to repeat: the shortest shift L for which the onsets
// over the whole scanned horizon line up exactly with themselves L cycles later.
// Only onset times and the sound/note fields are compared: per-hap randomness
// (velocity from rand, perlin vibrato, ...) differs between loops and is ignored.
//
// A song may repeat its opening (an 8-bar phrase played twice, a drum intro) before it
// changes, so a short match proves nothing: every candidate is checked over the whole
// horizon, in both directions (pass 2 must not have notes that pass 1 lacks either).

const EPS = 1e-6;
const key = (t) => Math.round(t / EPS);

const signature = (value) => {
  if (value === null || typeof value !== 'object') return String(value);
  const { s, n, note, freq, bank } = value;
  return JSON.stringify([s, n, note, freq, bank]);
};

const sleep = () => new Promise((r) => setTimeout(r, 0));

/**
 * @param {Pattern} pattern
 * @param {object} [options]
 * @param {number} [options.minLength] shortest loop reported (a 1/4-cycle loop also repeats after 1)
 * @param {number} [options.horizon] cycles scanned; loops up to half of this are found
 * @param {number} [options.chunk] cycles queried at a time (yields in between)
 * @param {number} [options.budgetMs] gives up (undefined) after this much querying time
 * @param {object} [options.controls] passed to queryArc (e.g. _cps)
 * @param {function} [options.isCancelled] stop early, e.g. after a newer evaluation
 * @returns {Promise<number|undefined>} loop length in cycles, undefined if none was found
 */
export async function detectLoop(pattern, options = {}) {
  const {
    minLength = 1,
    horizon = 1024,
    chunk = 8,
    budgetMs = 20000,
    controls = {},
    isCancelled = () => false,
  } = options;
  const onsets = []; // [time, signature], in time order
  const count = new Map(); // signature -> Map(time key -> number of onsets)
  let spent = 0;

  for (let from = 0; from < horizon; from += chunk) {
    if (isCancelled() || spent > budgetMs) return undefined;
    const started = performance.now();
    const haps = pattern
      .queryArc(from, Math.min(horizon, from + chunk), controls)
      .filter((h) => h.hasOnset())
      .map((h) => [h.whole.begin.valueOf(), signature(h.value)])
      .sort((a, b) => a[0] - b[0]);
    for (const [t, sig] of haps) {
      onsets.push([t, sig]);
      if (!count.has(sig)) count.set(sig, new Map());
      const bySig = count.get(sig);
      bySig.set(key(t), (bySig.get(key(t)) ?? 0) + 1);
    }
    spent += performance.now() - started;
    await sleep(); // keep the audio clock running
  }
  if (!onsets.length) return undefined;

  const at = (sig, t) => count.get(sig).get(key(t)) ?? 0;
  // does the whole horizon line up with itself shifted by L?
  const repeatsAfter = (L) => {
    for (const [t, sig] of onsets) {
      if (t + L < horizon - EPS && at(sig, t) !== at(sig, t + L)) return false; // forward
      if (t - L > -EPS && at(sig, t - L) !== at(sig, t)) return false; // backward
    }
    return true;
  };

  // candidates: later onsets that look like the first one, shortest first
  const [t0, sig0] = onsets[0];
  const tried = new Set();
  for (const [t, sig] of onsets) {
    const L = t - t0;
    if (L * 2 > horizon) break;
    if (sig !== sig0 || L < minLength - EPS || tried.has(key(L))) continue;
    tried.add(key(L));
    if (repeatsAfter(L)) return L;
  }
  return undefined;
}
