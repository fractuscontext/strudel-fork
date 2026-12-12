import { describe, bench } from 'vitest';

import { rand, useRNG } from '../index.mjs';

const testingResolution = 128;

const _generateRandomPattern = () => rand.iter(testingResolution).fast(testingResolution).firstCycle();

describe('random', () => {
  bench(
    'legacy',
    () => {
      useRNG('legacy');
      _generateRandomPattern();
    },
    {
      time: 1000,
      teardown() {
        useRNG('legacy');
      },
    },
  );

  bench(
    'precise',
    () => {
      useRNG('precise');
      _generateRandomPattern();
    },
    {
      time: 1000,
      teardown() {
        useRNG('legacy');
      },
    },
  );
});
