/*
operators.mjs - Pattern operator functions with multiple alignments
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/operators.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { isFraction } from './fraction.mjs';
import { Pattern } from './pattern.mjs';
import { reify } from './atoms.mjs';
import { sequence } from './composers.mjs';
import { numeralArgs, _mod, curry } from './util.mjs';
import { unionWithObj } from './value.mjs';

//////////////////////////////////////////////////////////////////////
// compose matrix functions

const ALIGNMENTS = {
  in(self, other, func) {
    return self.fmap(func).appLeft(reify(other));
  },
  out(self, other, func) {
    return self.fmap(func).appRight(reify(other));
  },
  mix(self, other, func) {
    return self.fmap(func).appBoth(reify(other));
  },
  squeeze(self, other, func) {
    const otherPat = reify(other);
    return self.fmap((a) => otherPat.fmap((b) => func(a)(b))).squeezeJoin();
  },
  squeezeOut(self, other, func) {
    const otherPat = reify(other);
    return otherPat.fmap((a) => self.fmap((b) => func(b)(a))).squeezeJoin();
  },
  reset(self, other, func) {
    const otherPat = reify(other);
    return otherPat.fmap((b) => self.fmap((a) => func(a)(b))).resetJoin();
  },
  restart(self, other, func) {
    const otherPat = reify(other);
    return otherPat.fmap((b) => self.fmap((a) => func(a)(b))).restartJoin();
  },
  poly(self, other, func) {
    const otherPat = reify(other);
    return self.fmap((b) => otherPat.fmap((a) => func(a)(b))).polyJoin();
  },
};
// Add squeezein alias for squeeze
ALIGNMENTS.squeezein = ALIGNMENTS.squeeze;

let DEFAULT_ALIGNMENT = 'in';
const ALIGNMENT_KEYS = Object.keys(ALIGNMENTS).map((how) => how.toLowerCase());

/**
 * Sets the default method of combining events from two patterns (aka [alignment](https://strudel.cc/technical-manual/alignment/)) in Strudel.
 * The default method is 'in', meaning that patterns to the left will (typically) dictate the event timings when combined with patterns to the right.
 * By changing alignment to 'out', the opposite will happen. With 'mix', they will combine their event timings.
 *
 * Note that we say the _default_ method, because alignments can also be set explicitly with calls like
 * 'add.mix', 'set.squeeze', etc.
 *
 * @param {string} alignment Default join method to use. Options: 'in', 'out', 'mix', 'squeeze', 'squeezeout', 'reset', 'restart', 'poly'
 * @tags combiners
 * @example
 * setDefaultJoin('mix') // also try 'in', 'out', 'squeeze', etc.
 * s("saw").vel("1 0.5").note("F A C E").delay("0 0.2 0.3")
 */
export const setDefaultJoin = (alignment) => {
  alignment = alignment?.toLowerCase();
  if (DEFAULT_ALIGNMENT !== alignment && ALIGNMENT_KEYS.includes(alignment)) {
    DEFAULT_ALIGNMENT = alignment;
    setupAlignments();
  }
};

const checkArity = (name, args, expected) => {
  if (args.length !== expected) {
    throw new Error(`.${name}() expects ${expected} ${expected === 1 ? 'input' : 'inputs'} but got ${args.length}.`);
  }
};

