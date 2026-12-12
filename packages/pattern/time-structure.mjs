/*
time-structure.mjs - Functions that alter both the time and structure of patterns
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/time-structure.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import TimeSpan from './timespan.mjs';
import Fraction from './fraction.mjs';
import Hap from './hap.mjs';
import { Pattern } from './pattern.mjs';
import { silence, nothing, pure, reify } from './atoms.mjs';
import { slowcatPrime, sequence, fastcat, slowcat, stack, seq, cat } from './composers.mjs';
import { register } from './register.mjs';
import { listRange, zipWith, _mod } from './util.mjs';

//////////////////////////////////////////////////////////////////////
// Structural and temporal transformations

/** Compress each cycle into the given timespan, leaving a gap
 * @tags temporal
 * @name compress
 * @memberof Pattern.prototype
 * @example
 * cat(
 *   s("bd sd").compress(.25,.75),
 *   s("~ bd sd ~")
 * )
 */
export const compress = register('compress', function (b, e, pat) {
  b = Fraction(b);
  e = Fraction(e);
  if (b.gt(e) || b.gt(1) || e.gt(1) || b.lt(0) || e.lt(0)) {
    return silence;
  }
  return pat._fastGap(Fraction(1).div(e.sub(b)))._late(b);
});

export const { compressSpan, compressspan } = register(['compressSpan', 'compressspan'], function (span, pat) {
  return pat._compress(span.begin, span.end);
});

/**
 * speeds up a pattern like fast, but rather than it playing multiple times as fast would it instead leaves a gap in the remaining space of the cycle. For example, the following will play the sound pattern "bd sn" only once but compressed into the first half of the cycle, i.e. twice as fast.
 * @tags temporal
 * @name fastGap
 * @synonyms fastgap
 * @memberof Pattern.prototype
 * @example
 * s("bd sd").fastGap(2)
 */
export const { fastGap, fastgap } = register(['fastGap', 'fastgap'], function (factor, pat) {
  // A bit fiddly, to drop zero-width queries at the start of the next cycle
  const qf = function (span) {
    const cycle = span.begin.sam();
    const bpos = span.begin.sub(cycle).mul(factor).min(1);
    const epos = span.end.sub(cycle).mul(factor).min(1);
    if (bpos >= 1) {
      return undefined;
    }
    return new TimeSpan(cycle.add(bpos), cycle.add(epos));
  };
  // Also fiddly, to maintain the right 'whole' relative to the part
  const ef = function (hap) {
    const begin = hap.part.begin;
    const end = hap.part.end;
    const cycle = begin.sam();
    const beginPos = begin.sub(cycle).div(factor).min(1);
    const endPos = end.sub(cycle).div(factor).min(1);
    const newPart = new TimeSpan(cycle.add(beginPos), cycle.add(endPos));
    const newWhole = !hap.whole
      ? undefined
      : new TimeSpan(
          newPart.begin.sub(begin.sub(hap.whole.begin).div(factor)),
          newPart.end.add(hap.whole.end.sub(end).div(factor)),
        );
    return new Hap(newWhole, newPart, hap.value, hap.context);
  };
  return pat.withQuerySpanMaybe(qf).withHap(ef).splitQueries();
});

/**
 * Similar to `compress`, but doesn't leave gaps, and the 'focus' can be bigger than a cycle
 * @tags temporal
 * @memberof Pattern.prototype
 * @example
 * s("bd hh sd hh").focus(1/4, 3/4)
 */
export const focus = register('focus', function (b, e, pat) {
  b = Fraction(b);
  e = Fraction(e);
  return pat
    ._early(b.sam())
    ._fast(Fraction(1).div(e.sub(b)))
    ._late(b);
});

export const { focusSpan, focusspan } = register(['focusSpan', 'focusspan'], function (span, pat) {
  return pat._focus(span.begin, span.end);
});

/** The ply function repeats each event the given number of times.
 * @tags temporal
 * @name ply
 * @memberof Pattern.prototype
 * @example
 * s("bd ~ sd cp").ply("<1 2 3>")
 */
export const ply = register('ply', function (factor, pat) {
  const result = pat.fmap((x) => pure(x)._fast(factor)).squeezeJoin();
  result._steps = Fraction(factor).mulmaybe(pat._steps);
  return result;
});

/**
 * Speed up a pattern by the given factor. Used by "*" in mini notation.
 *
 * @tags temporal
 * @name fast
 * @synonyms density
 * @memberof Pattern.prototype
 * @param {number | Pattern} factor speed up factor
 * @returns {Pattern}
 * @example
 * s("bd hh sd hh").fast(2) // s("[bd hh sd hh]*2")
 */
export const fast = register(
  'fast',
  function (factor, pat) {
    if (factor === 0) {
      return silence;
    }
    factor = Fraction(factor);
    const fastQuery = pat.withQueryTime((t) => t.mul(factor));
    return fastQuery.withHapTime((t) => t.div(factor)).setSteps(pat._steps);
  },
  true,
  true,
);

