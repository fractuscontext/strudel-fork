/*
webaudio.mjs - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/webaudio.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

import * as strudel from '@strudel/core';
import {
  superdough,
  preloadSound,
  getAudioContext,
  setLogger,
  rawdspOutput,
  setAudioContext,
  initAudio,
  setSuperdoughAudioController,
  resetGlobalEffects,
  errorLogger,
} from 'superdough';
import { SuperdoughAudioController } from 'superdough/superdoughoutput.mjs';
import { getExportCheckpoints, calculateContextLength } from './util.mjs';

const { Pattern, logger, repl } = strudel;

/**
 * @import { ExportCheckpoint } from '@strudel/core'
 */

setLogger(logger);

const hap2value = (hap) => {
  hap.ensureObjectValue();
  return hap.value;
};

// uses more precise, absolute t if available, see https://github.com/tidalcycles/strudel/pull/1004
export const webaudioOutput = (hap, t, cps) => {
  const hapDuration = hap.duration / cps;
  return superdough(hap2value(hap), t, hapDuration, cps, hap.whole?.begin.valueOf());
};

// the scheduler's onPreload
export const webaudioPreload = (hap) => preloadSound(hap.value);

export async function renderPatternAudio(
  pattern,
  cps,
  begin,
  end,
  sampleRate,
  maxPolyphony,
  multiChannelOrbits,
  downloadName = undefined,
) {
  let audioContext = getAudioContext();
  await audioContext.close();

  const chunkSize = 1;

  const checkpoints = getExportCheckpoints(pattern, cps, begin, end, chunkSize);
  const contextLength = calculateContextLength(checkpoints, sampleRate);

  audioContext = new OfflineAudioContext(2, contextLength, sampleRate);
  setAudioContext(audioContext);
  setSuperdoughAudioController(new SuperdoughAudioController(audioContext));
  await initAudio({
    maxPolyphony,
    multiChannelOrbits,
  });

  // Firefox currently doesn't support suspending an OfflineAudioContext,
  // so no chunked rendering. Bad performance, but at least it works.
  return (
    audioContext.suspend === undefined
      ? renderPatternAudioWhole(audioContext, pattern, checkpoints)
      : renderPatternAudioInChunks(audioContext, pattern, checkpoints)
  )
    .then((renderedBuffer) => {
      const wavBuffer = audioBufferToWav(renderedBuffer);
      const blob = new Blob([wavBuffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      downloadName = downloadName ? `${downloadName}.wav` : `${new Date().toISOString()}.wav`;
      a.download = `${downloadName}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    })
    .finally(async () => {
      setAudioContext(null);
      setSuperdoughAudioController(null);
      resetGlobalEffects();
    });
}

/**
 * Renders a whole pattern to an OfflineAudioContext in one go.
 * @global
 * @param {OfflineAudioContext} audioContext The OfflineAudioContext to render to
 * @param {Pattern} pattern The pattern to render
 * @param {ExportCheckpoint[]} checkpoints A list of checkpoints indicating the cps changes throughout the song
 * @returns {Promise<AudioBuffer>}
 */
async function renderPatternAudioWhole(audioContext, pattern, checkpoints) {
  logger(`[webaudio] preloading`);

  let seconds = 0;

  for (let i = 0; i < checkpoints.length - 1; i++) {
    const checkpointA = checkpoints[i];
    const checkpointB = checkpoints[i + 1];

    seconds += await scheduleHapsChunk(pattern, seconds, checkpointA, checkpointB);
  }

  logger('[webaudio] start rendering');

  return audioContext.startRendering();
}

/**
 * Renders a whole pattern to an OfflineAudioContext in small chunks.
 * Rendering in chunks provides better rendering performance by keeping the
 * overall audio graph smaller.
 *
 * Not suppoerted on Firefox
 * @global
 * @param {OfflineAudioContext} audioContext
 * @param {Pattern} pattern
 * @param {ExportCheckpoint[]} checkpoints
 * @returns {Promise<AudioBuffer>}
 */
async function renderPatternAudioInChunks(audioContext, pattern, checkpoints) {
  let renderPromise;

  // The grace period is used to suspend rendering before the next haps are scheduled.
  const gracePeriod = 1;

  logger('[webaudio] start rendering');

  let lastSuspend = 0;
  let seconds = 0;

  for (let i = 0; i < checkpoints.length - 1; i++) {
    const checkpointA = checkpoints[i];
    const checkpointB = checkpoints[i + 1];

    logger(`[webaudio] preloading cycles ${checkpointA.cycle} - ${checkpointB.cycle}`);

    seconds += await scheduleHapsChunk(pattern, seconds, checkpointA, checkpointB);

    const lastCycle = i === checkpoints.length - 2;

    if (lastSuspend < seconds - gracePeriod || lastCycle) {
      if (lastCycle) {
        logger(`[webaudio] rendering seconds ${lastSuspend} - ${seconds}`);
      } else {
        logger(`[webaudio] rendering seconds ${lastSuspend} - ${seconds - gracePeriod}`);
      }

      // According to the MDN docs, suspends should be scheduled while
      // the audioContext is not currently running for better precision.
      // So we schedule the suspend first, and await after resuming.
      let suspendPromise;
      if (!lastCycle) {
        suspendPromise = audioContext.suspend(seconds - gracePeriod);
        lastSuspend = seconds - gracePeriod;
      }

      if (renderPromise === undefined) {
        renderPromise = audioContext.startRendering();
      } else {
        await audioContext.resume();
      }

      if (suspendPromise !== undefined) {
        await suspendPromise;
      }
    }
  }

  logger('[webaudio] finish rendering');

  return renderPromise;
}

/**
 * Schedule all haps between 2 checkpoints
 * @global
 * @param {Pattern} pattern The pattern to render
 * @param {number} chunkStartTime The time in seconds where the chunk starts
 * @param {ExportCheckpoint} checkpointA The starting checkpoint of the chunk
 * @param {ExportCheckpoint} checkpointB The ending checkpoint of the chunk
 * @returns {number} The length of the scheduled chunk in seconds.
 */
async function scheduleHapsChunk(pattern, chunkStartTime, checkpointA, checkpointB) {
  // Calling superdough(...) in ascending onset time order is important
  // for controls that depend on the audio graph state like `cut`
  const haps = pattern
    .queryArc(checkpointA.cycle, checkpointB.cycle, { _cps: checkpointA.cps })
    .filter((hap) => hap.hasOnset())
    .sort((a, b) => a.whole.begin.valueOf() - b.whole.begin.valueOf());

  for (const hap of haps) {
    try {
      await superdough(
        hap2value(hap),
        (hap.whole.begin.valueOf() - checkpointA.cycle) / checkpointA.cps + chunkStartTime,
        hap.duration / checkpointA.cps,
        checkpointA.cps,
        (hap.whole?.begin.valueOf() - checkpointA.cycle) / checkpointA.cps + chunkStartTime,
      );
    } catch (err) {
      errorLogger(err, 'webaudio');
    }
  }

  return (checkpointB.cycle - checkpointA.cycle) / checkpointA.cps;
}

export function webaudioRepl(options = {}) {
  const audioContext = options.audioContext ?? getAudioContext();
  setAudioContext(audioContext);
  options = {
    getTime: () => getAudioContext().currentTime,
    onSchedule: webaudioOutput,
    onPreload: webaudioPreload,
    ...options,
  };
  return repl(options);
}

Pattern.prototype.rawdsp = function () {
  return this.onSchedule(rawdspOutput, 1);
};

function audioBufferToWav(buffer, opt) {
  opt = opt || {};

  let numChannels = buffer.numberOfChannels;
  let sampleRate = buffer.sampleRate;
  let format = opt.float32 ? 3 : 1;
  let bitDepth = format === 3 ? 32 : 16;

  let result;
  if (numChannels === 2) {
    result = interleave(buffer.getChannelData(0), buffer.getChannelData(1));
  } else {
    result = buffer.getChannelData(0);
  }

  return encodeWAV(result, format, sampleRate, numChannels, bitDepth);
}

function encodeWAV(samples, format, sampleRate, numChannels, bitDepth) {
  let bytesPerSample = bitDepth / 8;
  let blockAlign = numChannels * bytesPerSample;

  let buffer = new ArrayBuffer(44 + samples.length * bytesPerSample);
  let view = new DataView(buffer);

  /* RIFF identifier */
  writeString(view, 0, 'RIFF');
  /* RIFF chunk length */
  view.setUint32(4, 36 + samples.length * bytesPerSample, true);
  /* RIFF type */
  writeString(view, 8, 'WAVE');
  /* format chunk identifier */
  writeString(view, 12, 'fmt ');
  /* format chunk length */
  view.setUint32(16, 16, true);
  /* sample format (raw) */
  view.setUint16(20, format, true);
  /* channel count */
  view.setUint16(22, numChannels, true);
  /* sample rate */
  view.setUint32(24, sampleRate, true);
  /* byte rate (sample rate * block align) */
  view.setUint32(28, sampleRate * blockAlign, true);
  /* block align (channel count * bytes per sample) */
  view.setUint16(32, blockAlign, true);
  /* bits per sample */
  view.setUint16(34, bitDepth, true);
  /* data chunk identifier */
  writeString(view, 36, 'data');
  /* data chunk length */
  view.setUint32(40, samples.length * bytesPerSample, true);
  if (format === 1) {
    // Raw PCM
    floatTo16BitPCM(view, 44, samples);
  } else {
    writeFloat32(view, 44, samples);
  }

  return buffer;
}

function interleave(inputL, inputR) {
  let length = inputL.length + inputR.length;
  let result = new Float32Array(length);

  let index = 0;
  let inputIndex = 0;

  while (index < length) {
    result[index++] = inputL[inputIndex];
    result[index++] = inputR[inputIndex];
    inputIndex++;
  }
  return result;
}

function writeFloat32(output, offset, input) {
  for (let i = 0; i < input.length; i++, offset += 4) {
    output.setFloat32(offset, input[i], true);
  }
}

function floatTo16BitPCM(output, offset, input) {
  for (let i = 0; i < input.length; i++, offset += 2) {
    let s = Math.max(-1, Math.min(1, input[i]));
    output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
}

function writeString(view, offset, string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}
