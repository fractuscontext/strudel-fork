import { queryCode, testCycles } from '../test/runtime.mjs';
import * as tunes from '../website/src/repl/tunes.mjs';
import { describe, bench } from 'vitest';

const tuneKeys = Object.keys(tunes);

describe('renders tunes', () => {
  tuneKeys.forEach((key) => {
    describe(key, () => {
      bench(key, async () => {
        await queryCode(tunes[key], testCycles[key] || 1);
      });
    });
  });
});
