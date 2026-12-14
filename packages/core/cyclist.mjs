/*
cyclist.mjs - event scheduler for a single strudel instance. for multi-instance scheduler, see - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/neocyclist.mjs>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/core/cyclist.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import createClock from './zyklus.mjs';
import { errorLogger, logger } from '@strudel/pattern';

export class Cyclist {
  constructor({
    interval,
    onSchedule,
    onTrigger,
    onToggle,
    onError,
    getTime,
    latency = 0.1,
    setInterval,
    clearInterval,
    beforeStart,
    onPreload,
    preloadSeconds = 2,
    maxPreloadWait = 3,
  }) {
    if (onTrigger) {
      throw new Error(
        'onTrigger has been dropped. use onSchedule(hap, time, cps) instead, see https://codeberg.org/uzu/strudel/pulls/2138',
      );
    }
    this.started = false;
    this.beforeStart = beforeStart;
    this.cps = 0.5;
    this.checkpoint = {
      // new checkpoints are created when there's a change in cps
      cycles: 0, // number of cycles when cps was changed
      seconds: 0, // clock phase when cps was changed
    };
    this.num_ticks_since_checkpoint = 0;
    this.lastTick = 0; // absolute time when last tick (clock callback) happened
    this.lastBegin = 0; // query begin of last tick
    this.lastEnd = 0; // query end of last tick
    this.getTime = getTime; // get absolute time
    this.onToggle = onToggle;
    this.latency = latency; // fixed trigger time offset
    // onPreload(hap) loads a hap's sounds ahead of time and returns a promise
    this.onPreload = onPreload;
    this.preloadSeconds = preloadSeconds;
    this.maxPreloadWait = maxPreloadWait; // max seconds to wait for preloading
    this.preloadedUntil = 0; // cycle preloaded up to
    this.patternVersion = 0; // detects a newer setPattern
    this.clock = createClock(
      getTime,
      // called slightly before each cycle
      (phase, duration, _, t, behind = 0) => {
        if (behind > 0 && this.started) {
          // main thread was blocked: resume where we stopped instead of skipping ahead
          logger(`[cyclist] blocked for ${behind.toFixed(2)}s, resuming where it stopped`);
          this.num_ticks_since_checkpoint = 0;
        }
        if (this.num_ticks_since_checkpoint === 0) {
          this.checkpoint = {
            cycles: this.lastEnd,
            seconds: phase,
          };
        }
        this.num_ticks_since_checkpoint++;

        try {
          let begin = this.lastEnd;
          this.lastBegin = begin;
          let end = this.checkpoint.cycles + this.num_ticks_since_checkpoint * duration * this.cps;
          this.lastEnd = end;
          this.lastTick = phase;

          if (phase < t) {
            // avoid querying haps that are in the past anyway
            console.log(`skip query: too late`);
            return;
          }

          const tickEndTime = phase + duration;

          let cpsChanged = false;
          do {
            cpsChanged = false;

            // query the pattern for events
            const haps = this.pattern
              .queryArc(begin, end, { _cps: this.cps, cyclist: 'cyclist' })
              .filter((hap) => hap.hasOnset() || hap.context.processParts)
              // Sort the haps based on their onset, so cps changes within the
              // tick duration happen in the correct order.
              .sort((a, b) => {
                const aBegin = a.part.begin;
                const bBegin = b.part.begin;
                // If haps happen at the same time, trigger the haps that cause
                // cps changes first, so the durations of the simultaneous haps
                // are adjusted accordingly.
                if (aBegin.eq(bBegin)) {
                  if (a.value.cps !== undefined) {
                    return b.value.cps !== undefined ? 0 : -1;
                  }
                  if (b.value.cps !== undefined) {
                    return 1;
                  }
                  return 0;
                }
                return aBegin.sub(bBegin);
              });

            haps.forEach((hap) => {
              const targetTime = (hap.part.begin - this.checkpoint.cycles) / this.cps + this.checkpoint.seconds;
              if (tickEndTime < targetTime) {
                // If the targetTime exceeds the tickEndTime, this means
                // the cps has slowed down, and the latter haps from the query
                // no longer fall within the window of the current tick.
                // They'll be scheduled during the next tick.
                return;
              }
              onSchedule?.(hap, targetTime + this.latency, hap.value.cps ?? this.cps);
              if (hap.value.cps !== undefined && this.cps != hap.value.cps) {
                cpsChanged = true;
                this.cps = hap.value.cps;
                this.num_ticks_since_checkpoint = 0;
                this.checkpoint = {
                  cycles: hap.part.begin,
                  seconds: targetTime,
                };
              }
            });

            // If there are any haps in the query that trigger changes to the
            // cps that result in the pattern speeding up, the current cycle end
            // may not capture all the haps that need to be scheduled.
            // If this is the case, we repeat the query + scheduling with a
            // newly calculated end time.
            // This process can repeat multiple times until no additional
            // changes to the cps are triggered.
            // In practice, this doesn't happen more than once during a tick.
            if (cpsChanged) {
              begin = end;
              const remainingSecondsSinceCheckpoint = tickEndTime - this.checkpoint.seconds;
              const remainingCycles = remainingSecondsSinceCheckpoint * this.cps;
              end = this.checkpoint.cycles + remainingCycles;
              this.lastEnd = end;
              if (end < begin) {
                // If the new end is before the old end this means the track
                // slowed down, so we don't need to schedule additional haps.
                // Otherwise, schedule the remaining events.
                break;
              }
            }
          } while (cpsChanged);

          // preload ahead
          const ahead = this.lastEnd + this.preloadSeconds * this.cps;
          if (this.onPreload && ahead > this.preloadedUntil) {
            this.preload(this.pattern, Math.max(this.preloadedUntil, this.lastEnd), ahead);
            this.preloadedUntil = ahead;
          }
        } catch (e) {
          errorLogger(e);
          onError?.(e);
        }
      },
      interval, // duration of each cycle
      0.1,
      0.1,
      setInterval,
      clearInterval,
    );
  }
  now() {
    if (!this.started) {
      return 0;
    }
    const secondsSinceLastTick = this.getTime() - this.lastTick - this.clock.duration;
    return this.lastBegin + secondsSinceLastTick * this.cps; // + this.clock.minLatency;
  }
  setStarted(v) {
    this.started = v;
    this.onToggle?.(v);
  }
  // preload the haps starting in [from, to)
  preload(pattern, from, to) {
    if (!this.onPreload || !pattern || !(to > from)) {
      return [];
    }
    try {
      return pattern
        .queryArc(from, to, { _cps: this.cps, cyclist: 'cyclist' })
        .filter((hap) => hap.hasOnset())
        .map((hap) => this.onPreload(hap));
    } catch (e) {
      errorLogger(e);
      return [];
    }
  }
  // preload the first preloadSeconds, waiting maxPreloadWait at most
  async warmUp(pattern, from) {
    const to = from + this.preloadSeconds * this.cps;
    const loading = this.preload(pattern, from, to);
    if (loading.length) {
      let timer;
      const timeout = new Promise((resolve) => (timer = setTimeout(resolve, this.maxPreloadWait * 1000)));
      await Promise.race([Promise.allSettled(loading), timeout]);
      clearTimeout(timer);
    }
    return to;
  }
  async start() {
    await this.beforeStart?.();
    if (!this.pattern) {
      throw new Error('Scheduler: no pattern set! call .setPattern first.');
    }
    // load the opening sounds before starting
    this.preloadedUntil = await this.warmUp(this.pattern, this.lastEnd);
    this.checkpoint = {
      cycles: 0,
      seconds: 0,
    };
    this.num_ticks_since_checkpoint = 0;
    logger('[cyclist] start');
    this.clock.start();
    this.setStarted(true);
  }
  pause() {
    logger('[cyclist] pause');
    this.clock.pause();
    this.setStarted(false);
  }
  stop() {
    logger('[cyclist] stop');
    this.clock.stop();
    this.lastEnd = 0;
    this.setStarted(false);
  }
  // jump to a cycle: the next tick re-anchors the checkpoint there (works while stopped too)
  seek(cycle) {
    this.lastBegin = cycle;
    this.lastEnd = cycle;
    this.num_ticks_since_checkpoint = 0;
    this.preloadedUntil = cycle; // the next tick preloads from the new position
  }
  async setPattern(pat, autostart = false) {
    const version = ++this.patternVersion;
    if (this.started && this.onPreload) {
      // keep the old pattern playing until the new one's sounds are loaded
      const preloadedUntil = await this.warmUp(pat, this.lastEnd);
      if (version !== this.patternVersion) {
        return; // superseded by a newer pattern
      }
      this.preloadedUntil = preloadedUntil;
    } else {
      this.preloadedUntil = 0; // the next tick preloads from here
    }
    this.pattern = pat;
    if (autostart && !this.started) {
      await this.start();
    }
  }
  setCps(cps = 0.5) {
    if (this.cps === cps) {
      return;
    }
    this.cps = cps;
    this.num_ticks_since_checkpoint = 0;
  }
  log(begin, end, haps) {
    const onsets = haps.filter((h) => h.hasOnset());
    console.log(`${begin.toFixed(4)} - ${end.toFixed(4)} ${Array(onsets.length).fill('I').join('')}`);
  }
}
