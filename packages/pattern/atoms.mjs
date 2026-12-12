/*
atoms.mjs - The most basic pattern construction functions
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/atoms.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import Hap from './hap.mjs';
import Fraction from './fraction.mjs';
import { Pattern, isPattern } from './pattern.mjs';

/**
 * Does absolutely nothing, but with a given metrical 'steps'
 * @name gap
 * @tags generators
 * @param  {number} steps
 * @returns {Pattern}
 * @example
 * gap(3) // "~@3"
 */
export const gap = (steps) => new Pattern(() => [], steps);

/**
 * Does absolutely nothing..
 * @name silence
 * @tags generators
 * @example
 * silence // "~"
 */
export const silence = gap(1);

/**
 * Like silence, but with a 'steps' (relative duration) of 0
 * @name nothing
 * @tags generators
 * @example
 * nothing
 */
export const nothing = gap(0);

/**
 * A discrete value that repeats once per cycle.
 * See also {@link steady}
 *
 * @global
 * @param {number} value
 * @tags generators
 * @returns {Pattern}
 * @example
 * pure('e4') // "e4"
 * @noAutocomplete
 */
export function pure(value) {
  function query(state) {
    return state.span.spanCycles.map((subspan) => new Hap(Fraction(subspan.begin).wholeCycle(), subspan, value));
  }
  const result = new Pattern(query, 1);
  result.__pure = value;
  return result;
}

/**
 * A `signal` consisting of a constant value. Similar to {@link pure}, except that function
 * creates a pattern with one event per cycle, whereas 'steady' patterns don't have
 * a discrete structure.
 *
 * @param {*} value The constant value of the resulting pattern
 * @returns {Pattern}
 */
export function steady(value) {
  return new Pattern((state) => [new Hap(undefined, state.span, value)]);
}

let stringParser;

// parser is expected to turn a string into a pattern
// if set, the reify function will parse all strings with it
// intended to use with mini to automatically interpret all strings as mini notation
export const setStringParser = (parser) => (stringParser = parser);

/**
 * Turns something into a pattern via pure(), unless it's already a pattern. If a string parser is set via {@link setStringParser}, that is used to reify strings.
 * @param {*} thing
 * @returns {Pattern}
 */
export function reify(thing) {
  // Turns something into a pattern, unless it's already a pattern
  if (isPattern(thing)) {
    return thing;
  }
  if (stringParser && typeof thing === 'string') {
    return stringParser(thing);
  }
  return pure(thing);
}