/**
 * Slow down a pattern over the given number of cycles. Like the "/" operator in mini notation.
 *
 * @tags temporal
 * @name slow
 * @synonyms sparsity
 * @memberof Pattern.prototype
 * @param {number | Pattern} factor slow down factor
 * @returns {Pattern}
 * @example
 * s("bd hh sd hh").slow(2) // s("[bd hh sd hh]/2")
 */
export const { slow, sparsity } = register(['slow', 'sparsity'], function (factor, pat) {
  if (factor === 0) {
    return silence;
  }
  return pat._fast(Fraction(1).div(factor));
});

/**
 * Carries out an operation 'inside' a cycle.
 * @tags temporal
 * @name inside
 * @memberof Pattern.prototype
 * @example
 * "0 1 2 3 4 3 2 1".inside(4, rev).scale('C major').note()
 * // "0 1 2 3 4 3 2 1".slow(4).rev().fast(4).scale('C major').note()
 */
export const inside = register('inside', function (factor, f, pat) {
  return f(pat._slow(factor))._fast(factor);
});

/**
 * Carries out an operation 'outside' a cycle.
 * @tags temporal
 * @name outside
 * @memberof Pattern.prototype
 * @example
 * "<[0 1] 2 [3 4] 5>".outside(4, rev).scale('C major').note()
 * // "<[0 1] 2 [3 4] 5>".fast(4).rev().slow(4).scale('C major').note()
 */
export const outside = register('outside', function (factor, f, pat) {
  return f(pat._fast(factor))._slow(factor);
});

/**
 * Applies the given function every n cycles, starting from the last cycle.
 * @tags temporal
 * @name lastOf
 * @memberof Pattern.prototype
 * @param {number} n how many cycles
 * @param {Function} func function to apply
 * @returns {Pattern}
 * @example
 * note("c3 d3 e3 g3").lastOf(4, x=>x.rev())
 */
export const lastOf = register('lastOf', function (n, func, pat) {
  const pats = Array(n - 1).fill(pat);
  pats.push(func(pat));
  return slowcatPrime(...pats);
});

/**
 * Applies the given function every n cycles, starting from the first cycle.
 * @tags temporal
 * @name firstOf
 * @memberof Pattern.prototype
 * @param {number} n how many cycles
 * @param {Function} func function to apply
 * @returns {Pattern}
 * @example
 * note("c3 d3 e3 g3").firstOf(4, x=>x.rev())
 */

/**
 * An alias for `firstOf`
 * @tags temporal
 * @name every
 * @memberof Pattern.prototype
 * @param {number} n how many cycles
 * @param {Function} func function to apply
 * @returns {Pattern}
 * @example
 * note("c3 d3 e3 g3").every(4, x=>x.rev())
 */
export const { firstOf, every } = register(['firstOf', 'every'], function (n, func, pat) {
  const pats = Array(n - 1).fill(pat);
  pats.unshift(func(pat));
  return slowcatPrime(...pats);
});

/**
 * Layers the result of the given function(s). Like `superimpose`, but without the original pattern:
 * @param {...any} funcs
 * @name layer
 * @tags combiners
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * "<0 2 4 6 ~ 4 ~ 2 0!3 ~!5>*8"
 *   .layer(x=>x.add("0,2"))
 *   .scale('C minor').note()
 */
Pattern.prototype.layer = function (...funcs) {
  return stack(...funcs.map((func) => func(this)));
};

/**
 * Superimposes the result of the given function(s) on top of the original pattern:
 * @param {...any} funcs
 * @name superimpose
 * @tags combiners
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * "<0 2 4 6 ~ 4 ~ 2 0!3 ~!5>*8"
 *   .superimpose(x=>x.add(2))
 *   .scale('C minor').note()
 */
Pattern.prototype.superimpose = function (...funcs) {
  return this.stack(...funcs.map((func) => func(this)));
};

/**
 * Applies the given function to the pattern. Like layer, but with a single function:
 * @tags combiners
 * @name apply
 * @memberof Pattern.prototype
 * @example
 * "<c3 eb3 g3>".scale('C minor').apply(scaleTranspose("0,2,4")).note()
 */
export const apply = register('apply', function (func, pat) {
  return func(pat);
});

/**
 * Nudge a pattern to start earlier in time. Equivalent of Tidal's <~ operator
 *
 * @tags temporal
 * @name early
 * @memberof Pattern.prototype
 * @param {number | Pattern} cycles number of cycles to nudge left
 * @returns {Pattern}
 * @example
 * "bd ~".stack("hh ~".early(.1)).s()
 */
export const early = register(
  'early',
  function (offset, pat) {
    offset = Fraction(offset);
    return pat.withQueryTime((t) => t.add(offset)).withHapTime((t) => t.sub(offset));
  },
  true,
  true,
);

/**
 * Nudge a pattern to start later in time. Equivalent of Tidal's ~> operator
 *
 * @tags temporal
 * @name late
 * @memberof Pattern.prototype
 * @param {number | Pattern} cycles number of cycles to nudge right
 * @returns {Pattern}
 * @example
 * "bd ~".stack("hh ~".late(.1)).s()
 */
