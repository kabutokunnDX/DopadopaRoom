import React from 'react';

interface IconProps {
  className?: string;
  style?: React.CSSProperties;
  active?: boolean;
}

/**
 * Bespoke desolate-industrial Jump icon:
 * Ascending parkour arc + sharp vault chevron lifting off a weathered concrete ledge.
 */
export const JumpActionIcon: React.FC<IconProps> = ({ className = 'w-9 h-9', style, active = false }) => {
  const accent = active ? '#ffb088' : '#e8541e';
  const stroke = active ? '#ffffff' : '#dce8e6';

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {/* Concrete launch slab */}
      <path
        d="M8 38H28L31 41H8V38Z"
        fill={stroke}
        fillOpacity="0.28"
      />
      <path
        d="M7 38H29"
        stroke={stroke}
        strokeWidth="2.2"
        strokeLinecap="square"
      />

      {/* Kinetic ascent trail */}
      <path
        d="M15 34C17 25 21 19 28 13"
        stroke={accent}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray="3 3"
      />

      {/* Primary upward vault chevron */}
      <path
        d="M19 18.5L29 9.5L38 19.5"
        stroke={stroke}
        strokeWidth="3"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />

      {/* Secondary high-impulse accent chevron */}
      <path
        d="M23.5 23.5L29 18.2L34.5 24"
        stroke={accent}
        strokeWidth="2.2"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />

      {/* Airborne vector core */}
      <polygon
        points="29,12.5 31.5,15 29,17.5 26.5,15"
        fill={accent}
      />
    </svg>
  );
};

/**
 * Bespoke desolate-industrial Slide / Crouch icon:
 * Low-clearance kinetic sweep passing beneath a brutalist concrete overhang beam.
 */
export const SlideActionIcon: React.FC<IconProps> = ({ className = 'w-9 h-9', style, active = false }) => {
  const accent = active ? '#ffb088' : '#e8541e';
  const stroke = active ? '#ffffff' : '#dce8e6';

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
      aria-hidden="true"
    >
      {/* Low tunnel concrete lintel / hazard overhang */}
      <path
        d="M9 12H39V18H13L9 12Z"
        fill={stroke}
        fillOpacity="0.18"
        stroke={stroke}
        strokeWidth="2"
        strokeLinejoin="miter"
      />
      {/* Diagonal clearance stripes on lintel */}
      <path
        d="M16 12L19 18M24 12L27 18M32 12L35 18"
        stroke={accent}
        strokeWidth="1.6"
        strokeOpacity="0.85"
      />

      {/* Low-profile kinetic slide vector */}
      <path
        d="M9 26L20 35H38"
        stroke={stroke}
        strokeWidth="2.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />

      {/* Forward slide arrow head */}
      <path
        d="M32 29.5L39.5 35L32 40.5"
        stroke={accent}
        strokeWidth="2.8"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />

      {/* Speed ground-skim streak */}
      <path
        d="M8 39.5H26"
        stroke={stroke}
        strokeOpacity="0.45"
        strokeWidth="1.8"
        strokeLinecap="square"
      />
    </svg>
  );
};
