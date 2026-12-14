import { useEffect, useRef, useState } from 'react';
import { detectLoop } from '@src/repl/detectLoop.mjs';

const clock = (seconds) => {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${Math.floor(s % 60)
    .toString()
    .padStart(2, '0')}`;
};

const round = (n) => Math.round(n * 1000) / 1000;

// Scrubbable position bar: drag (or arrow keys) to jump the scheduler to a cycle.
// After each evaluation the loop length is detected from the pattern itself; the bar
// wraps back to 0:00 each time the pattern comes round again. Typing a length overrides it.
export function SeekBar({ context }) {
  const { editorRef, started, activeCode } = context;
  const [detected, setDetected] = useState(); // cycles, undefined while unknown
  const [detecting, setDetecting] = useState(false);
  const [manual, setManual] = useState(''); // typed override, '' = auto
  const [pos, setPos] = useState(0); // absolute scheduler cycle
  const dragging = useRef(false);

  const scheduler = () => editorRef.current?.repl?.scheduler;
  const cps = scheduler()?.cps || 0.5;
  const length = Number(manual) > 0 ? Number(manual) : detected;
  const fallback = 16; // bar range while the length is unknown
  const span = length ?? Math.max(fallback, Math.ceil(pos));
  // position within the current pass of the loop
  const loopStart = length ? Math.floor(pos / length + 1e-9) * length : 0;
  const inLoop = pos - loopStart;

  // detect the loop length whenever new code is evaluated
  useEffect(() => {
    const pattern = scheduler()?.pattern;
    if (!pattern) return;
    let cancelled = false;
    setDetecting(true);
    detectLoop(pattern, { controls: { _cps: scheduler().cps }, isCancelled: () => cancelled })
      .then((L) => !cancelled && setDetected(L))
      .catch(() => !cancelled && setDetected(undefined))
      .finally(() => !cancelled && setDetecting(false));
    return () => {
      cancelled = true;
    };
  }, [activeCode]);

  // follow playback
  useEffect(() => {
    if (!started) {
      // stop() rewinds the scheduler to cycle 0
      setPos(scheduler()?.lastEnd ?? 0);
      return;
    }
    const id = setInterval(() => {
      if (!dragging.current) setPos(scheduler()?.now() ?? 0);
    }, 100);
    return () => clearInterval(id);
  }, [started]);

  // the bar works within the current pass, so a jump stays in it
  const seek = (offset) => {
    const cycle = loopStart + offset;
    setPos(cycle);
    scheduler()?.seek?.(cycle);
  };

  const lengthLabel = length ? clock(length / cps) : detecting ? '…' : '?';

  return (
    <div className="flex items-center gap-2 px-3 py-1 border-t border-muted text-sm text-foreground select-none">
      <span className="tabular-nums w-24 shrink-0">
        {clock(inLoop / cps)} / {lengthLabel}
      </span>
      <input
        type="range"
        className="grow accent-foreground"
        min={0}
        max={span}
        step={0.01}
        value={Math.min(inLoop, span)}
        onPointerDown={() => (dragging.current = true)}
        // while dragging only move the thumb; jump on release so the audio doesn't stutter
        onChange={(e) => {
          const offset = Number(e.target.value);
          dragging.current ? setPos(loopStart + offset) : seek(offset);
        }}
        onPointerUp={(e) => {
          dragging.current = false;
          seek(Number(e.currentTarget.value));
        }}
      />
      <span className="tabular-nums w-16 shrink-0 text-right" title="cycle within the loop">
        {inLoop.toFixed(2)}
      </span>
      <label
        className="flex items-center gap-1 shrink-0"
        title="loop length in cycles: detected from the pattern, type a number to override, clear it for auto"
      >
        len
        <input
          type="number"
          className="w-20 bg-background border border-muted rounded px-1"
          min={0}
          step="any"
          placeholder={detected ? `${round(detected)}` : detecting ? '…' : 'auto'}
          value={manual}
          onChange={(e) => setManual(e.target.value)}
        />
      </label>
    </div>
  );
}
