import React from 'react';

export const GaneshaEmblem: React.FC<{ className?: string }> = ({ className = 'h-12 w-12' }) => (
  <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
    <circle cx="40" cy="40" r="36" stroke="#C89232" strokeWidth="1.2" strokeDasharray="3 3" />
    <circle cx="40" cy="40" r="31" fill="#6E0F19" stroke="#E5C06E" strokeWidth="1.5" />
    {/* Crown / Mukut */}
    <path d="M31 24 L40 13 L49 24 Z" fill="#E5C06E" />
    <path d="M28 27 Q40 21 52 27" stroke="#E5C06E" strokeWidth="2.2" strokeLinecap="round" />
    {/* Ears */}
    <path
      d="M28 31 C20 30, 19 44, 28 45"
      stroke="#E5C06E"
      strokeWidth="2"
      fill="rgba(229,192,110,0.18)"
      strokeLinecap="round"
    />
    <path
      d="M52 31 C60 30, 61 44, 52 45"
      stroke="#E5C06E"
      strokeWidth="2"
      fill="rgba(229,192,110,0.18)"
      strokeLinecap="round"
    />
    {/* Face & Trunk */}
    <path
      d="M31 30 C31 26, 49 26, 49 30 C49 41, 43 44, 41 49 C40 53, 45 55, 48 52"
      stroke="#F8E7BF"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    {/* Tilak */}
    <path d="M40 26 V32" stroke="#E5C06E" strokeWidth="2" strokeLinecap="round" />
    {/* Blessing base */}
    <path d="M28 59 Q40 64 52 59" stroke="#E5C06E" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const PatrikaBannerRibbon: React.FC<{
  title: string;
  className?: string;
}> = ({ title, className = '' }) => (
  <div className={`inline-flex items-center justify-center gap-3 ${className}`}>
    <svg viewBox="0 0 48 24" className="h-5 w-10 text-[#9B1B27] shrink-0" aria-hidden="true">
      <path
        d="M46 12 C34 12, 28 4, 14 6 C22 10, 22 14, 14 18 C28 20, 34 12, 46 12 Z"
        fill="currentColor"
      />
      <path d="M18 12 L2 8 M18 12 L4 16" stroke="#C89232" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
    <div className="rounded-full border-2 border-[#C89232] bg-gradient-to-b from-[#7B111E] to-[#520A12] px-8 py-2 shadow-sm">
      <span className="font-display text-2xl sm:text-4xl font-bold tracking-wide text-[#FBE6B2]">
        {title}
      </span>
    </div>
    <svg viewBox="0 0 48 24" className="h-5 w-10 text-[#9B1B27] scale-x-[-1] shrink-0" aria-hidden="true">
      <path
        d="M46 12 C34 12, 28 4, 14 6 C22 10, 22 14, 14 18 C28 20, 34 12, 46 12 Z"
        fill="currentColor"
      />
      <path d="M18 12 L2 8 M18 12 L4 16" stroke="#C89232" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  </div>
);

export const KalashMotif: React.FC<{ className?: string }> = ({ className = 'h-14 w-14' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <path d="M32 22 C24 12, 16 14, 18 22" fill="#2E6B34" stroke="#E5C06E" strokeWidth="1" />
    <path d="M32 22 C40 12, 48 14, 46 22" fill="#2E6B34" stroke="#E5C06E" strokeWidth="1" />
    <path d="M32 20 C30 8, 34 8, 32 20" fill="#3B8242" />
    <circle cx="32" cy="21" r="6" fill="#7D4A24" stroke="#E5C06E" strokeWidth="1.1" />
    <path
      d="M23 27 H41 L38 33 C45 37, 46 50, 37 55 H27 C18 50, 19 37, 26 33 Z"
      fill="url(#kalashGrad)"
      stroke="#7B111E"
      strokeWidth="1.2"
    />
    <circle cx="32" cy="43" r="3.5" fill="#7B111E" />
    <defs>
      <linearGradient id="kalashGrad" x1="20" y1="27" x2="44" y2="55" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F4CE78" />
        <stop offset="1" stopColor="#B87B24" />
      </linearGradient>
    </defs>
  </svg>
);

const RoseLeaf: React.FC<{ x: number; y: number; angle: number; scale?: number }> = ({
  x,
  y,
  angle,
  scale = 1,
}) => (
  <g transform={`translate(${x}, ${y}) rotate(${angle}) scale(${scale})`}>
    <path
      d="M0 0 C6 -8, 17 -8, 22 0 C17 8, 6 8, 0 0 Z"
      fill="#265C2E"
      stroke="#153A1B"
      strokeWidth="0.6"
    />
    <path d="M2 0 L19 0 M8 0 L12 -3 M12 0 L16 3" stroke="#6BA85E" strokeWidth="0.6" />
  </g>
);

const VelvetRoseBloom: React.FC<{
  cx: number;
  cy: number;
  r?: number;
  variant?: 'crimson' | 'blush';
}> = ({ cx, cy, r = 10, variant = 'crimson' }) => {
  const outer = variant === 'crimson' ? '#7B0E1D' : '#D97B8C';
  const mid = variant === 'crimson' ? '#B21B2E' : '#EDA0AE';
  const inner = variant === 'crimson' ? '#D6384B' : '#FAD0D8';
  const edge = variant === 'crimson' ? '#F3B8B8' : '#FFFFFF';
  const core = variant === 'crimson' ? '#540610' : '#B84A5E';

  return (
    <g transform={`translate(${cx}, ${cy})`}>
      {/* Outer scalloped rose petals */}
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <ellipse
          key={deg}
          cx={r * 0.34}
          cy={0}
          rx={r * 0.68}
          ry={r * 0.56}
          transform={`rotate(${deg})`}
          fill={outer}
          stroke={core}
          strokeWidth="0.45"
        />
      ))}
      {/* Middle cupped petals */}
      {[30, 102, 174, 246, 318].map((deg) => (
        <ellipse
          key={deg}
          cx={r * 0.22}
          cy={0}
          rx={r * 0.5}
          ry={r * 0.42}
          transform={`rotate(${deg})`}
          fill={mid}
          stroke={edge}
          strokeWidth="0.35"
        />
      ))}
      {/* Inner spiral bud */}
      <circle cx={0} cy={0} r={r * 0.38} fill={inner} stroke={edge} strokeWidth="0.4" />
      <path
        d={`M-${r * 0.2} -${r * 0.06} C-${r * 0.08} -${r * 0.24}, ${r * 0.22} -${r * 0.18}, ${r * 0.18} ${r * 0.08} C${r * 0.06} ${r * 0.24}, -${r * 0.16} ${r * 0.14}, -${r * 0.04} -${r * 0.02}`}
        fill="none"
        stroke={core}
        strokeWidth="0.85"
        strokeLinecap="round"
      />
    </g>
  );
};

