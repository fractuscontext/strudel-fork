import { calculateContextLength, getExportCheckpoints } from '../util.mjs';
import { cps } from '@strudel/core';
import { slowcat, silence, fastcat } from '@strudel/pattern';
import { describe, expect, it } from 'vitest';

describe('getCheckpoints()', () => {
  it('Should return the start and end checkpoints for an empty pattern', () => {
    expect(getExportCheckpoints(silence, 0.5, 1, 10)).toStrictEqual([
      { cycle: 1, cps: 0.5 },
      { cycle: 10, cps: 0.5 },
    ]);
  });
  it('Should break up checkpoints for an empty pattern into chunks when a max duration is specified', () => {
    expect(getExportCheckpoints(silence, 0.5, 1, 10, 2)).toStrictEqual([
      { cycle: 1, cps: 0.5 },
      { cycle: 3, cps: 0.5 },
      { cycle: 5, cps: 0.5 },
      { cycle: 7, cps: 0.5 },
      { cycle: 9, cps: 0.5 },
      { cycle: 10, cps: 0.5 },
    ]);
  });
  it('Should create checkpoints for cps changes', () => {
    expect(getExportCheckpoints(cps(fastcat(1, 2, 3, 4)), 0.5, 0, 2)).toStrictEqual([
      { cycle: 0, cps: 1 },
      { cycle: 0.25, cps: 2 },
      { cycle: 0.5, cps: 3 },
      { cycle: 0.75, cps: 4 },
      { cycle: 1, cps: 1 },
      { cycle: 1.25, cps: 2 },
      { cycle: 1.5, cps: 3 },
      { cycle: 1.75, cps: 4 },
      { cycle: 2, cps: 0.5 },
    ]);
  });
  it('Should create checkpoints for cps changes and split into chunks when a max duration is specified', () => {
    expect(getExportCheckpoints(cps(slowcat(1, 2, 3, 4)), 0.5, 1, 5, 0.75)).toStrictEqual([
      { cycle: 1, cps: 2 },
      { cycle: 1.75, cps: 2 },
      { cycle: 2, cps: 3 },
      { cycle: 2.75, cps: 3 },
      { cycle: 3, cps: 4 },
      { cycle: 3.75, cps: 4 },
      { cycle: 4, cps: 1 },
      { cycle: 4.75, cps: 1 },
      { cycle: 5, cps: 0.5 },
    ]);
  });
});

describe('calculateContextLength()', () => {
  it('Should work when there are only the start and end checkpoints', () => {
    expect(
      calculateContextLength(
        [
          { cycle: 1, cps: 0.5 },
          { cycle: 10, cps: 0.5 },
        ],
        1000,
      ),
    ).toBe(18000);
  });
  it('Should calculate the context length correctly', () => {
    expect(
      calculateContextLength(
        [
          { cycle: 1, cps: 1 },
          { cycle: 2, cps: 0.5 },
          { cycle: 3, cps: 2 },
          { cycle: 5, cps: 1 },
          { cycle: 6, cps: 0.5 },
        ],
        1000,
      ),
    ).toBe(5000);
  });
});
