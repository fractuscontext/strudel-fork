import { describe, bench } from 'vitest';

import { mini } from '../index.mjs';

describe('mini', () => {
  bench(
    'mini',
    () => {
      mini('a b c*3 [c d e, f g] <a b [c d?]>').fast(64).firstCycle();
    },
    { time: 1000 },
  );
});
