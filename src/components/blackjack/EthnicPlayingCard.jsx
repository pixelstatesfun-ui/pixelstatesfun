/*
 * Ethnic Heritage Playing Card component.
 * Richly weaves PixelStates' curated multi-civilization motifs into every card:
 * - Turkish Koçboynuzu scrollwork & Iznik Şemse medallions
 * - Persian / Seljuk 8-Point Star & Arab Silk Road Radial Fan-Arch
 * - Tatar Beaded-Arch wave lattice & Slavic / Steppe Geometric Diamonds
 * - Greek Meander key borders, Native Stepped-Diamonds & Majolica filigree
 */

import { memo } from 'preact/compat';

const SUIT_META = {
  spades: {
    symbol: '♠',
    color: '#131d33',
    accent: '#c9972b',
    tint: '#14b5ad',
    lineage: 'seljuk',
  },
  hearts: {
    symbol: '♥',
    color: '#9b1122',
    accent: '#d99a26',
    tint: '#32ab7d',
    lineage: 'iznik',
  },
  diamonds: {
    symbol: '♦',
    color: '#b8241d',
    accent: '#14b5ad',
    tint: '#d99a26',
    lineage: 'steppe',
  },
  clubs: {
    symbol: '♣',
    color: '#0e3c2d',
    accent: '#d99a26',
    tint: '#8c1522',
    lineage: 'silkroad',
  },
};

function renderSuitMedallion(lineage, color, accent, tint) {
  if (lineage === 'seljuk') {
    // Persian / Seljuk 8-Point Star + Koçboynuzu crest
    return (
      <g>
        <polygon
          points="50,24 57,36 70,35 64,48 76,58 64,68 70,81 57,80 50,92 43,80 30,81 36,68 24,58 36,48 30,35 43,36"
          fill={accent}
          fillOpacity="0.16"
          stroke={accent}
          strokeWidth="1.4"
        />
        <polygon
          points="50,32 56,43 68,43 60,58 68,73 56,73 50,84 44,73 32,73 40,58 32,43 44,43"
          fill="none"
          stroke={tint}
          strokeWidth="1.2"
          strokeOpacity="0.7"
        />
        <path
          d="M50 38 C44 38 42 42 45 45 C47 47 50 46 50 50 C50 46 53 47 55 45 C58 42 56 38 50 38 Z"
          fill="none"
          stroke={color}
          strokeWidth="1.15"
          strokeOpacity="0.55"
        />
        <path
          d="M50 78 C44 78 42 74 45 71 C47 69 50 70 50 66 C50 70 53 69 55 71 C58 74 56 78 50 78 Z"
          fill="none"
          stroke={color}
          strokeWidth="1.15"
          strokeOpacity="0.55"
        />
      </g>
    );
  }

  if (lineage === 'iznik') {
    // Turkish Iznik Şemse + Tatar Beaded Arch
    return (
      <g>
        <path
          d="M50 22 C61 32 69 44 69 58 C69 72 61 84 50 94 C39 84 31 72 31 58 C31 44 39 32 50 22 Z"
          fill={color}
          fillOpacity="0.08"
          stroke={accent}
          strokeWidth="1.5"
        />
        <path
          d="M50 30 C57 38 62 47 62 58 C62 69 57 78 50 86 C43 78 38 69 38 58 C38 47 43 38 50 30 Z"
          fill="none"
          stroke={tint}
          strokeWidth="1.2"
          strokeDasharray="2.5 2"
        />
        <path
          d="M22 58 C31 32 41 32 50 58 C59 84 69 84 78 58"
          fill="none"
          stroke={accent}
          strokeWidth="1.1"
          strokeDasharray="2 3"
          strokeOpacity="0.65"
        />
        <path
          d="M22 58 C31 84 41 84 50 58 C59 32 69 32 78 58"
          fill="none"
          stroke={accent}
          strokeWidth="1.1"
          strokeDasharray="2 3"
          strokeOpacity="0.65"
        />
      </g>
    );
  }

  if (lineage === 'steppe') {
    // Slavic / Steppe Geometric Diamond + Native Stepped-Diamond
    return (
      <g>
        <polygon
          points="50,22 76,58 50,94 24,58"
          fill={color}
          fillOpacity="0.08"
          stroke={accent}
          strokeWidth="1.5"
        />
        <path
          d="M50 29 L55 36 L62 36 L62 43 L69 43 L69 50 L74 58 L69 66 L69 73 L62 73 L62 80 L55 80 L50 87 L45 80 L38 80 L38 73 L31 73 L31 66 L26 58 L31 50 L31 43 L38 43 L38 36 L45 36 Z"
          fill="none"
          stroke={tint}
          strokeWidth="1.25"
          strokeOpacity="0.78"
        />
        <polygon
          points="50,40 63,58 50,76 37,58"
          fill={accent}
          fillOpacity="0.16"
          stroke={color}
          strokeWidth="1.1"
          strokeOpacity="0.55"
        />
      </g>
    );
  }

  // Arab / Silk Road Radial Fan-Arch + Greek Meander + Majolica
  return (
    <g>
      <circle
        cx="50"
        cy="58"
        r="27"
        fill={color}
        fillOpacity="0.08"
        stroke={accent}
        strokeWidth="1.4"
      />
      <path
        d="M26 70 A24 24 0 0 1 74 70 M26 46 A24 24 0 0 0 74 46"
        fill="none"
        stroke={accent}
        strokeWidth="1.15"
        strokeOpacity="0.7"
      />
      <path
        d="M50 31 L50 85 M23 58 L77 58 M31 39 L69 77 M69 39 L31 77"
        stroke={tint}
        strokeWidth="0.95"
        strokeOpacity="0.4"
      />
      <polygon
        points="50,36 55,48 68,50 58,59 61,72 50,65 39,72 42,59 32,50 45,48"
        fill={accent}
        fillOpacity="0.18"
        stroke={color}
        strokeWidth="1.1"
        strokeOpacity="0.6"
      />
    </g>
  );
}