// pattern operators
const OPERATORS = {
  /**
   * When called on a pattern `a`, with a input pattern `b` (`a.set(b)`),
   * combines `a` and `b` such that anything defined in `b`
   * and anything defined in `a` that is *not* defined in `b`
   * will be in the resulting pattern.
   *
   * The structure is maintained from `a`,
   * because the default pattern alignment is `in`,
   * see the section on `Pattern Alignment`
   * in the technical manual in the docs
   *
   * This is the inverse of `keep`
   *
   * See examples below
   * @name set
   * @param {Pattern} a
   * @param {Pattern} b
   * @returns {Pattern}
   * @memberof Pattern.prototype
   * @tags internals, combiners
   * @example
   * // because input pattern has `s` set,
   * // it overrides the "sine" declared earlier
   * note("c a f e").s("sine").set(s("triangle"))
   */
  set: (a, b) => b,
  /**
   * When called on a pattern `a`, with a input pattern `b` (`a.keep(b)`),
   * combines `a` and `b` such that anything defined in `a`,
   * and anything defined in `b` that is *not* defined in `a`
   * will be in the resulting pattern
   *
   * The structure is maintained from `a`,
   * because the default pattern alignment is `in`,
   * see the section on `Pattern Alignment`
   * in the technical manual in the docs
   *
   * This is the inverse of `set`
   *
   * See examples below
   * @name keep
   * @param {Pattern} a
   * @memberof Pattern.prototype
   * @returns {Pattern}
   * @tags internals, combiners
   * @example
   * // notes, already defined, will stay "c a f e",
   * // while "s", not defined, will be set to "piano"
   * note("c a f e").keep(note("e f a c").s("piano"))
   */
  keep: (a) => a,
  keepif: (a, b) => (b ? a : undefined),

  // numerical functions
  /**
   *
   * Assumes a pattern of numbers. Adds the given number to each item in the pattern.
   * @name add
   * @memberof Pattern.prototype
   * @tags math
   * @example
   * // Here, the triad 0, 2, 4 is shifted by different amounts
   * n("0 2 4".add("<0 3 4 0>")).scale("C:major")
   * // Without add, the equivalent would be:
   * // n("<[0 2 4] [3 5 7] [4 6 8] [0 2 4]>").scale("C:major")
   * @example
   * // You can also use add with notes:
   * note("c3 e3 g3".add("<0 5 7 0>"))
   * // Behind the scenes, the notes are converted to midi numbers:
   * // note("48 52 55".add("<0 5 7 0>"))
   */
  add: numeralArgs((a, b) => a + b), // support string concatenation
  /**
   *
   * Like add, but the given numbers are subtracted.
   * @name sub
   * @memberof Pattern.prototype
   * @tags math
   * @example
   * n("0 2 4".sub("<0 1 2 3>")).scale("C4:minor")
   * // See add for more information.
   */
  sub: numeralArgs((a, b) => a - b),
  /**
   *
   * Multiplies each number by the given factor.
   * @name mul
   * @memberof Pattern.prototype
   * @tags math
   * @example
   * "<1 1.5 [1.66, <2 2.33>]>*4".mul(150).freq()
   */
  mul: numeralArgs((a, b) => a * b),
  /**
   *
   * Divides each number by the given factor.
   * @name div
   * @memberof Pattern.prototype
   * @tags math
   */
  div: numeralArgs((a, b) => a / b),
  /**
   *
   * Divides each number by the given factor and returns the remainder
   * @name mod
   * @memberof Pattern.prototype
   * @tags math
   */
  mod: numeralArgs(_mod),
  /**
   *
   * Raises each number to the power of the given factor
   * @name pow
   * @memberof Pattern.prototype
   * @tags math
   */
  pow: numeralArgs(Math.pow),
  /**
   *
   * Performs a bitwise `and` on each number and the given factor
   * @name band
   * @memberof Pattern.prototype
   * @tags math
   */
  band: numeralArgs((a, b) => a & b),
  /**
   *
   * Performs a bitwise `or` on each number and the given factor
   * @name bor
   * @memberof Pattern.prototype
   * @tags math
   */
  bor: numeralArgs((a, b) => a | b),
  /**
   *
   * Performs a bitwise `xor` on each number and the given factor
   * @name bxor
   * @memberof Pattern.prototype
   * @tags math
   */
  bxor: numeralArgs((a, b) => a ^ b),
  /**
   *
   * Performs a bitwise `left shift` on each number by the given factor
   * @name blshift
   * @memberof Pattern.prototype
   * @tags math
   */
  blshift: numeralArgs((a, b) => a << b),
  /**
   *
   * Performs a bitwise `right shift` on each number by the given factor
   * @name brshift
   * @memberof Pattern.prototype
   * @tags math
   */
  brshift: numeralArgs((a, b) => a >> b),

  // TODO - force numerical comparison if both look like numbers?
  /**
   * performs a < b
   * @name lt
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  lt: (a, b) => a < b,
  /**
   * performs a > b
   * @name gt
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  gt: (a, b) => a > b,
  /**
   * performs a <= b
   * @name lte
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  lte: (a, b) => a <= b,
  /**
   * performs a >= b
   * @name gte
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  gte: (a, b) => a >= b,
  /**
   * performs a == b
   * @name eq
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  eq: (a, b) => a == b,
  /**
   * performs a === b (strictly equal)
   * @name eqt
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  eqt: (a, b) => a === b,
  /**
   * performs a != b
   * @name ne
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  ne: (a, b) => a != b,
  /**
   * performs a !== b (strictly not equal)
   * @name net
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  net: (a, b) => a !== b,
  /**
   * performs a && b
   * @name and
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  and: (a, b) => a && b,
  /**
   * performs a || b
   * @name or
   * @memberof Pattern.prototype
   * @tags math
   * @param {any} a
   * @param {any} b
   * @returns {Pattern} with boolean value(s)
   */
  or: (a, b) => a || b,

  //  bitwise ops
  func: (a, b) => b(a),
};

