/**
 * @typedef {object} ExportCheckpoint
 * @property {number} cycle The point in time that the cps changes happens
 * @property {number} cps The new target cps (cycles per second)
 */

/**
 * Queries the pattern from `begin` to `end` and returns a list of checkpoints
 * that signify the places in the pattern where the `cps` changes.
 * If `maxCheckpointDuration` is specified, additional checkpoints will be
 * inserted if the time difference between two checkpoints is longer than the
 * specified value.
 *
 * The returned list of checkpoints will always have at least 2 checkpoints,
 * signifying the start and end of the query.
 *
 * @param {Pattern} pattern The pattern to query
 * @param {number} cps The starting cps
 * @param {number} begin The start of the query
 * @param {number} end The end of the query
 * @param {number} maxCheckpointDuration The maximum time difference between checkpoints
 * @returns {ExportCheckpoint[]} A list of at least 2 checkpoints
 */
export function getExportCheckpoints(pattern, cps, begin, end, maxCheckpointDuration = Number.MAX_VALUE) {
  const cpsHaps = pattern
    .queryArc(0, end, { _cps: cps })
    .filter((hap) => hap.value.cps !== undefined)
    .sort((a, b) => {
      const aBegin = a.whole.begin.valueOf();
      const bBegin = b.whole.begin.valueOf();
      if (aBegin === bBegin) {
        // With multiple simultaneous haps that set the cps,
        // there must be an order for determinism.
        return a.value.cps - b.value.cps;
      }
      return aBegin - bBegin;
    })
    .map((hap) => {
      return {
        cycle: hap.whole.begin.valueOf(),
        cps: hap.value.cps,
      };
    });

  // Insert starting checkpoint with the default cps
  cpsHaps.splice(0, 0, { cycle: 0, cps: cps });
  // Insert an ending checkpoint after the target end-time with the default cps
  cpsHaps.push({ cycle: end + 1, cps: cps });

  const checkpoints = [];

  for (let i = 0; i < cpsHaps.length - 1; i++) {
    const checkpointA = cpsHaps[i];
    const checkpointB = cpsHaps[i + 1];
    if (checkpointA.cycle === checkpointB.cycle) {
      // With multiple checkpoints at the same cycle, we only use the last one.
      continue;
    }
    if (checkpointB.cycle < begin) {
      // Not at the start yet
      continue;
    }
    let newCheckpoint;
    if (checkpointA.cycle <= begin && begin < checkpointB.cycle) {
      // Found the first checkpoint
      newCheckpoint = { cycle: begin, cps: checkpointA.cps };
      checkpoints.push(newCheckpoint);
    } else if (begin <= checkpointA.cycle) {
      newCheckpoint = { cycle: checkpointA.cycle, cps: checkpointA.cps };
      checkpoints.push(newCheckpoint);
    }
    if (newCheckpoint !== undefined) {
      while (maxCheckpointDuration < Math.min(checkpointB.cycle, end) - newCheckpoint.cycle) {
        newCheckpoint = { cycle: newCheckpoint.cycle + maxCheckpointDuration, cps: newCheckpoint.cps };
        checkpoints.push(newCheckpoint);
      }
    }
    if (end <= checkpointB.cycle) {
      checkpoints.push({ cycle: end, cps: checkpointB.cps });
    }
  }

  return checkpoints;
}

/**
 * Calculate the context length in number of samples based on a list of
 * checkpoints and the samplerate per second.
 *
 * @param {ExportCheckpoint[]} checkpoints
 * @param {number} sampleRate
 * @returns {number}
 */
export function calculateContextLength(checkpoints, sampleRate) {
  console.assert(checkpoints.length >= 2, 'checkpoints must contain at least two entries');

  let total = 0;

  for (let i = 0; i < checkpoints.length - 1; i++) {
    const changeA = checkpoints[i];
    const changeB = checkpoints[i + 1];
    const duration = changeB.cycle - changeA.cycle;
    total += duration / changeA.cps;
  }

  return total * sampleRate;
}
