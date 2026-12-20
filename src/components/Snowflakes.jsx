/*
 * Falling snow made of plain CSS, no canvas and no timers.
 * Every third flake is a small six-armed snowflake, the rest are dots.
 * Positions are spread deterministically, so nothing changes on re-render.
 */

import { memo } from 'preact/compat';

function flakeStyle(index, count) {
  const slot = (index + 0.5) / count;
  // golden ratio steps spread delays and speeds without visible patterns
  const jitter = (index * 0.618034) % 1;
  const isCrystal = index % 3 === 0;
  return {
    '--x': `${(slot * 100).toFixed(1)}%`,
    '--size': isCrystal
      ? `${(9 + jitter * 6).toFixed(0)}px`
      : `${(2 + jitter * 3).toFixed(1)}px`,
    '--dur': `${(10 + jitter * 10).toFixed(1)}s`,
    '--delay': `${(-jitter * 18).toFixed(1)}s`,
    '--drift': `${((jitter - 0.5) * 44).toFixed(0)}px`,
    '--spin': `${(jitter > 0.5 ? 1 : -1) * (6 + jitter * 6).toFixed(0)}s`,
  };
}

function Snowflakes({ count = 10 }) {
  return (
    <div className="snow" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          className={i % 3 === 0 ? 'crystal' : undefined}
          style={flakeStyle(i, count)}
        />
      ))}
    </div>
  );
}

export default memo(Snowflakes);