const setupAlignments = () => {
  // generate a "matrix" of functions so each of the operators can be called
  // with any of the alignments, e.g. "0 1".add.mix("2 3 4")
  for (const [operator, operatorFunc] of Object.entries(OPERATORS)) {
    // make plain version, e.g. pat._add(value) adds that plain value
    // to all the values in pat
    Pattern.prototype['_' + operator] = function (value) {
      return this.fmap((x) => operatorFunc(x, value));
    };

    // make patternified monster version
    Object.defineProperty(Pattern.prototype, operator, {
      // Set to configurable so we can update if the default alignment changes
      configurable: true,
      // a getter that returns a function, so 'pat' can be
      // accessed by closures that are methods of that function..
      get: function () {
        const self = this;

        // create a function object that calls the default behavior
        //     note that wrapper[DEFAULT_ALIGNMENT] in the body of this function
        //     is not yet defined at this time but its definition is added inside the loop below
        // const wrapper = (other) => wrapper[DEFAULT_ALIGNMENT](other);
        const wrapper = function (...args) {
          checkArity(operator, args, 1);
          return wrapper[DEFAULT_ALIGNMENT](args[0]);
        };
        // add methods to that function object for each behaviour
        for (const [alignment, alignmentFunc] of Object.entries(ALIGNMENTS)) {
          const alignmentName = alignment.toLowerCase();
          wrapper[alignmentName] = function (...args) {
            checkArity(`${operator}.${alignmentName}`, args, 1);

            const other = args[0];
            if (operator === 'keepif') {
              // avoid union, as we want to throw away the value of 'b' completely
              return alignmentFunc(self, other, (a) => (b) => operatorFunc(a, b)).removeUndefineds();
            } else {
              return alignmentFunc(self, other, (a) => (b) => _composeOp(a, b, operatorFunc));
            }
          };
        }

        return wrapper;
      },
    });
  }
};

function _nonArrayObject(x) {
  return !Array.isArray(x) && typeof x === 'object' && !isFraction(x);
}

function _composeOp(a, b, func) {
  if (_nonArrayObject(a) || _nonArrayObject(b)) {
    if (!_nonArrayObject(a)) {
      a = { value: a };
    }
    if (!_nonArrayObject(b)) {
      b = { value: b };
    }
    return unionWithObj(a, b, func);
  }
  return func(a, b);
}

// Make composers
setupAlignments();

// Default op to 'set', e.g. pat.squeeze(pat2) = pat.set.squeeze(pat2)
for (const alignment of ALIGNMENT_KEYS) {
  Pattern.prototype[alignment] = function (...args) {
    checkArity(alignment, args, 1);
    return this.set[alignment](args[0]);
  };
}
// binary composers
/**
 * Applies the given structure to the pattern:
 *
 * @param {...any} args
 * @tags temporal
 * @returns {Pattern}
 * @example
 * note("c,eb,g")
 *   .struct("x ~ x ~ ~ x ~ x ~ ~ ~ x ~ x ~ ~")
 *   .slow(2)
 */
