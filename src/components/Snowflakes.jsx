/*
 * Falling snow made of plain CSS, no canvas and no timers.
 * Positions are spread deterministically, so nothing changes on re-render.
 */

import { memo } from 'preact/compat';

function flakeStyle(index, count) {
  const slot = (index + 0.5) / count;
  // golden ratio steps spread delays and speeds without visible patterns
  const jitter = (index * 0.618034) % 1;
  return {
    '--x': `${(slot * 100).toFixed(1)}%`,
    '--size': `${(2 + jitter * 3).toFixed(1)}px`,
    '--dur': `${(9 + jitter * 9).toFixed(1)}s`,
    '--delay': `${(-jitter * 16).toFixed(1)}s`,
    '--drift': `${((jitter - 0.5) * 36).toFixed(0)}px`,
  };
}

function Snowflakes({ count = 10 }) {
  return (
    <div className="snow" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={flakeStyle(i, count)} />
      ))}
    </div>
  );
}

export default memo(Snowflakes);