const RoseBud: React.FC<{ x: number; y: number; angle: number; variant?: 'crimson' | 'blush' }> = ({
  x,
  y,
  angle,
  variant = 'crimson',
}) => (
  <g transform={`translate(${x}, ${y}) rotate(${angle})`}>
    <path d="M-2 3 Q0 7 2 3" stroke="#265C2E" strokeWidth="1.2" fill="none" />
    <path
      d="M0 -8 C5 -4, 5 3, 0 5 C-5 3, -5 -4, 0 -8 Z"
      fill={variant === 'crimson' ? '#B21B2E' : '#EDA0AE'}
      stroke={variant === 'crimson' ? '#540610' : '#B84A5E'}
      strokeWidth="0.6"
    />
  </g>
);

export const FloralCornerGarland: React.FC<{
  flip?: boolean;
  bottom?: boolean;
}> = ({ flip = false, bottom = false }) => {
  const transformClass = `${flip ? 'scale-x-[-1]' : ''} ${bottom ? 'scale-y-[-1]' : ''}`.trim();
  return (
    <svg
      viewBox="0 0 160 160"
      className={`h-24 w-24 sm:h-32 sm:w-32 pointer-events-none drop-shadow-md ${transformClass}`}
      aria-hidden="true"
    >
      {/* Gold filigree vine stems */}
      <path d="M5 7 Q72 18 136 8" stroke="#D6B26C" strokeWidth="1.8" fill="none" />
      <path d="M7 5 Q18 72 8 136" stroke="#D6B26C" strokeWidth="1.8" fill="none" />

      {/* Rose foliage leaves */}
      <RoseLeaf x={24} y={24} angle={-38} scale={0.95} />
      <RoseLeaf x={52} y={18} angle={18} scale={0.9} />
      <RoseLeaf x={18} y={52} angle={72} scale={0.9} />
      <RoseLeaf x={82} y={13} angle={10} scale={0.8} />
      <RoseLeaf x={13} y={82} angle={84} scale={0.8} />

      {/* Hanging antique brass temple bells (only top corners look upright, bottom hides bells cleanly) */}
      {!bottom && (
        <>
          <line x1={104} y1={10} x2={104} y2={42} stroke="#E5C06E" strokeWidth="1.4" />
          <path d="M97 42 Q104 36 111 42 L114 52 H94 Z" fill="#D6A044" stroke="#FBE6B2" strokeWidth="0.7" />
          <circle cx={104} cy={54} r={2.3} fill="#FBE6B2" />

          <line x1={68} y1={14} x2={68} y2={34} stroke="#E5C06E" strokeWidth="1.2" />
          <path d="M63 34 Q68 30 73 34 L75 41 H61 Z" fill="#D6A044" stroke="#FBE6B2" strokeWidth="0.6" />
          <circle cx={68} cy={43} r={1.8} fill="#FBE6B2" />
        </>
      )}

      {/* Rosebuds */}
      <RoseBud x={118} y={13} angle={78} variant="crimson" />
      <RoseBud x={13} y={118} angle={168} variant="blush" />
      <RoseBud x={84} y={16} angle={62} variant="blush" />
      <RoseBud x={16} y={84} angle={150} variant="crimson" />

      {/* Multi-layered Velvet Red & Blush Roses */}
      <VelvetRoseBloom cx={42} cy={18} r={9.5} variant="blush" />
      <VelvetRoseBloom cx={18} cy={42} r={9.5} variant="blush" />
      <VelvetRoseBloom cx={63} cy={13} r={7.5} variant="crimson" />
      <VelvetRoseBloom cx={13} cy={63} r={7.5} variant="crimson" />
      <VelvetRoseBloom cx={21} cy={21} r={13} variant="crimson" />
    </svg>
  );
};