export const late = register(
  'late',
  function (offset, pat) {
    offset = Fraction(offset);
    return pat._early(Fraction(0).sub(offset));
  },
  true,
  true,
);

/**
 * Plays a portion of a pattern, specified by the beginning and end of a time span. The new resulting pattern is played over the time period of the original pattern:
 *
 * @tags temporal
 * @name zoom
 * @memberof Pattern.prototype
 * @example
 * s("bd*2 hh*3 [sd bd]*2 perc").zoom(0.25, 0.75)
 * // s("hh*3 [sd bd]*2") // equivalent
 */
export const zoom = register('zoom', function (s, e, pat) {
  e = Fraction(e);
  s = Fraction(s);
  if (s.gte(e)) {
    return nothing;
  }
  const d = e.sub(s);
  const steps = pat._steps?.mulmaybe(d);
  return pat
    .withQuerySpan((span) => span.withCycle((t) => t.mul(d).add(s)))
    .withHapSpan((span) => span.withCycle((t) => t.sub(s).div(d)))
    .splitQueries()
    .setSteps(steps);
});

export const { zoomArc, zoomarc } = register(['zoomArc', 'zoomarc'], function (a, pat) {
  return pat.zoom(a.begin, a.end);
});

/**
 * Splits a pattern into the given number of slices, and plays them according to a pattern of slice numbers.
 * Similar to `slice`, but slices up patterns rather than sound samples.
 * @tags temporal
 * @param {number} number of slices
 * @param {number} slices to play
 * @memberof Pattern.prototype
 * @example
 * note("0 1 2 3 4 5 6 7".scale('c:mixolydian'))
 * .bite(4, "3 2 1 0")
 * @example
 * sound("bd - bd bd*2, - sd:6 - sd:5 sd:1 - [- sd:2] -, hh [- cp:7]")
 * .bank("RolandTR909").speed(1.2)
 * .bite(4, "0 0 [1 2] <3 2> 0 0 [2 1] 3")
 */
export const bite = register(
  'bite',
  (npat, ipat, pat) => {
    return ipat
      .fmap((i) => (n) => {
        const a = Fraction(i).div(n).mod(1);
        const b = a.add(Fraction(1).div(n));
        return pat.zoom(a, b);
      })
      .appLeft(npat)
      .squeezeJoin();
  },
  false,
);

/**
 * Similar to `struct`, but every hap in the structure pattern plays the next
 * cycle of the main pattern.
 * With a different number of cycles in the main pattern and haps in the
 * structure pattern, this creates an isorhythm.
 *
 * Note: This function works on the assumption that the structure pattern
 * repeats every cycle. If the structure pattern only repeats after multiple
 * cycles, it may skip or repeat certain parts of the melody.
 * @tags temporal
 * @name isobite
 * @synonyms cycleStruct, cyclestruct
 * @memberof Pattern.prototype
 * @param {Pattern} structure structure of the pattern
 * @example
 * "<0 1 2 3 4 5>".isobite("[x - x*2]*2").n().scale("c:major")
 * // the same as "0 - [1 2] 3 - [4 5]".n().scale("c:major")
 *
 * @example
 * "<0 1 2 3 4>".isobite("x - x").n().scale("c:major")
 * // the same as "<[0 - 1] [2 - 3] [4 - 0] [1 - 2] [3 - 4]>".n().scale("c:major")
 *
 * @example
 * // Here the structure pattern repeats after 2 cycles,
 * // so certain haps from the melody are skipped.
 * "<0 1 2 3>".isobite("x x*2".slow(2)).n().scale("c:major")
 * // the same as "<[0] [2 3] [2] [2 3]>".n().scale("c:major")
 *
 * @example
 * // This can be avoided by making the struct pattern 1 cycle,
 * // and slowing the whole pattern down as follows:
 * "<0 1 2 3>".isobite("x x*2").slow(2).n().scale("c:major")
 * // the same as "<[0] [1 2] [3] [0 1] [2] [3 0] [1] [2 3]>".n().scale("c:major")
 */
export const { isobite, cyclestruct, cycleStruct } = register(
  ['isobite', 'cyclestruct', 'cycleStruct'],
  (structure, pat) => {
    const structPat = new Pattern((state) => {
      const haps_cycle = structure
        .withQuerySpan((span) => span.begin.wholeCycle())
        .query(state)
        .filter((hap) => hap.value != 0)
        .sort((a, b) => a.whole.begin - b.whole.begin)
        .map((hap, i) => hap.withValue((_) => i));

      const haps = [];
      for (const hap of haps_cycle) {
        const new_part = state.span.intersection(hap.part);
        if (new_part) {
          haps.push(new Hap(hap.whole, new_part, hap.value, hap.context));
        }
      }
      return haps;
    }).splitQueries();

    const stepsPattern = new Pattern((state) => {
      const nrHaps = structure
        .withQuerySpan((span) => span.begin.wholeCycle())
        .query(state)
        .filter((hap) => hap.value != 0).length;
      return [new Hap(state.span.begin.wholeCycle(), state.span, nrHaps, {})];
    }).splitQueries();

    return pat.fast(stepsPattern).bite(stepsPattern, structPat);
  },
  false,
);

