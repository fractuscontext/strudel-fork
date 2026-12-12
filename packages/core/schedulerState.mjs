/*
schedulerState.mjs - Module to pipe out various parameters from the scheduler for global consumption
Copyright (C) 2026 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/schedulerState.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

let time;
let cpsFunc;
let pattern;
let scheduleFunc;
let isStarted;

/**
 * Get the current cycle time as a number
 * @global
 * @name getTime
 * @tags internals
 * @returns {number}
 */
export function getTime() {
  if (!time) {
    throw new Error('no time set! use setTime to define a time source');
  }
  return time();
}

/**
 * define how the cycle time should be computed
 * @global
 * @param {function():number} func
 * @tags internals
 */
export function setTime(func) {
  time = func;
}

let clockTime;
/**
 * Get the current clock time in seconds (onSchedule time)
 * @global
 * @name getClockTime
 * @tags internals
 * @returns {number}
 */
export function getClockTime() {
  if (!clockTime) {
    throw new Error('no clockTime set! use setClockTime to define a time source');
  }
  return clockTime();
}

/**
 * define how the clock time should be computed
 * @global
 * @param {function():number} func
 */
export function setClockTime(func) {
  clockTime = func;
}

/**
 * define how Cycles per seconds are computed
 * @global
 * @tags internals
 * @param {function():number} func
 */
export function setCpsFunc(func) {
  cpsFunc = func;
}

/**
 * Get the current cycles per second
 * @global
 * @name getCps
 * @tags internals
 * @returns {number}
 */
export function getCps() {
  return cpsFunc?.();
}

/**
 * Set the currently running pattern
 * @param {Pattern} pat
 */
export function setPattern(pat) {
  pattern = pat;
}

/**
 * Get the currently running pattern
 * @returns {Pattern}
 */
export function getPattern() {
  return pattern;
}

/**
 * Set the function that applies a function for a given time and cps
 * @param {function(Pattern,number,number)} func
 */
export function setScheduleFunc(func) {
  scheduleFunc = func;
}

/**
 * Gets the function that applies a function for a given time and cps
 * @returns {function(Pattern,number,number)} taking a Pattern, the current time and cps as inputs
 */
export function getScheduleFunc() {
  return scheduleFunc;
}

/**
 * start/stop the scheduler
 * @param {boolean | undefined} val
 */
export function setIsStarted(val) {
  isStarted = !!val;
}

/**
 * Has the scheduler started?
In the repl, this returns true only after the full pattern code has successfully executed without errors, including any prebake files, or if the scheduler was already running from a previous pattern update.
 * @returns {boolean}
 */
export function getIsStarted() {
  return isStarted;
}