export const ArchFloralWreath: React.FC = () => (
  <svg
    viewBox="0 0 420 260"
    fill="none"
    className="pointer-events-none absolute -top-5 -left-4 -right-4 w-[calc(100%+2rem)] h-auto z-20 drop-shadow-md"
    aria-hidden="true"
  >
    {/* Left & right arched foliage */}
    <RoseLeaf x={48} y={134} angle={-115} scale={0.9} />
    <RoseLeaf x={64} y={96} angle={-130} scale={0.85} />
    <RoseLeaf x={98} y={56} angle={-145} scale={0.9} />
    <RoseLeaf x={144} y={32} angle={-165} scale={0.85} />

    <RoseLeaf x={372} y={134} angle={-65} scale={0.9} />
    <RoseLeaf x={356} y={96} angle={-50} scale={0.85} />
    <RoseLeaf x={322} y={56} angle={-35} scale={0.9} />
    <RoseLeaf x={276} y={32} angle={-15} scale={0.85} />

    {/* Rosebuds along sides */}
    <RoseBud x={58} y={114} angle={-28} variant="crimson" />
    <RoseBud x={362} y={114} angle={28} variant="crimson" />

    {/* Crown Red & Blush Velvet Roses along upper arch dome */}
    <VelvetRoseBloom cx={76} cy={88} r={10} variant="crimson" />
    <VelvetRoseBloom cx={102} cy={61} r={9} variant="blush" />
    <VelvetRoseBloom cx={136} cy={38} r={11} variant="crimson" />
    <VelvetRoseBloom cx={173} cy={24} r={8.5} variant="blush" />
    <VelvetRoseBloom cx={210} cy={18} r={12.5} variant="crimson" />
    <VelvetRoseBloom cx={247} cy={24} r={8.5} variant="blush" />
    <VelvetRoseBloom cx={284} cy={38} r={11} variant="crimson" />
    <VelvetRoseBloom cx={318} cy={61} r={9} variant="blush" />
    <VelvetRoseBloom cx={344} cy={88} r={10} variant="crimson" />
  </svg>
);

export const FloralDivider: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`flex items-center justify-center gap-3 ${className}`} aria-hidden="true">
    <div className="h-px flex-1 max-w-[140px] bg-gradient-to-r from-transparent to-[#C89232]/75" />
    <svg viewBox="0 0 120 36" className="h-7 w-24 shrink-0">
      <RoseLeaf x={36} y={18} angle={165} scale={0.85} />
      <RoseLeaf x={84} y={18} angle={15} scale={0.85} />
      <RoseBud x={22} y={18} angle={-90} variant="blush" />
      <RoseBud x={98} y={18} angle={90} variant="blush" />
      <VelvetRoseBloom cx={44} cy={18} r={7.5} variant="blush" />
      <VelvetRoseBloom cx={76} cy={18} r={7.5} variant="blush" />
      <VelvetRoseBloom cx={60} cy={18} r={10.5} variant="crimson" />
    </svg>
    <div className="h-px flex-1 max-w-[140px] bg-gradient-to-l from-transparent to-[#C89232]/75" />
  </div>
);

export const CoupleRoseCluster: React.FC<{ flip?: boolean; className?: string }> = ({
  flip = false,
  className = '',
}) => (
  <svg
    viewBox="0 0 80 80"
    className={`h-14 w-14 sm:h-16 sm:w-16 pointer-events-none shrink-0 ${flip ? 'scale-x-[-1]' : ''} ${className}`}
    aria-hidden="true"
  >
    <RoseLeaf x={38} y={40} angle={-135} scale={0.95} />
    <RoseLeaf x={40} y={42} angle={135} scale={0.9} />
    <RoseLeaf x={42} y={40} angle={-35} scale={0.85} />
    <RoseBud x={18} y={24} angle={-40} variant="crimson" />
    <RoseBud x={22} y={58} angle={-130} variant="blush" />
    <VelvetRoseBloom cx={48} cy={28} r={9.5} variant="blush" />
    <VelvetRoseBloom cx={46} cy={52} r={9} variant="crimson" />
    <VelvetRoseBloom cx={34} cy={40} r={11.5} variant="crimson" />
  </svg>
);