/**
 * Selects the given fraction of the pattern and repeats that part to fill the remainder of the cycle.
 * @tags temporal
 * @param {number} fraction fraction to select
 * @name linger
 * @memberof Pattern.prototype
 * @example
 * s("lt ht mt cp, [hh oh]*2").linger("<1 .5 .25 .125>")
 */
export const linger = register(
  'linger',
  function (t, pat) {
    if (t == 0) {
      return silence;
    } else if (t < 0) {
      return pat._zoom(t.add(1), 1)._slow(t);
    }
    return pat._zoom(0, t)._slow(t);
  },
  true,
  true,
);

/**
 * Samples the pattern at a rate of n events per cycle. Useful for turning a continuous pattern into a discrete one.
 * @tags temporal
 * @name segment
 * @synonyms seg
 * @param {number} segments number of segments per cycle
 * @memberof Pattern.prototype
 * @example
 * note(saw.range(40,52).segment(24))
 */
export const { segment, seg } = register(['segment', 'seg'], function (rate, pat) {
  return pat.struct(pure(true)._fast(rate)).setSteps(rate);
});

/**
 * The function `swingBy x n` breaks each cycle into `n` slices, and then delays events in the second half of each slice by the amount `x`, which is relative to the size of the (half) slice. So if `x` is 0 it does nothing, `0.5` delays for half the note duration, and 1 will wrap around to doing nothing again. The end result is a shuffle or swing-like rhythm
 * @tags temporal
 * @param {number} subdivision
 * @param {number} offset
 * @name swingBy
 * @memberof Pattern.prototype
 * @example
 * s("hh*8").swingBy(1/3, 4)
 */
export const swingBy = register('swingBy', (swing, n, pat) =>
  pat.inside(n, late(stack(seq(0, silence), seq(silence, swing / 2).late(swing / 2)))),
);

/**
 * Shorthand for swingBy with 1/3:
 * @tags temporal
 * @param {number} subdivision
 * @name swing
 * @memberof Pattern.prototype
 * @example
 * s("hh*8").swing(4)
 * // s("hh*8").swingBy(1/3, 4)
 */
export const swing = register('swing', (n, pat) => pat.swingBy(1 / 3, n));

/**
 * Swaps 1s and 0s in a binary pattern.
 * @tags temporal
 * @name invert
 * @synonyms inv
 * @memberof Pattern.prototype
 * @example
 * s("bd").struct("1 0 0 1 0 0 1 0".lastOf(4, invert))
 */
export const { invert, inv } = register(
  ['invert', 'inv'],
  function (pat) {
    // Swap true/false in a binary pattern
    return pat.fmap((x) => !x);
  },
  true,
  true,
);

/**
 * Applies the given function whenever the given pattern is in a true state.
 * @tags temporal
 * @name when
 * @memberof Pattern.prototype
 * @param {Pattern} binary_pat
 * @param {Function} func
 * @returns {Pattern}
 * @example
 * "c3 eb3 g3".when("<0 1>/2", x=>x.sub("5")).note()
 */
export const when = register('when', function (on, func, pat) {
  return on ? func(pat) : pat;
});

/**
 * Superimposes the function result on top of the original pattern, delayed by the given time.
 * @tags temporal
 * @name off
 * @memberof Pattern.prototype
 * @param {Pattern | number} time offset time
 * @param {Function} func function to apply
 * @returns {Pattern}
 * @example
 * "c3 eb3 g3".off(1/8, x=>x.add(7)).note()
 */
export const off = register('off', function (time_pat, func, pat) {
  return stack(pat, func(pat.late(time_pat)));
});

/**
 * Returns a new pattern where every other cycle is played once, twice as
 * fast, and offset in time by one quarter of a cycle. Creates a kind of
 * breakbeat feel.
 * @name brak
 * @tags temporal
 * @returns {Pattern}
 * @memberof Pattern.prototype
 * @example
 * s("bd hh!2 rim").brak()
 */
export const brak = register('brak', function (pat) {
  return pat.when(slowcat(false, true), (x) => fastcat(x, silence)._late(0.25));
});

/**
 * Reverse all cycles in a pattern. See also `revv` for reversing a whole pattern.
 *
 * @tags temporal
 * @name rev
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * note("c d e g").rev()
 */
export const rev = register(
  'rev',
  function (pat) {
    const query = function (state) {
      const span = state.span;
      const cycle = span.begin.sam();
      const next_cycle = span.begin.nextSam();
      const reflect = function (to_reflect) {
        const reflected = to_reflect.withTime((time) => cycle.add(next_cycle.sub(time)));
        // [reflected.begin, reflected.end] = [reflected.end, reflected.begin] -- didn't work
        const tmp = reflected.begin;
        reflected.begin = reflected.end;
        reflected.end = tmp;
        return reflected;
      };
      const haps = pat.query(state.setSpan(reflect(span)));
      return haps.map((hap) => hap.withSpan(reflect));
    };
    return new Pattern(query).splitQueries();
  },
  false,
  true,
);

