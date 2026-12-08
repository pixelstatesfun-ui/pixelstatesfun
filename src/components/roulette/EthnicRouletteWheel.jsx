/*
 * Ornate Ethnic Heritage European Roulette Wheel (0-36).
 * Features Seljuk 8-Point Star turret fretwork, Iznik Şemse central jewel,
 * Koçboynuzu brass spindle tips, Greek Meander outer rim, Steppe diamond
 * ball deflectors, and smooth counter-rotating wheel + ball drop animation.
 */

import { memo } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  ROULETTE_WHEEL_ORDER,
  getRouletteNumberColor,
} from '../../utils/rouletteRules.js';
import { playBallDrop, playWheelTick } from '../../utils/rouletteSound.js';

const CX = 160;
const CY = 160;
const SLICE_DEG = 360 / ROULETTE_WHEEL_ORDER.length;

function polarToCartesian(cx, cy, r, angleDegClockwiseFromTop) {
  const rad = ((angleDegClockwiseFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + (r * Math.cos(rad)),
    y: cy + (r * Math.sin(rad)),
  };
}

function buildWedgePath(cx, cy, innerR, outerR, startDeg, endDeg) {
  const p1 = polarToCartesian(cx, cy, outerR, startDeg);
  const p2 = polarToCartesian(cx, cy, outerR, endDeg);
  const p3 = polarToCartesian(cx, cy, innerR, endDeg);
  const p4 = polarToCartesian(cx, cy, innerR, startDeg);
  return (
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} `
    + `A ${outerR} ${outerR} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} `
    + `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)} `
    + `A ${innerR} ${innerR} 0 0 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)} Z`
  );
}

function easeOutCubic(t) {
  const inv = 1 - t;
  return 1 - (inv * inv * inv);
}

function easeOutQuart(t) {
  const inv = 1 - t;
  return 1 - (inv * inv * inv * inv);
}

const EthnicRouletteWheel = ({
  spinTrigger = 0,
  targetNumber = null,
  isSpinning = false,
  muted = false,
  onSpinVisualComplete = null,
}) => {
  const [wheelAngle, setWheelAngle] = useState(0);
  const [ballAngle, setBallAngle] = useState(0);
  const [ballRadius, setBallRadius] = useState(86);
  const [settledNumber, setSettledNumber] = useState(null);

  const wheelAngleRef = useRef(0);
  const mutedRef = useRef(muted);
  const onCompleteRef = useRef(onSpinVisualComplete);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    onCompleteRef.current = onSpinVisualComplete;
  }, [onSpinVisualComplete]);

  const pockets = useMemo(() => ROULETTE_WHEEL_ORDER.map((num, idx) => {
    const centerDeg = idx * SLICE_DEG;
    const startDeg = centerDeg - (SLICE_DEG / 2);
    const endDeg = centerDeg + (SLICE_DEG / 2);
    const color = getRouletteNumberColor(num);
    const fill = color === 'green'
      ? '#157a52'
      : (color === 'red' ? '#9e1522' : '#141a26');
    const pocketFill = color === 'green'
      ? '#0e593b'
      : (color === 'red' ? '#700d17' : '#0b0f17');
    const labelPos = polarToCartesian(CX, CY, 114, centerDeg);

    return {
      num,
      idx,
      color,
      centerDeg,
      outerPath: buildWedgePath(CX, CY, 96, 130, startDeg, endDeg),
      pocketPath: buildWedgePath(CX, CY, 76, 96, startDeg, endDeg),
      fill,
      pocketFill,
      labelX: labelPos.x,
      labelY: labelPos.y,
    };
  }), []);

  const deflectors = useMemo(() => {
    const list = [];
    for (let i = 0; i < 8; i += 1) {
      const deg = (i * 45) + 22.5;
      const pos = polarToCartesian(CX, CY, 141, deg);
      list.push({ i, x: pos.x, y: pos.y, deg });
    }
    return list;
  }, []);

  useEffect(() => {
    if (!spinTrigger || targetNumber === null || targetNumber === undefined) {
      return undefined;
    }

    const targetIdx = ROULETTE_WHEEL_ORDER.indexOf(Number(targetNumber));
    if (targetIdx < 0) return undefined;

    const prefersReduced = typeof window !== 'undefined'
      && window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const durationMs = prefersReduced ? 450 : 3800;
    const startWheel = wheelAngleRef.current % 360;
    const extraWheelTurns = prefersReduced ? 360 : (360 * 3) + ((targetIdx * 17) % 120);
    const endWheel = startWheel + extraWheelTurns;

    // Exact angle of the target pocket when the wheel stops
    const finalPocketAngle = endWheel + (targetIdx * SLICE_DEG);
    // Ball orbits counter-clockwise from several turns ahead into the exact pocket
    const ballTurns = prefersReduced ? 360 : 360 * 6;
    const startBall = finalPocketAngle + ballTurns;

    let rafId = 0;
    let startTime = null;
    let lastTickBucket = -1;
    let droppedSoundPlayed = false;

    setSettledNumber(null);

    const step = (ts) => {
      if (startTime === null) startTime = ts;
      const elapsed = ts - startTime;
      const t = Math.min(1, elapsed / durationMs);

      const curWheel = startWheel + ((endWheel - startWheel) * easeOutCubic(t));
      wheelAngleRef.current = curWheel;

      // Ball decelerates independently until t=0.84, then drops into the pocket and rides with the wheel
      let curBallAngle;
      let curBallRadius;
      if (t < 0.84) {
        const bt = t / 0.84;
        const dropProgress = bt > 0.62 ? (bt - 0.62) / 0.38 : 0;
        const easedBall = easeOutQuart(bt);
        const dropTargetAt84 = (startWheel + ((endWheel - startWheel) * easeOutCubic(0.84)))
          + (targetIdx * SLICE_DEG);
        curBallAngle = startBall + ((dropTargetAt84 - startBall) * easedBall);
        const bounce = dropProgress > 0
          ? Math.sin(dropProgress * Math.PI * 3) * (1 - dropProgress) * 5.5
          : 0;
        curBallRadius = 136 - (49.5 * easeOutCubic(dropProgress)) + bounce;

        // Tick audio every pocket crossed while slowing down
        const tickBucket = Math.floor(Math.abs(curBallAngle - curWheel) / 36);
        if (!prefersReduced && tickBucket !== lastTickBucket && t < 0.8) {
          lastTickBucket = tickBucket;
          playWheelTick(mutedRef.current, Math.round((1 - t) * 260));
        }
      } else {
        if (!droppedSoundPlayed) {
          droppedSoundPlayed = true;
          playBallDrop(mutedRef.current);
        }
        const settleT = (t - 0.84) / 0.16;
        const microBounce = Math.sin(settleT * Math.PI * 2) * (1 - settleT) * 2.2;
        curBallAngle = curWheel + (targetIdx * SLICE_DEG);
        curBallRadius = 86 + microBounce;
      }

      setWheelAngle(curWheel);
      setBallAngle(curBallAngle);
      setBallRadius(curBallRadius);

      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        wheelAngleRef.current = endWheel % 360;
        setWheelAngle(endWheel);
        setBallAngle(endWheel + (targetIdx * SLICE_DEG));
        setBallRadius(86);
        setSettledNumber(Number(targetNumber));
        if (typeof onCompleteRef.current === 'function') {
          onCompleteRef.current();
        }
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [spinTrigger, targetNumber]);

  const ballPos = polarToCartesian(CX, CY, ballRadius, ballAngle);
  const displayNum = !isSpinning && settledNumber !== null ? settledNumber : null;
  const displayColor = displayNum !== null ? getRouletteNumberColor(displayNum) : null;
  const hubFill = displayColor === 'green'
    ? '#157a52'
    : displayColor === 'red'
      ? '#9e1522'
      : displayColor === 'black'
        ? '#141a26'
        : '#103527';

  return (
    <div className={`rl-wheel-wrap${isSpinning ? ' is-spinning' : ''}`}>
      <svg
        viewBox="0 0 320 320"
        className="rl-wheel-svg"
        role="img"
        aria-label={displayNum !== null ? `Roulette wheel landed on ${displayNum}` : 'European Roulette wheel'}
      >
        <defs>
          <radialGradient id="rlWoodRim" cx="50%" cy="50%" r="50%">
            <stop offset="76%" stopColor="#3c180f" />
            <stop offset="88%" stopColor="#5a2415" />
            <stop offset="96%" stopColor="#2a0f08" />
            <stop offset="100%" stopColor="#140704" />
          </radialGradient>
          <radialGradient id="rlBallGrad" cx="35%" cy="30%" r="65%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#f3ead5" />
            <stop offset="100%" stopColor="#a69578" />
          </radialGradient>
          <radialGradient id="rlBrassCenter" cx="40%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#ffe49e" />
            <stop offset="50%" stopColor="#d99a26" />
            <stop offset="100%" stopColor="#7a4c0b" />
          </radialGradient>
        </defs>

        {/* Outer Carved Mahogany Bowl & Gilded Trim */}
        <circle cx={CX} cy={CY} r="156" fill="url(#rlWoodRim)" stroke="#e6a832" strokeWidth="2.5" />
        <circle
          cx={CX}
          cy={CY}
          r="149"
          fill="none"
          stroke="#f5c969"
          strokeWidth="1"
          strokeDasharray="6 4"
          strokeOpacity="0.45"
        />

        {/* Ball Track Groove */}
        <circle cx={CX} cy={CY} r="144" fill="#1d0d08" fillOpacity="0.62" stroke="#b3781e" strokeWidth="1" />

        {/* 8 Steppe Geometric Diamond Brass Deflectors */}
        {deflectors.map((d) => (
          <g key={d.i} transform={`translate(${d.x.toFixed(2)}, ${d.y.toFixed(2)}) rotate(${d.deg})`}>
            <polygon
              points="0,-4.5 3.2,0 0,4.5 -3.2,0"
              fill="#f3c159"
              stroke="#5a3408"
              strokeWidth="0.7"
            />
          </g>
        ))}

        {/* Rotating Rotor: 37 European Pockets + Ethnic Seljuk Star Turret */}
        <g transform={`rotate(${wheelAngle.toFixed(3)} ${CX} ${CY})`}>
          <circle cx={CX} cy={CY} r="131" fill="#0d131d" stroke="#e6a832" strokeWidth="1.8" />

          {pockets.map((p) => {
            const isWinningPocket = !isSpinning && settledNumber === p.num;
            return (
              <g key={p.num}>
                <path
                  d={p.outerPath}
                  fill={p.fill}
                  stroke={isWinningPocket ? '#ffe27a' : '#d59d36'}
                  strokeWidth={isWinningPocket ? '1.8' : '0.65'}
                />
                <path
                  d={p.pocketPath}
                  fill={p.pocketFill}
                  stroke={isWinningPocket ? '#ffe27a' : '#b88326'}
                  strokeWidth={isWinningPocket ? '1.6' : '0.6'}
                />
                {isWinningPocket && (
                  <path
                    d={p.outerPath}
                    fill="#ffe27a"
                    fillOpacity="0.22"
                  />
                )}
                <text
                  x={p.labelX.toFixed(2)}
                  y={p.labelY.toFixed(2)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="8.8"
                  fontWeight="800"
                  fill={isWinningPocket ? '#fff9d6' : '#f8f0df'}
                  fontFamily="system-ui, -apple-system, sans-serif"
                  transform={`rotate(${p.centerDeg.toFixed(2)} ${p.labelX.toFixed(2)} ${p.labelY.toFixed(2)})`}
                >
                  {p.num}
                </text>
              </g>
            );
          })}

          {/* Inner Pocket Fret Ring */}
          <circle cx={CX} cy={CY} r="96" fill="none" stroke="#f0b94b" strokeWidth="1.2" />
          <circle cx={CX} cy={CY} r="76" fill="#0d2920" stroke="#f0b94b" strokeWidth="2" />

          {/* Persian / Seljuk 8-Point Star Enamel Disc */}
          <polygon
            points="160,92 174,116 202,114 190,140 214,160 190,180 202,206 174,204 160,228 146,204 118,206 130,180 106,160 130,140 118,114 146,116"
            fill="#5d0c14"
            fillOpacity="0.88"
            stroke="#f0b94b"
            strokeWidth="1.4"
          />
          <polygon
            points="160,104 170,124 192,124 182,144 200,160 182,176 192,196 170,196 160,216 150,196 128,196 138,176 120,160 138,144 128,124 150,124"
            fill="none"
            stroke="#45c896"
            strokeWidth="1.15"
            strokeOpacity="0.85"
          />

          {/* 4 Radial Brass Spindle Arms with Koçboynuzu Scrolls */}
          {[0, 90, 180, 270].map((deg) => (
            <g key={deg} transform={`rotate(${deg} ${CX} ${CY})`}>
              <line x1={CX} y1={CY - 32} x2={CX} y2={CY - 64} stroke="url(#rlBrassCenter)" strokeWidth="4.2" strokeLinecap="round" />
              <path
                d={`M ${CX} ${CY - 68} C ${CX - 7} ${CY - 68} ${CX - 9} ${CY - 62} ${CX - 5} ${CY - 59} C ${CX - 2} ${CY - 57} ${CX} ${CY - 59} ${CX} ${CY - 56} C ${CX} ${CY - 59} ${CX + 2} ${CY - 57} ${CX + 5} ${CY - 59} C ${CX + 9} ${CY - 62} ${CX + 7} ${CY - 68} ${CX} ${CY - 68}`}
                fill="none"
                stroke="#ffe18c"
                strokeWidth="1.4"
              />
              <circle cx={CX} cy={CY - 62} r="3.2" fill="#ffe18c" stroke="#5a3408" strokeWidth="0.9" />
            </g>
          ))}
        </g>

        {/* Orbiting Ivory Ball */}
        <circle
          cx={ballPos.x.toFixed(2)}
          cy={ballPos.y.toFixed(2)}
          r="5.6"
          fill="url(#rlBallGrad)"
          stroke="#5f523f"
          strokeWidth="0.8"
        />

        {/* Stationary Central Iznik Medallion Display */}
        <circle cx={CX} cy={CY} r="34" fill="url(#rlBrassCenter)" stroke="#4c2c06" strokeWidth="1.5" />
        <circle cx={CX} cy={CY} r="28" fill={hubFill} stroke="#ffe28c" strokeWidth="1.4" />
        {displayNum !== null ? (
          <text
            x={CX}
            y={CY + 1}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="24"
            fontWeight="900"
            fill="#fff9eb"
            fontFamily="Georgia, serif"
          >
            {displayNum}
          </text>
        ) : (
          <g aria-hidden="true">
            <polygon
              points="160,141 169,160 160,179 151,160"
              fill="#f0a424"
              fillOpacity="0.9"
              stroke="#fff3cf"
              strokeWidth="0.9"
            />
            <circle cx={CX} cy={CY} r="4.5" fill="#103527" stroke="#ffe18c" strokeWidth="1" />
          </g>
        )}
      </svg>
    </div>
  );
};

export default memo(EthnicRouletteWheel);
