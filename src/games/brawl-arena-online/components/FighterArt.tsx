import React from 'react';

interface FighterArtProps {
  packId: number;
  size?: number;
}

export const FighterArt: React.FC<FighterArtProps> = ({ packId, size = 64 }) => {
  if (packId === 0) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="36" fill="#2A1219" stroke="#E11D48" strokeWidth="2" />
        <path d="M22 30 L8 22 M22 44 L9 54" stroke="#FB7185" strokeWidth="5" strokeLinecap="round" />
        <circle cx="40" cy="40" r="20" fill="#E11D48" stroke="#FFFFFF" strokeWidth="2.5" />
        <circle cx="45" cy="40" r="6" fill="#FEF08A" />
        <circle cx="56" cy="22" r="9.5" fill="#FFE4C4" stroke="#FB7185" strokeWidth="3" />
        <circle cx="56" cy="58" r="9.5" fill="#FFE4C4" stroke="#FB7185" strokeWidth="3" />
      </svg>
    );
  }

  if (packId === 1) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="36" fill="#101D36" stroke="#2563EB" strokeWidth="2" />
        <path d="M26 16 L46 25 L46 55 L26 64 Z" fill="#1E3A8A" />
        <circle cx="40" cy="40" r="20" fill="#2563EB" stroke="#E0F2FE" strokeWidth="2.5" />
        <rect x="44" y="29" width="10" height="22" rx="3" fill="#38BDF8" />
        <circle cx="56" cy="23" r="7.5" fill="#BAE6FD" />
        <circle cx="58" cy="56" r="9" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2.5" />
      </svg>
    );
  }

  if (packId === 2) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="36" fill="#1F1233" stroke="#9333EA" strokeWidth="2" />
        <circle cx="40" cy="40" r="29" stroke="#C084FC" strokeWidth="1.5" strokeDasharray="5 5" />
        <circle cx="40" cy="40" r="20" fill="#9333EA" stroke="#F3E8FF" strokeWidth="2.5" />
        <path d="M20 29 L48 40 L20 51 Z" fill="#581C87" />
        <circle cx="57" cy="22" r="8" fill="#D8B4FE" />
        <circle cx="57" cy="58" r="8" fill="#D8B4FE" />
      </svg>
    );
  }

  if (packId === 3) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="36" fill="#271409" stroke="#92400E" strokeWidth="2" />
        <circle cx="40" cy="40" r="29" stroke="#D97706" strokeWidth="1.5" strokeDasharray="6 4" />
        <circle cx="40" cy="40" r="20" fill="#92400E" stroke="#FDE68A" strokeWidth="2.5" />
        <rect x="44" y="31" width="9" height="18" rx="2" fill="#FEF3C7" />
        <path d="M49 16 L67 24 L49 32 Z" fill="#D97706" stroke="#FEF3C7" strokeWidth="1.8" />
        <path d="M49 48 L67 56 L49 64 Z" fill="#D97706" stroke="#FEF3C7" strokeWidth="1.8" />
      </svg>
    );
  }

  if (packId === 4) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="36" fill="#05070B" stroke="#475569" strokeWidth="2" />
        <ellipse
          cx="40"
          cy="40"
          rx="32"
          ry="11"
          transform="rotate(-24 40 40)"
          stroke="#A78BFA"
          strokeWidth="2.4"
        />
        <circle cx="40" cy="40" r="19" fill="#090D14" stroke="#E2E8F0" strokeWidth="2.4" />
        <circle cx="40" cy="40" r="12" fill="#020408" stroke="#FBBF24" strokeWidth="1.5" />
        <circle cx="44" cy="39" r="4" fill="#C4B5FD" />
        <circle cx="17" cy="24" r="5" fill="#1E1B4B" stroke="#38BDF8" strokeWidth="1.8" />
        <circle cx="64" cy="54" r="5" fill="#1E1B4B" stroke="#FBBF24" strokeWidth="1.8" />
        <circle cx="58" cy="19" r="4.5" fill="#1E1B4B" stroke="#A78BFA" strokeWidth="1.8" />
      </svg>
    );
  }

  if (packId === 5) {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="36" fill="#231D04" stroke="#EAB308" strokeWidth="2" />
        <path
          d="M15 24 L25 32 L18 39 M65 56 L55 48 L62 41"
          stroke="#FDE047"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="40" cy="40" r="20" fill="#EAB308" stroke="#FEF9C3" strokeWidth="2.5" />
        <path
          d="M44 23 L31 42 H41 L35 57 L50 37 H40 Z"
          fill="#FEF9C3"
          stroke="#854D0E"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <circle cx="56" cy="22" r="7.5" fill="#FACC15" stroke="#FEFCE8" strokeWidth="2.2" />
        <circle cx="56" cy="58" r="7.5" fill="#FACC15" stroke="#FEFCE8" strokeWidth="2.2" />
      </svg>
    );
  }

  if (packId === 6) {
    // グラシア（氷晶騎士）
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="36" fill="#08242C" stroke="#0891B2" strokeWidth="2" />
        <polygon
          points="40,8 68,24 68,56 40,72 12,56 12,24"
          stroke="#67E8F9"
          strokeWidth="1.5"
          strokeOpacity="0.65"
          strokeDasharray="6 4"
        />
        <circle cx="40" cy="40" r="20" fill="#0891B2" stroke="#CFFAFE" strokeWidth="2.5" />
        <path d="M40 22 L52 40 L40 58 L28 40 Z" fill="#164E63" stroke="#67E8F9" strokeWidth="1.5" />
        <path d="M42 32 L50 40 L42 48 L36 40 Z" fill="#ECFEFF" />
        <path d="M51 14 L69 22 L51 30 Z" fill="#67E8F9" stroke="#ECFEFF" strokeWidth="1.5" />
        <path
          d="M50 50 L62 47 L66 56 L62 65 L50 62 Z"
          fill="#A5F3FC"
          stroke="#ECFEFF"
          strokeWidth="1.6"
        />
      </svg>
    );
  }

  // packId === 7: クロック（翠械工匠）
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <circle cx="40" cy="40" r="36" fill="#062219" stroke="#059669" strokeWidth="2" />
      <circle
        cx="40"
        cy="40"
        r="29"
        stroke="#FCD34D"
        strokeWidth="4"
        strokeDasharray="7 5"
        strokeOpacity="0.82"
      />
      <circle cx="40" cy="40" r="20" fill="#059669" stroke="#D1FAE5" strokeWidth="2.5" />
      <rect x="33" y="29" width="20" height="22" rx="4" fill="#064E3B" stroke="#FCD34D" strokeWidth="1.6" />
      <circle cx="46" cy="40" r="5" fill="#FCD34D" />
      <circle cx="47.5" cy="40" r="2" fill="#ECFDF5" />
      <rect x="49" y="16" width="16" height="9" rx="2.5" fill="#34D399" stroke="#FCD34D" strokeWidth="1.6" />
      <circle cx="57" cy="59" r="8" fill="#FCD34D" stroke="#ECFDF5" strokeWidth="2" />
    </svg>
  );
};