/**
 * Reverse a whole pattern. See also `rev` for reversing each cycle.
 *
 * @name revv
 * @tags temporal
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * // This is the same as `<[g e] [d c]>`. If `rev()` is used, you get
 * // the same as `<[d c] [g e]>`, where each cycle reverses, but the order of
 * // cycles stays the same.
 * note("<[c d] [e g]>").revv()
 */
export const revv = register('revv', function (pat) {
  const negateSpan = (span) => new TimeSpan(Fraction(0).sub(span.end), Fraction(0).sub(span.begin));
  return pat.withQuerySpan(negateSpan).withHapSpan(negateSpan);
});

/** Like press, but allows you to specify the amount by which each
 * event is shifted. pressBy(0.5) is the same as press, while
 * pressBy(1/3) shifts each event by a third of its timespan.
 * @tags temporal
 * @memberof Pattern.prototype
 * @example
 * stack(s("hh*4"),
 *       s("bd mt sd ht").pressBy("<0 0.5 0.25>")
 *      ).slow(2)
 */
export const pressBy = register('pressBy', function (r, pat) {
  return pat.fmap((x) => pure(x).compress(r, 1)).squeezeJoin();
});

/**
 * Syncopates a rhythm, by shifting each event halfway into its timespan.
 * @tags temporal
 * @memberof Pattern.prototype
 * @example
 * stack(s("hh*4"),
 *       s("bd mt sd ht").every(4, press)
 *      ).slow(2)
 */
export const press = register('press', function (pat) {
  return pat._pressBy(0.5);
});

/**
 * Silences a pattern.
 * @tags temporal
 * @returns {Pattern}
 * @example
 * stack(
 *   s("bd").hush(),
 *   s("hh*3")
 * )
 */
Pattern.prototype.hush = function () {
  return silence;
};

/**
 * Applies `rev` to a pattern every other cycle, so that the pattern alternates between forwards and backwards.
 * @tags temporal
 * @name palindrome
 * @memberof Pattern.prototype
 * @example
 * note("c d e g").palindrome()
 */
export const palindrome = register(
  'palindrome',
  function (pat) {
    return pat.lastOf(2, rev);
  },
  true,
  true,
);

/**
 * Superimpose and offset multiple times, applying the given function each time.
 * @tags temporal, functional
 * @name echoWith
 * @synonyms echowith, stutWith, stutwith
 * @param {number} times how many times to repeat
 * @param {number} time cycle offset between iterations
 * @param {Function} func function to apply, given the pattern and the iteration index
 * @memberof Pattern.prototype
 * @example
 * "<0 [2 4]>"
 * .echoWith(4, 1/8, (p,n) => p.add(n*2))
 * .scale("C:minor").note()
 */
export const { echoWith, echowith, stutWith, stutwith } = register(
  ['echoWith', 'echowith', 'stutWith', 'stutwith'],
  function (times, time, func, pat) {
    return stack(...listRange(0, times - 1).map((i) => func(pat.late(Fraction(time).mul(i)), i)));
  },
);

export const applyN = register('applyN', function (n, func, p) {
  let result = p;
  for (let i = 0; i < n; i++) {
    result = func(result);
  }
  return result;
});

/**
 * The plyWith function repeats each event the given number of times, applying the given function to each event.\n
 * @tags temporal
 * @name plyWith
 * @synonyms plywith
 * @param {number} factor how many times to repeat
 * @param {Function} func function to apply, given the pattern
 * @memberof Pattern.prototype
 * @example
 * "<0 [2 4]>"
 * .plyWith(4, (p) => p.add(2))
 * .scale("C:minor").note()
 */
export const plyWith = register(['plyWith', 'plywith'], function (factor, func, pat) {
  const result = pat
    .fmap((x) => cat(...listRange(0, factor - 1).map((i) => applyN(i, func, x)))._fast(factor))
    .squeezeJoin();
  result._steps = Fraction(factor).mulmaybe(pat._steps);
  return result;
});

/**
 * The plyForEach function repeats each event the given number of times, applying the given function to each event.
 * This version of ply uses the iteration index as an argument to the function, similar to echoWith.
 * @tags temporal
 * @name plyForEach
 * @synonyms plyforeach
 * @param {number} factor how many times to repeat
 * @param {Function} func function to apply, given the pattern and the iteration index
 * @memberof Pattern.prototype
 * @example
 * "<0 [2 4]>"
 * .plyForEach(4, (p,n) => p.add(n*2))
 * .scale("C:minor").note()
 */
export const plyForEach = register(['plyForEach', 'plyforeach'], function (factor, func, pat) {
  const result = pat
    .fmap((x) => cat(cat(pure(x), ...listRange(1, factor - 1).map((i) => func(pure(x), i))))._fast(factor))
    .squeezeJoin();
  result._steps = Fraction(factor).mulmaybe(pat._steps);
  return result;
});