function renderCourtCrown(rank, color, accent) {
  if (rank === 'K') {
    // Sultan / Kağan gilded crown with Koçboynuzu tips
    return (
      <path
        d="M36 42 L39 30 L45 36 L50 26 L55 36 L61 30 L64 42 Z"
        fill={accent}
        stroke={color}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    );
  }
  if (rank === 'Q') {
    // Hatun Iznik lotus diadem
    return (
      <path
        d="M37 42 C37 33 43 32 46 37 C48 29 52 29 54 37 C57 32 63 33 63 42 Z"
        fill={accent}
        stroke={color}
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    );
  }
  if (rank === 'J') {
    // Alp steppe shield crest
    return (
      <polygon
        points="50,27 60,33 57,42 43,42 40,33"
        fill={accent}
        stroke={color}
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    );
  }
  return null;
}

const EthnicCardBack = ({ compact }) => (
  <div className={`ethnic-card ethnic-card-back${compact ? ' is-compact' : ''}`} aria-hidden="true">
    <svg viewBox="0 0 100 140" className="ethnic-card-svg" role="presentation">
      {/* Rich Velvet Crimson & Obsidian Lacquered Base */}
      <rect x="2" y="2" width="96" height="136" rx="8" fill="#46060b" stroke="#f0a424" strokeWidth="2.4" />
      <rect x="6" y="6" width="88" height="128" rx="5.5" fill="#16091c" stroke="#ffc44d" strokeWidth="1" />

      {/* Greek Meander + Native Stepped-Diamond Top & Bottom Friezes */}
      <rect x="8" y="8" width="84" height="11" fill="#2b956f" fillOpacity="0.92" />
      <path
        d="M11 16.5 H20 V11 H14 V14.2 H17.5 M25 13.5 L30 10.5 L35 13.5 L30 16.5 Z M40 16.5 H49 V11 H43 V14.2 H46.5 M53 13.5 L58 10.5 L63 13.5 L58 16.5 Z M67 16.5 H76 V11 H70 V14.2 H73.5 M80 13.5 L85 10.5 L90 13.5 L85 16.5 Z"
        fill="none"
        stroke="#46060b"
        strokeWidth="1.35"
        strokeLinecap="square"
      />
      <rect x="8" y="121" width="84" height="11" fill="#2b956f" fillOpacity="0.92" />
      <path
        d="M11 129.5 H20 V124 H14 V127.2 H17.5 M25 126.5 L30 123.5 L35 126.5 L30 129.5 Z M40 129.5 H49 V124 H43 V127.2 H46.5 M53 126.5 L58 123.5 L63 126.5 L58 129.5 Z M67 129.5 H76 V124 H70 V127.2 H73.5 M80 126.5 L85 123.5 L90 126.5 L85 129.5 Z"
        fill="none"
        stroke="#46060b"
        strokeWidth="1.35"
        strokeLinecap="square"
      />

      {/* Side Slavic Geometric Diamond Chains */}
      <path
        d="M12 24 L16 32 L12 40 L8 32 Z M12 44 L16 52 L12 60 L8 52 Z M12 64 L16 72 L12 80 L8 72 Z M12 84 L16 92 L12 100 L8 92 Z M12 104 L16 112 L12 118 L8 112 Z"
        fill="#f0a424"
        fillOpacity="0.24"
        stroke="#ffc44d"
        strokeWidth="0.95"
      />
      <path
        d="M88 24 L92 32 L88 40 L84 32 Z M88 44 L92 52 L88 60 L84 52 Z M88 64 L92 72 L88 80 L84 72 Z M88 84 L92 92 L88 100 L84 92 Z M88 104 L92 112 L88 118 L84 112 Z"
        fill="#f0a424"
        fillOpacity="0.24"
        stroke="#ffc44d"
        strokeWidth="0.95"
      />

      {/* Tatar Beaded Arch & Silk Road Radial Fan Background Lattice */}
      <path
        d="M18 70 C30 28 42 28 50 70 C58 112 70 112 82 70 M18 70 C30 112 42 112 50 70 C58 28 70 28 82 70"
        fill="none"
        stroke="#ffc44d"
        strokeWidth="1.1"
        strokeDasharray="2.2 3"
        strokeOpacity="0.45"
      />
      <path
        d="M22 115 A28 28 0 0 1 78 115 M22 25 A28 28 0 0 0 78 25"
        fill="none"
        stroke="#45c896"
        strokeWidth="1.15"
        strokeOpacity="0.55"
      />

      {/* Turkish Koçboynuzu Top & Bottom Scrollwork */}
      <path
        d="M50 26 C42 26 39 32 43 36 C46 39 50 37 50 42 C50 37 54 39 57 36 C61 32 58 26 50 26 Z M50 114 C42 114 39 108 43 104 C46 101 50 103 50 98 C50 103 54 101 57 104 C61 108 58 114 50 114 Z"
        fill="none"
        stroke="#f0a424"
        strokeWidth="1.8"
        strokeLinecap="round"
      />

      {/* Persian / Seljuk 8-Point Star + Turkish Iznik Şemse Center Jewel */}
      <polygon
        points="50,36 58,48 72,47 65,60 77,70 65,80 72,93 58,92 50,104 42,92 28,93 35,80 23,70 35,60 28,47 42,48"
        fill="#6b0b10"
        stroke="#ffc44d"
        strokeWidth="1.5"
      />
      <path
        d="M50 46 C59 54 63 62 63 70 C63 78 59 86 50 94 C41 86 37 78 37 70 C37 62 41 54 50 46 Z"
        fill="#1e6e52"
        stroke="#ffc44d"
        strokeWidth="1.3"
      />
      <polygon
        points="50,56 58,70 50,84 42,70"
        fill="#f0a424"
        stroke="#fff3cf"
        strokeWidth="0.9"
      />
      <circle cx="50" cy="70" r="3.6" fill="#46060b" stroke="#ffc44d" strokeWidth="1" />
    </svg>
  </div>
);

