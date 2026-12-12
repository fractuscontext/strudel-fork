import { describe, bench } from 'vitest';

import { sequence, stack } from '../index.mjs';

const pat64 = sequence(...Array(64).keys());

describe('steps', () => {
  bench(
    'steps',
    () => {
      pat64.iter(64).fast(64).firstCycle();
    },
    { time: 1000 },
  );
});

describe('stack', () => {
  bench(
    'stack',
    () => {
      stack(pat64, pat64, pat64, pat64, pat64, pat64, pat64, pat64).fast(64).firstCycle();
    },
    { time: 1000 },
  );
});