/**
 * Divides a pattern into a given number of subdivisions, plays the subdivisions in order, but increments the starting subdivision each cycle. The pattern wraps to the first subdivision after the last subdivision is played.
 * @tags temporal
 * @name iter
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * note("0 1 2 3".scale('A minor')).iter(4)
 */

const _iter = function (times, pat, back = false) {
  times = Fraction(times);
  return slowcat(
    ...listRange(0, times.sub(1)).map((i) =>
      back ? pat.late(Fraction(i).div(times)) : pat.early(Fraction(i).div(times)),
    ),
  );
};

export const iter = register(
  'iter',
  function (times, pat) {
    return _iter(times, pat, false);
  },
  true,
  true,
);

/**
 * Like `iter`, but plays the subdivisions in reverse order. Known as iter' in tidalcycles
 * @tags temporal
 * @name iterBack
 * @synonyms iterback
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * note("0 1 2 3".scale('A minor')).iterBack(4)
 */
export const { iterBack, iterback } = register(
  ['iterBack', 'iterback'],
  function (times, pat) {
    return _iter(times, pat, true);
  },
  true,
  true,
);

/**
 * Repeats each cycle the given number of times.
 * @tags temporal
 * @name repeatCycles
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * note(irand(12).add(34)).segment(4).repeatCycles(2).s("gm_acoustic_guitar_nylon")
 */
export const { repeatCycles } = register(
  'repeatCycles',
  function (n, pat) {
    return new Pattern(function (state) {
      const cycle = state.span.begin.sam();
      const source_cycle = cycle.div(n).sam();
      const delta = cycle.sub(source_cycle);
      state = state.withSpan((span) => span.withTime((spant) => spant.sub(delta)));
      return pat.query(state).map((hap) => hap.withSpan((span) => span.withTime((spant) => spant.add(delta))));
    }).splitQueries();
  },
  true,
  true,
);

/**
 * Divides a pattern into a given number of parts, then cycles through those parts in turn, applying the given function to each part in turn (one part per cycle).
 * @param {number} n
 * @param {Function} func
 * @param {Pattern} pat
 * @param {boolean} [back=false]
 * @param {boolean} [fast=false]
 * @tags temporal, functional
 * @name chunk
 * @synonyms slowChunk, slowchunk
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * "0 1 2 3".chunk(4, x=>x.add(7))
 * .scale("A:minor").note()
 */
const _chunk = function (n, func, pat, back = false, fast = false) {
  const binary = Array(n - 1).fill(false);
  binary.unshift(true);
  // Invert the 'back' because we want to shift the pattern forwards,
  // and so time backwards
  const binary_pat = _iter(n, sequence(...binary), !back);
  if (!fast) {
    pat = pat.repeatCycles(n);
  }
  return pat.when(binary_pat, func);
};

export const { chunk, slowchunk, slowChunk } = register(
  ['chunk', 'slowchunk', 'slowChunk'],
  function (n, func, pat) {
    return _chunk(n, func, pat, false, false);
  },
  true,
  true,
);

/**
 * Like `chunk`, but cycles through the parts in reverse order. Known as chunk' in tidalcycles
 * @tags temporal
 * @name chunkBack
 * @synonyms chunkback
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * "0 1 2 3".chunkBack(4, x=>x.add(7))
 * .scale("A:minor").note()
 */
export const { chunkBack, chunkback } = register(
  ['chunkBack', 'chunkback'],
  function (n, func, pat) {
    return _chunk(n, func, pat, true);
  },
  true,
  true,
);

/**
 * Like `chunk`, but the cycles of the source pattern aren't repeated
 * for each set of chunks.
 * @tags temporal
 * @name fastChunk
 * @synonyms fastchunk
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * "<0 8> 1 2 3 4 5 6 7"
 * .scale("C2:major").note()
 * .fastChunk(4, x => x.color('red')).slow(2)
 */
export const { fastchunk, fastChunk } = register(
  ['fastchunk', 'fastChunk'],
  function (n, func, pat) {
    return _chunk(n, func, pat, false, true);
  },
  true,
  true,
);

/**
 * Like `chunk`, but the function is applied to a looped subcycle of the source pattern.
 * @tags temporal
 * @name chunkInto
 * @synonyms chunkinto
 * @memberof Pattern.prototype
 * @example
 * sound("bd sd ht lt bd - cp lt").chunkInto(4, hurry(2))
 *   .bank("tr909")
 */
export const { chunkinto, chunkInto } = register(['chunkinto', 'chunkInto'], function (n, func, pat) {
  return pat.into(fastcat(true, ...Array(n - 1).fill(false))._iterback(n), func);
});

/**
 * Like `chunkInto`, but moves backwards through the chunks.
 * @tags temporal
 * @name chunkBackInto
 * @synonyms chunkbackinto
 * @memberof Pattern.prototype
 * @example
 * sound("bd sd ht lt bd - cp lt").chunkInto(4, hurry(2))
 *   .bank("tr909")
 */