const EthnicPlayingCard = ({
  suit = 'spades',
  rank = 'A',
  hidden = false,
  compact = false,
  isNew = false,
}) => {
  if (hidden) {
    return <EthnicCardBack compact={compact} />;
  }

  const meta = SUIT_META[suit] || SUIT_META.spades;
  const isCourt = rank === 'K' || rank === 'Q' || rank === 'J';
  const isAce = rank === 'A';
  const cardLabel = `${rank} ${meta.symbol}`;

  return (
    <div
      className={`ethnic-card ethnic-card-front suit-${suit}${compact ? ' is-compact' : ''}${isNew ? ' is-dealt' : ''}`}
      aria-label={cardLabel}
    >
      <svg viewBox="0 0 100 140" className="ethnic-card-svg" role="img" aria-label={cardLabel}>
        {/* Warm Ivory Parchment Card Face + Gilded Metallic Outer Border */}
        <rect x="2" y="2" width="96" height="136" rx="8" fill="#fbf4e4" stroke="#cfa041" strokeWidth="2.2" />
        <rect x="6" y="6" width="88" height="128" rx="5" fill="none" stroke={meta.accent} strokeWidth="0.9" strokeOpacity="0.65" />

        {/* Subtle Greek Meander & Steppe Micro-Border Frame */}
        <path
          d="M24 9.5 H76 M24 130.5 H76 M9.5 34 V106 M90.5 34 V106"
          stroke={meta.tint}
          strokeWidth="0.85"
          strokeDasharray="3 2.5"
          strokeOpacity="0.45"
        />

        {/* Delicate Koçboynuzu Corner Scrolls (Top-Right & Bottom-Left) */}
        <path
          d="M84 12 C78 12 75 16 78 19 C80 21 83 19 82 17 M16 128 C22 128 25 124 22 121 C20 119 17 121 18 123"
          fill="none"
          stroke={meta.accent}
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        {/* Steppe Geometric Diamonds on Mid-Edges */}
        <polygon points="50,6.5 53,9.5 50,12.5 47,9.5" fill={meta.accent} fillOpacity="0.8" />
        <polygon points="50,127.5 53,130.5 50,133.5 47,130.5" fill={meta.accent} fillOpacity="0.8" />

        {/* Central Ethnic Suit Lineage Medallion */}
        <g transform="translate(0, 12)">
          {renderSuitMedallion(meta.lineage, meta.color, meta.accent, meta.tint)}
          {isCourt && renderCourtCrown(rank, meta.color, meta.accent)}
        </g>

        {/* Central Suit / Court Emblem */}
        {isAce ? (
          <text
            x="50"
            y="81"
            textAnchor="middle"
            fontSize="36"
            fontWeight="700"
            fill={meta.color}
            fontFamily="Georgia, serif"
          >
            {meta.symbol}
          </text>
        ) : isCourt ? (
          <>
            <text
              x="50"
              y="81"
              textAnchor="middle"
              fontSize="26"
              fontWeight="800"
              fill={meta.color}
              fontFamily="Georgia, serif"
            >
              {rank}
            </text>
            <text
              x="50"
              y="98"
              textAnchor="middle"
              fontSize="16"
              fill={meta.color}
            >
              {meta.symbol}
            </text>
          </>
        ) : (
          <>
            <text
              x="50"
              y="78"
              textAnchor="middle"
              fontSize="28"
              fontWeight="700"
              fill={meta.color}
              fontFamily="Georgia, serif"
            >
              {meta.symbol}
            </text>
            <text
              x="50"
              y="97"
              textAnchor="middle"
              fontSize="12.5"
              fontWeight="800"
              fill={meta.color}
              fillOpacity="0.72"
            >
              {rank}
            </text>
          </>
        )}

        {/* Top-Left Crisp Rank & Suit Index */}
        <text
          x="15.5"
          y="23"
          textAnchor="middle"
          fontSize={rank === '10' ? '13.5' : '15.5'}
          fontWeight="800"
          fill={meta.color}
          fontFamily="Georgia, serif"
        >
          {rank}
        </text>
        <text
          x="15.5"
          y="36"
          textAnchor="middle"
          fontSize="13.5"
          fill={meta.color}
        >
          {meta.symbol}
        </text>

        {/* Bottom-Right Rotated Crisp Rank & Suit Index */}
        <g transform="rotate(180 50 70)">
          <text
            x="15.5"
            y="23"
            textAnchor="middle"
            fontSize={rank === '10' ? '13.5' : '15.5'}
            fontWeight="800"
            fill={meta.color}
            fontFamily="Georgia, serif"
          >
            {rank}
          </text>
          <text
            x="15.5"
            y="36"
            textAnchor="middle"
            fontSize="13.5"
            fill={meta.color}
          >
            {meta.symbol}
          </text>
        </g>
      </svg>
    </div>
  );
};

export default memo(EthnicPlayingCard);
