/*
misc.mjs - Miscellaneous pattern functions that should probably be moved to a different package
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/misc.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import { Pattern } from './pattern.mjs';
import { pure, reify } from './atoms.mjs';
import { parray } from './composers.mjs';
import { curry } from './util.mjs';

// These functions are related to superdough / kabelsalat / or general IO (e.g. sliders)
// This entire file should probably not live in the Pattern package,
// but move either to core or superdough.

/** exposes a custom value at query time. basically allows mutating state without evaluation
 * @param {function():Pattern} accessor
 * @returns {Pattern}
 * @tags internals
 */
export const ref = (accessor) =>
  pure(1)
    .withValue(() => reify(accessor()))
    .innerJoin();

const _ensureListPattern = (list) => {
  if (Array.isArray(list)) {
    return parray(list);
  }
  return reify(list);
};

/**
 * Scale the magnitude of the harmonics of one of the core synths ('sine', 'tri', 'saw', ..)
 *
 * Can also be used to create a new synth via `s('user').partials(...)`
 *
 * @name partials
 * @tags superdough
 * @param {number[] | Pattern} list [0, 1] magnitudes for partials. 0th entry is the fundamental harmonic (i.e. DC offset is skipped)
 * @returns {Pattern}
 * @memberof Pattern.prototype
 * @example
 * s("user").seg(16).n(irand(8)).scale("A:major")
 *   .partials([1, 0, 1, 0, 0, 1])
 * @example
 * s("saw").seg(8).n(irand(12)).scale("G#:minor")
 *   .partials(binaryL(irand(256).add("1")))
 */
Pattern.prototype.partials = function (list) {
  return this.withValue((v) => (l) => ({ ...v, partials: l })).appLeft(_ensureListPattern(list));
};

// Also create a top-level function
export const partials = (list) => {
  return _ensureListPattern(list).as('partials');
};

/**
 * Rotates the harmonics of one of the core synths ('sine', 'tri', 'saw', 'user', ..) by a list of phases
 *
 * @name phases
 * @tags superdough
 * @param {number[] | Pattern} list of [0, 1) phases for partials. 0th entry is the fundamental phase (i.e. DC offset is skipped)
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * // Phase cancellation
 * s("saw").seg(8).n(irand(12)).scale("G#1:minor")
 *   .partials(partials([1, 1, 1]))
 *   .superimpose(x => x.phases([0.5, 0.5, 0.5]))
 */
Pattern.prototype.phases = function (list) {
  return this.withValue((v) => (l) => ({ ...v, phases: l })).appLeft(_ensureListPattern(list));
};

// Also create a top-level function
export const phases = (list) => {
  return _ensureListPattern(list).as('phases');
};

/**
 * Establishes an FX chain. Can be called by chaining .FX(fx1).FX(fx2)..
 * calls and/or in a single .FX(fx1, fx2, ..) call. The fx1, .. are _patterns_ which
 * establish the controls of the given effect. See examples.
 * @param {...any} effects
 * @name FX
 * @tags superdough
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * $: s("[sbd <hh [bd | lt | oh]>]*4").dec(.4)
 *   .FX(
 *     phaser(0.5).gain(2),
 *     bpf(800),
 *     distort(1.3),
 *     room(0.2),
 *     delay(0.5).gain(1.25),
 *     distort(0.3),
 *   ).fxr(1.7) // sets release time of effects (like delay)
 * @example
 * $: s("saw").fm(0.5)
 *   .delay(0.3) // outer effects are applied *last*
 *   .FX(coarse(4)) // first coarse
 *   .FX(lpf(500).lpe(4).lpa(1).lpd(2)) // then lpf
 *   .FX(distort(1)) // then distort
 */
Pattern.prototype.FX = function (...effects) {
  effects = effects.map(reify);
  return this.withValue((v) => (vEff) => {
    const currFX = v.FX ?? [];
    return { ...v, FX: currFX.concat(vEff) };
  }).appLeft(parray(effects));
};

const _asArrayPattern = (pats) => {
  const pack = (...xs) => xs;
  let acc = pure(curry(pack, pats.length));
  for (const p of pats) acc = acc.appLeft(p);
  return acc;
};

/**
 * Produces a [Kabelsalat](https://kabel.salat.dev/) modular sound engine.
 * This can be used as either an effect (by including `audioin()` at the beginning
 * of your kabel expression) or as a sound source (via any expression which doesn't
 * start with `audioin()`).
 *
 * Some helpers you have available to you:
 *   * Strudel mini notation works fine in K(..) via "" or ``
 *   * More complex Strudel expressions (like "0 1 2".fast(4) or irand(24)) can be
 *     written by wrapping them in `S(..)` inside your Kabel code
 *   * We expose Strudel's note frequency under `sFreq` and Strudel's gate
 *     information under `sGate`
 *   * You can use more complex multi-line expressions (like `let x = a; let y = b; x.lpf(y);`)
 *     by wrapping them inside a function in K (see example).
 *
 * @name K
 * @tags generators, superdough
 * @param {KabelsalatExpression | Function} expr Kabelsalat graph definition
 * @memberof Pattern.prototype
 * @returns {Pattern}
 *
 * @example
 * note("A c e".fast(4)).transpose("<0 2 4 6 8>")
 *   .scale("F:minor").transpose("12")
 *   .s("saw")
 *   .K(
 *     // audioin().mul(sGate.adsr(0.001, 0.3, 0, 0.2)) // as effect
 *     saw(saw(sFreq / "2!3 16").mul(8).add(sFreq).lag("0!3 0.1")).mul(0.3) // as source
 *     .mul(sGate.adsr(0, 0.15, 0.5, "0.1!3 1"))
 *     .lpf(sGate.adsr(0, 0.2, 0.3, 0.2).mul(1).add(0))
 *     .add(x => x.delay(S("0.3 0.2".fast(2))).mul(0.7))
 *     .add(x => x.delay("0.03 [0.08 0.01] 0.01 0.013").mul(0.77)).mul(0.7)
 *     .add(x => x.delay(.13).mul(0.7))
 *     .out()
 *   )
 *
 * @example
 * n("<0 1 <2 3 2 4>>*16")
 *   .scale("G#2:minor").sometimes(x => x.transpose("12 | 24"))
 *   .K(() => {
 *     const att = S(rand.range(0, 0.05))
 *     const dec = S(rand.range(0.05, 0.2))
 *     let f = n(sFreq);
 *     const mod = sine(f).mul("0.1 | 0.2 | 0.3")
 *       .add("[[1.5 1] | 1 | 2 | 4 | [6 4@3]]*2")
 *     saw(f.mul(mod))
 *     .mul(sGate.ad(att, dec))
 *     .add(x => x.delay(0.4).mul(0.3))
 *     .out()
 *   }).fxr(1).room(0.3)
 */
/**
 * Creates a worklet effect. Typically derived by writing K(...) in the REPL which will parse
 * Kabelsalat code.
 *
 * @name worklet
 * @param {string} src Source code of the worklet update function
 * @param {...number | ...Pattern} inputs Worklet inputs
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @noAutocomplete
 */
Pattern.prototype.worklet = function (src, ...inputs) {
  inputs = inputs.map(reify);
  return this.outerBind((v) => {
    return _asArrayPattern(inputs).withValue((vInput) => {
      const currInputs = v.workletInputs ?? [];
      return { ...v, workletSrc: src, workletInputs: currInputs.concat(vInput) };
    });
  });
};

export const worklet = (...args) => pure({}).worklet(...args);