export const { chunkbackinto, chunkBackInto } = register(['chunkbackinto', 'chunkBackInto'], function (n, func, pat) {
  return pat.into(
    fastcat(true, ...Array(n - 1).fill(false))
      ._iter(n)
      ._early(1),
    func,
  );
});

// TODO - redefine elsewhere in terms of mask
export const bypass = register(
  'bypass',
  function (on, pat) {
    on = Boolean(parseInt(on));
    return on ? silence : pat;
  },
  true,
  true,
);

/**
 * Loops the pattern inside an `offset` for `cycles`.
 * If you think of the entire span of time in cycles as a ribbon, you can cut a single piece and loop it.
 * @tags temporal
 * @name ribbon
 * @synonyms rib
 * @param {number} offset start point of loop in cycles
 * @param {number} cycles loop length in cycles
 * @memberof Pattern.prototype
 * @example
 * note("<c d e f>").ribbon(1, 2)
 * @example
 * // Looping a portion of randomness
 * n(irand(8).segment(4)).scale("c:pentatonic").ribbon(1337, 2)
 * @example
 * // rhythm generator
 * s("bd!16?").ribbon(29,.5)
 */
export const { ribbon, rib } = register(['ribbon', 'rib'], (offset, cycles, pat) =>
  pat.early(offset).restart(pure(1).slow(cycles)),
);

/**
 * Tags each Hap with an identifier. Good for filtering. The function populates Hap.context.tags (Array).
 * @name tag
 * @tags temporal
 * @param {string} tag anything unique
 * @returns {Pattern}
 * @memberof Pattern.prototype
 * @example
 * s("saw!16").note("F1")
 *   .lpf(tri.range(40, 80).slow(4)).lpenv(5).lpq(4).lpd(0.15)
 *   .when(rand.late(0.1).gte(0.5), x => x.transpose("12").tag('altered'))
 *   .when(rand.late(0.2).gte(0.5), x => x.s("square").tag('altered'))
 *   .when("<0 1>", x => x.filter((hap) => hap.hasTag('altered')))
 */
Pattern.prototype.tag = function (tag) {
  return this.withContext((ctx) => ({ ...ctx, tags: (ctx.tags || []).concat([tag]) }));
};

/**
 * Filters haps using the given function
 * @name filter
 * @tags temporal, functional
 * @param {Function} test function to test Hap
 * @memberof Pattern.prototype
 * @example
 * s("hh!7 oh").filter(hap => hap.value.s === 'hh')
 */
export const filter = register('filter', (test, pat) => pat.withHaps((haps) => haps.filter(test)));

/**
 * Filters haps by their begin time
 * @name filterWhen
 * @tags temporal, functional
 * @param {Function} test function to test Hap.whole.begin
 * @memberof Pattern.prototype
 * @example
 * oneCycle: s("bd*4").filterWhen((t) => t < 1)
 */
export const filterWhen = register('filterWhen', (test, pat) => pat.filter((h) => test(h.whole.begin)));

/**
 * Use within to apply a function to only a part of a pattern.
 * @name within
 * @tags temporal, functional
 * @param {number} start start within cycle (0 - 1)
 * @param {number} end end within cycle (0 - 1). Must be > start
 * @param {Function} func function to be applied to the sub-pattern
 * @memberof Pattern.prototype
 */
export const within = register('within', (a, b, fn, pat) =>
  stack(
    fn(pat.filterWhen((t) => t.cyclePos() >= a && t.cyclePos() <= b)),
    pat.filterWhen((t) => t.cyclePos() < a || t.cyclePos() > b),
  ),
);

const __beat = (join) => (t, div, pat) => {
  t = Fraction(t).mod(div);
  div = Fraction(div);
  const b = t.div(div);
  const e = t.add(1).div(div);
  return join(pat.fmap((x) => pure(x)._compress(b, e)));
};

/**
 * Changes the structure of a pattern by dividing the cycle into equal segments (total number of beats) and allowing to specify at which segment (beat) the pattern is played.
 * @param {number[] | Pattern} beat - sections of the beat that should play the sound. Multiple beats can be stacked in a pattern
 * @param {number} number of total beats to divide the cycle into
 * @name beat
 * @tags temporal
 * @returns {Pattern}
 * @memberof Pattern.prototype
 * @example
 * s("bd").beat("0,7,10", 16)
 * @example
 * s("sd").beat("4,12", 16)
 * @example
 * s("sd").beat("0,3,6", 8)
 * //same as
 * s("sd - - sd - - sd -")
 */
export const { beat } = register(
  ['beat'],
  __beat((x) => x.innerJoin()),
);

