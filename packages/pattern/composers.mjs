/*
composers.mjs - Top-level functions that combine multiple patterns into a single pattern
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/composers.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import Fraction, { lcm } from './fraction.mjs';
import { Pattern } from './pattern.mjs';
import { reify, silence, pure } from './atoms.mjs';
import { _mod, curry } from './util.mjs';
import { errorLogger } from './logger.mjs';

/**
 * The given items are played at the same time at the same length.
 *
 * @param {...any} pats
 * @tags combiners
 * @returns {Pattern}
 * @name stack
 * @memberof Pattern.prototype
 * @synonyms polyrhythm, pr
 * @example
 * stack("g3", "b3", ["e4", "d4"]).note()
 * // "g3,b3,[e4 d4]".note()
 *
 * @example
 * // As a chained function:
 * s("hh*4").stack(
 *   note("c4(5,8)")
 * )
 */
export function stack(...pats) {
  // Array test here is to avoid infinite recursions..
  pats = pats.map((pat) => (Array.isArray(pat) ? sequence(...pat) : reify(pat)));
  const query = (state) =>
    pats
      .map((pat) => {
        if (state.controls.propagateExceptions) {
          // In tests, we want exceptions to propagate to actually catch problems
          // and to see the proper stack trace in the test result.
          return pat.query(state);
        } else {
          try {
            // An error occurring in one part of the stack should not break
            // playback of the other parts of the stack.
            return pat.query(state);
          } catch (e) {
            errorLogger(e);
            return [];
          }
        }
      })
      .flat();
  const result = new Pattern(query);
  result._steps = lcm(...pats.map((pat) => pat._steps));
  return result;
}
// aliases
export const polyrhythm = stack;
export const pr = stack;

/**
 * Takes a list of patterns, and returns a pattern of lists.
 * @global
 * @param {Pattern[]} pats
 * @returns {Pattern}
 * @tags temporal
 */
export function sequenceP(pats) {
  let result = pure([]);
  for (const pat of pats) {
    result = result.bind((list) => pat.fmap((v) => list.concat([v])));
  }
  return result;
}

export function sequence(...pats) {
  return fastcat(...pats);
}

/** Like **cat**, but the items are crammed into one cycle.
 * @tags combiners
 * @synonyms fastcat, sequence
 * @example
 * seq("e5", "b4", ["d5", "c5"]).note()
 * // "e5 b4 [d5 c5]".note()
 *
 * @example
 * // As a chained function:
 * s("hh*4").seq(
 *   note("c4(5,8)")
 * )
 */

export function seq(...pats) {
  return fastcat(...pats);
}

/**
 * Concatenation: combines a list of patterns, switching between them successively, one per cycle.
 *
 * @param {...any} pats
 * @tags combiners
 * @returns {Pattern}
 * @synonyms cat
 * @example
 * slowcat("e5", "b4", ["d5", "c5"])
 *
 */

export function slowcat(...pats) {
  // Array test here is to avoid infinite recursions..
  pats = pats.map((pat) => (Array.isArray(pat) ? fastcat(...pat) : reify(pat)));

  if (!pats.length) {
    return silence;
  } else if (pats.length == 1) {
    return pats[0];
  }

  const query = function (state) {
    const span = state.span;
    const pat_n = _mod(span.begin.sam(), pats.length);
    const pat = pats[pat_n];
    // A bit of maths to make sure that cycles from constituent patterns aren't skipped.
    // For example if three patterns are slowcat-ed, the fourth cycle of the result should
    // be the second (rather than fourth) cycle from the first pattern.
    const offset = span.begin.floor().sub(span.begin.div(pats.length).floor());
    return pat.withHapTime((t) => t.add(offset)).query(state.setSpan(span.withTime((t) => t.sub(offset))));
  };
  const steps = lcm(...pats.map((x) => x._steps));
  return new Pattern(query).splitQueries().setSteps(steps);
}

/** Concatenation: combines a list of patterns, switching between them successively, one per cycle. Unlike slowcat, this version will skip cycles.
 * @global
 * @tags combiners
 * @param {...any} pats The items to concatenate
 * @returns {Pattern}
 */
export function slowcatPrime(...pats) {
  if (!pats.length) {
    return silence;
  }
  pats = pats.map(reify);
  const query = function (state) {
    const pat_n = _mod(Math.floor(state.span.begin), pats.length);
    const pat = pats[pat_n];
    return pat.query(state);
  };
  return new Pattern(query).splitQueries();
}
/** The given items are con**cat**enated, where each one takes one cycle.
 *
 * @tags combiners
 * @param {...any} pats The items to concatenate
 * @synonyms slowcat
 * @returns {Pattern}
 * @example
 * cat("e5", "b4", ["d5", "c5"]).note()
 * // "<e5 b4 [d5 c5]>".note()
 *
 * @example
 * // As a chained function:
 * s("hh*4").cat(
 *    note("c4(5,8)")
 * )
 */

export function cat(...pats) {
  return slowcat(...pats);
}
/**
 * Similarly to `arrange`, allows you to arrange multiple patterns together over multiple cycles.
 * Unlike `arrange`, you specify a start and stop time for each pattern rather than duration, which
 * means that patterns can overlap.
 * @param {...any} parts
 * @tags combiners
 * @returns {Pattern}
 * @example
 * seqPLoop(
 * [0, 2, "bd(3,8)"],
 * [1, 3, "cp(3,8)"]
 * ).sound()
 */

export function seqPLoop(...parts) {
  let total = Fraction(0);
  const pats = [];
  for (let part of parts) {
    if (part.length == 2) {
      part.unshift(total);
    }
    total = part[1];
  }

  return stack(
    ...parts.map(([start, stop, pat]) =>
      pure(reify(pat)).compress(Fraction(start).div(total), Fraction(stop).div(total)),
    ),
  )
    .slow(total)
    .innerJoin(); // or resetJoin or restartJoin ??
}
export function fastcat(...pats) {
  let result = slowcat(...pats);
  if (pats.length > 1) {
    result = result._fast(pats.length);
    result._steps = pats.length;
  }
  if (pats.length == 1 && pats[0].__steps_source) {
    pats._steps = pats[0]._steps;
  }
  return result;
}

/**
 * Turns a list of patterns into a single pattern which outputs list-values
 *
 * @param {Pattern[]} pats
 * @name parray
 * @tags combiners
 * @returns {Pattern}
 */
export const parray = (pats) => {
  const pack = (...xs) => xs;
  let acc = pure(curry(pack, pats.length));
  for (const p of pats) acc = acc.appBoth(reify(p));
  return acc;
};

const multiPatternFunctions = {
  stack,
  sequence,
  seq,
  cat,
  fastcat,
  slowcat,
  slowcatPrime,
};

for (const [name, func] of Object.entries(multiPatternFunctions)) {
  Pattern.prototype[name] = function (...pats) {
    return func(this, ...pats);
  };
}