Pattern.prototype.struct = function (...args) {
  checkArity('struct', args, 1);
  return this.keepif.out(args[0]);
};
Pattern.prototype.structAll = function (...args) {
  checkArity('structAll', args, 1);
  return this.keep.out(args[0]);
};
/**
 * Returns silence when mask is 0 or "~"
 *
 * @param {...any} args
 * @tags temporal
 * @returns {Pattern}
 * @example
 * note("c [eb,g] d [eb,g]").mask("<1 [0 1]>")
 */
Pattern.prototype.mask = function (...args) {
  checkArity('mask', args, 1);
  return this.keepif.in(args[0]);
};
Pattern.prototype.maskAll = function (...args) {
  checkArity('maskAll', args, 1);
  return this.keep.in(args[0]);
};
/**
 * Resets the pattern to the start of the cycle for each onset of the reset pattern.
 *
 * @param {...any} args
 * @tags temporal
 * @returns {Pattern}
 * @example
 * s("[<bd lt> sd]*2, hh*8").reset("<x@3 x(5,8)>")
 */
Pattern.prototype.reset = function (...args) {
  checkArity('reset', args, 1);
  return this.keepif.reset(args[0]);
};
Pattern.prototype.resetAll = function (...args) {
  checkArity('resetAll', args, 1);
  return this.keep.reset(args[0]);
};
/**
 * Restarts the pattern for each onset of the restart pattern.
 * While reset will only reset the current cycle, restart will start from cycle 0.
 *
 * @param {...any} args
 * @tags temporal
 * @returns {Pattern}
 * @example
 * s("[<bd lt> sd]*2, hh*8").restart("<x@3 x(5,8)>")
 */
Pattern.prototype.restart = function (...args) {
  checkArity('restart', args, 1);
  return this.keepif.restart(args[0]);
};
Pattern.prototype.restartAll = function (...args) {
  checkArity('restartAll', args, 1);
  return this.keep.restart(args[0]);
};

export const mask = curry((a, b) => reify(b).mask(a));
export const struct = curry((a, b) => reify(b).struct(a));
export const superimpose = curry((a, b) => reify(b).superimpose(...a));
export const withValue = curry((a, b) => reify(b).withValue(a));

export const bind = curry((a, b) => reify(b).bind(a));
export const innerBind = curry((a, b) => reify(b).innerBind(a));
export const outerBind = curry((a, b) => reify(b).outerBind(a));
export const squeezeBind = curry((a, b) => reify(b).squeezeBind(a));
export const stepBind = curry((a, b) => reify(b).stepBind(a));
export const polyBind = curry((a, b) => reify(b).polyBind(a));

// operators
export const set = curry((a, b) => reify(b).set(a));
export const keep = curry((a, b) => reify(b).keep(a));
export const keepif = curry((a, b) => reify(b).keepif(a));
export const add = curry((a, b) => reify(b).add(a));
export const sub = curry((a, b) => reify(b).sub(a));
export const mul = curry((a, b) => reify(b).mul(a));
export const div = curry((a, b) => reify(b).div(a));
export const mod = curry((a, b) => reify(b).mod(a));
export const pow = curry((a, b) => reify(b).pow(a));
export const band = curry((a, b) => reify(b).band(a));
export const bor = curry((a, b) => reify(b).bor(a));
export const bxor = curry((a, b) => reify(b).bxor(a));
export const blshift = curry((a, b) => reify(b).blshift(a));
export const brshift = curry((a, b) => reify(b).brshift(a));
export const lt = curry((a, b) => reify(b).lt(a));
export const gt = curry((a, b) => reify(b).gt(a));
export const lte = curry((a, b) => reify(b).lte(a));
export const gte = curry((a, b) => reify(b).gte(a));
export const eq = curry((a, b) => reify(b).eq(a));
export const eqt = curry((a, b) => reify(b).eqt(a));
export const ne = curry((a, b) => reify(b).ne(a));
export const net = curry((a, b) => reify(b).net(a));
export const and = curry((a, b) => reify(b).and(a));
export const or = curry((a, b) => reify(b).or(a));
export const func = curry((a, b) => reify(b).func(a));