export const _morph = (from, to, by) => {
  by = Fraction(by);
  const dur = Fraction(1).div(from.length);
  const positions = (list) => {
    const result = [];
    for (const [pos, value] of list.entries()) {
      if (value) {
        result.push([Fraction(pos).div(list.length), value]);
      }
    }
    return result;
  };
  const arcs = zipWith(
    ([posa, valuea], [posb, valueb]) => {
      const b = by.mul(posb - posa).add(posa);
      const e = b.add(dur);
      return new TimeSpan(b, e);
    },
    positions(from),
    positions(to),
  );
  function query(state) {
    const cycle = state.span.begin.sam();
    const cycleArc = state.span.cycleArc();
    const result = [];
    for (const whole of arcs) {
      const part = whole.intersection(cycleArc);
      if (part !== undefined) {
        result.push(
          new Hap(
            whole.withTime((x) => x.add(cycle)),
            part.withTime((x) => x.add(cycle)),
            true,
          ),
        );
      }
    }
    return result;
  }
  return new Pattern(query).splitQueries();
};

/**
 * Takes two binary rhythms represented as lists of 1s and 0s, and a number
 * between 0 and 1 that morphs between them. The two lists should contain the same
 * number of true values.
 * @param {Pattern | number[]} frompat
 * @param {Pattern | number[]} topat
 * @param {Pattern | number} bypat
 * @returns {Pattern}
 * @example
 * sound("hh").struct(morph([1,0,1,0,1,0,1,0], // straight rhythm
 *                          [1,1,0,1,0,1,0], // wonky rhythm
 *                          0.25 // creates a slightly wonky rhythm
 *                         )
 *                   )
 * @example
 * sound("hh").struct(morph("1:0:1:0:1:0:1:0", // straight rhythm
 *                          "1:1:0:1:0:1:0", // wonky rhythm
 *                          sine.slow(8) // slowly morph between the rhythms
 *                         )
 *                   )
 * @tags temporal
 */
export const morph = (frompat, topat, bypat) => {
  frompat = reify(frompat);
  topat = reify(topat);
  bypat = reify(bypat);
  return frompat.innerBind((from) => topat.innerBind((to) => bypat.innerBind((by) => _morph(from, to, by))));
};

// TODO: Reinstate weave and weaveWith, since they are fun to play with
/*
 * Takes a time duration followed by one or more patterns, and shifts the given patterns in time, so they are
 * distributed equally over the given time duration. They are then combined with the pattern 'weave' is called on, after it has been stretched out (i.e. slowed down by) the time duration.
 * @name weave
 * @memberof Pattern.prototype
 * @example pan(saw).weave(4, s("bd(3,8)"), s("~ sd"))
 * @example n("0 1 2 3 4 5 6 7").weave(8, s("bd(3,8)"), s("~ sd"))

addToPrototype('weave', function (t, ...pats) {
  return this.weaveWith(t, ...pats.map((x) => set.out(x)));
});

*/
/*
 * Like 'weave', but accepts functions rather than patterns, which are applied to the pattern.
 * @name weaveWith
 * @memberof Pattern.prototype

addToPrototype('weaveWith', function (t, ...funcs) {
  const pat = this;
  const l = funcs.length;
  t = Fraction(t);
  if (l == 0) {
    return silence;
  }
  return stack(...funcs.map((func, i) => pat.inside(t, func).early(Fraction(i).div(l))))._slow(t);
});
*/

//////////////////////////////////////////////////////////////////////
// functions relating to chords/patterns of lists/lists of patterns

// returns Array<Hap[]> where each list of haps satisfies eq
function groupHapsBy(eq, haps) {
  let groups = [];
  haps.forEach((hap) => {
    const match = groups.findIndex(([other]) => eq(hap, other));
    if (match === -1) {
      groups.push([hap]);
    } else {
      groups[match].push(hap);
    }
  });
  return groups;
}

// congruent haps = haps with equal spans
const congruent = (a, b) => a.spanEquals(b);
// Pattern<Hap<T>> -> Pattern<Hap<T[]>>
// returned pattern contains arrays of congruent haps
Pattern.prototype.collect = function () {
  return this.withHaps((haps) =>
    groupHapsBy(congruent, haps).map((_haps) => new Hap(_haps[0].whole, _haps[0].part, _haps, {})),
  );
};

/**
 * Selects indices in in stacked notes.
 * @tags temporal
 * @name arpWith
 * @memberof Pattern.prototype
 * @example
 * note("<[c,eb,g]!2 [c,f,ab] [d,f,ab]>")
 * .arpWith(haps => haps[2])
 * */
export const arpWith = register('arpWith', (func, pat) => {
  return pat
    .collect()
    .fmap((v) => reify(func(v)))
    .innerJoin()
    .withHap((h) => new Hap(h.whole, h.part, h.value.value, h.combineContext(h.value)));
});

/**
 * Selects indices in in stacked notes.
 * @tags temporal
 * @name arp
 * @memberof Pattern.prototype
 * @example
 * note("<[c,eb,g]!2 [c,f,ab] [d,f,ab]>")
 * .arp("0 [0,2] 1 [0,2]")
 * */
export const arp = register(
  'arp',
  (indices, pat) => pat.arpWith((haps) => reify(indices).fmap((i) => haps[_mod(i, haps.length)])),
  false,
);
