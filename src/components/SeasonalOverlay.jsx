/*
 * Holiday decoration for the whole page: a string of bulbs along the top,
 * a few baubles swinging on it, snow, and a low snowdrift at the bottom.
 * Never blocks clicks.
 * Also sets data-season on <html> so that CSS can react to the season.
 */

import { useEffect } from 'preact/hooks';
import { memo } from 'preact/compat';

import useSeason from './hooks/useSeason.js';
import Snowflakes from './Snowflakes.jsx';

const SEGMENT_WIDTH = 90;
const SEGMENT_COUNT = 28;
// bulbs sit on the sagging wire: y = 3 + 28 * t * (1 - t)
const BULBS = [0.17, 0.5, 0.83].map((t) => ({
  x: Number((SEGMENT_WIDTH * t).toFixed(1)),
  y: Number((3 + 28 * t * (1 - t)).toFixed(1)),
}));

const BAUBLES = [
  { x: '14%', len: 22, color: '#b83227', time: 4.2, delay: 0 },
  { x: '33%', len: 30, color: '#2c6fb0', time: 5.1, delay: -1.3 },
  { x: '52%', len: 20, color: '#d9a521', time: 4.6, delay: -2.2 },
  { x: '68%', len: 32, color: '#b83227', time: 5.4, delay: -0.7 },
  { x: '84%', len: 24, color: '#2c6fb0', time: 4.0, delay: -3.1 },
];

function GarlandSegment({ index }) {
  return (
    <svg
      width={SEGMENT_WIDTH}
      height="30"
      viewBox={`0 0 ${SEGMENT_WIDTH} 30`}
    >
      <path d={`M0 3Q${SEGMENT_WIDTH / 2} 17 ${SEGMENT_WIDTH} 3`} />
      {BULBS.map((bulb, i) => (
        <g key={i} className={`bulb b${(index * 3 + i) % 4}`}>
          <rect
            className="cap"
            x={bulb.x - 1.6}
            y={bulb.y - 1}
            width="3.2"
            height="3.6"
            rx="0.8"
          />
          <ellipse cx={bulb.x} cy={bulb.y + 6} rx="3.1" ry="4.3" />
        </g>
      ))}
    </svg>
  );
}

function Garland() {
  return (
    <div className="string-lights">
      {Array.from({ length: SEGMENT_COUNT }, (_, i) => (
        <GarlandSegment key={i} index={i} />
      ))}
    </div>
  );
}

function Bauble({ x, len, color, time, delay }) {
  return (
    <div
      className="bauble"
      style={{ '--x': x, '--t': `${time}s`, '--d': `${delay}s` }}
    >
      <svg width="16" height={len + 18} viewBox={`0 0 16 ${len + 18}`}>
        <line className="thread" x1="8" y1="0" x2="8" y2={len} />
        <rect className="hook" x="5.5" y={len - 1} width="5" height="4" rx="1" />
        <circle cx="8" cy={len + 10} r="7" fill={color} />
        <ellipse
          className="shine"
          cx="5.6"
          cy={len + 7.6}
          rx="1.9"
          ry="2.6"
        />
      </svg>
    </div>
  );
}

function SeasonalOverlay() {
  const season = useSeason();
  const seasonId = season?.id;

  useEffect(() => {
    const root = document.documentElement;
    if (seasonId) {
      root.dataset.season = seasonId;
    } else {
      delete root.dataset.season;
    }
    return () => {
      delete root.dataset.season;
    };
  }, [seasonId]);

  if (!season) return null;

  return (
    <div className="seasonal-overlay" aria-hidden="true">
      {season.garland && <Garland />}
      {season.garland && (
        <div className="baubles">
          {BAUBLES.map((bauble) => (
            <Bauble key={bauble.x} {...bauble} />
          ))}
        </div>
      )}
      {season.snow && <Snowflakes count={26} />}
      {season.garland && <div className="snowdrift" />}
    </div>
  );
}

export default memo(SeasonalOverlay);
