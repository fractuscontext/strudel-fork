export * from '@strudel/core';
export * from '@strudel/webaudio';
//export * from '@strudel/soundfonts';
export * from '@strudel/transpiler';
export * from '@strudel/mini';
export * from '@strudel/edo';
export * from '@strudel/tonal';
export * from '@strudel/webaudio';
import { Pattern, evalScope, setTime, setClockTime } from '@strudel/core';
import { initAudioOnFirstClick, registerSynthSounds, webaudioRepl } from '@strudel/webaudio';
// import { registerSoundfonts } from '@strudel/soundfonts';
import { evaluate as _evaluate, transpiler } from '@strudel/transpiler';
import { miniAllStrings } from '@strudel/mini';

/**
 * init logic
 * @global
 */
export async function defaultPrebake() {
  const loadModules = evalScope(
    evalScope,
    import('@strudel/core'),
    import('@strudel/mini'),
    import('@strudel/edo'),
    import('@strudel/tonal'),
    import('@strudel/webaudio'),
    { hush, evaluate },
  );
  await Promise.all([loadModules, registerSynthSounds() /* , registerSoundfonts() */]);
}

// when this function finishes, everything is initialized
let initDone;

let repl;
/** initiates strudel
 * @global
 * @param {object} options
 * @param {*} options.onSchedule
 * @param {*} options.defaultOutput
 * @param {*} options.onEvalError
 * @param {*} options.beforeEval
 * @param {*} options.beforeStart
 * @param {*} options.afterEval
 * @param {*} options.getTime
 * @param {*} options.transpiler
 * @param {*} options.onToggle
 * @param {*} options.editPattern
 * @param {*} options.onUpdateState
 * @param {*} options.sync = false
 * @param {*} options.setInterval
 * @param {*} options.clearInterval
 * @param {*} options.id
 * @param {*} options.mondo = false
 * @param {*} options.prebake
 * @returns {object}
 */
export function initStrudel(options = {}) {
  initAudioOnFirstClick();
  options.miniAllStrings !== false && miniAllStrings();
  const { prebake, ...replOptions } = options;
  repl = webaudioRepl({ ...replOptions, transpiler });
  initDone = (async () => {
    await defaultPrebake();
    await prebake?.();
    return repl;
  })();
  setTime(() => repl.scheduler.now());
  setClockTime(() => repl.scheduler.getTime()); // TODO: refactor?
  return initDone;
}

window.initStrudel = initStrudel;

// this method will play the pattern on the default scheduler
Pattern.prototype.play = function () {
  if (!repl) {
    throw new Error('.play: no repl found. Have you called initStrudel?');
  }
  initDone.then(() => {
    repl.setPattern(this, true);
  });
  return this;
};

/**
 * stop playback
 * @global
 */
export function hush() {
  repl.stop();
}

/**
 * evaluate and play the given code using the transpiler
 * @global
 * @param {*} code
 * @param {*} autoplay
 * @returns {*}
 */
export async function evaluate(code, autoplay = true) {
  return repl.evaluate(code, autoplay);
}
