export function TitleEmblem() {
  return (
    <div className="select-none">
      <div className="flex items-center gap-3 mb-2">
        <svg
          width="44"
          height="44"
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            d="M24 3L41 11V24C41 34.5 33.4 42.2 24 45C14.6 42.2 7 34.5 7 24V11L24 3Z"
            fill="rgba(10, 22, 38, 0.85)"
            stroke="#84d2ff"
            strokeWidth="1.6"
          />
          <path
            d="M24 10L33 27L24 23L15 27L24 10Z"
            fill="#f5a53a"
            stroke="#ffe4b5"
            strokeWidth="1"
          />
          <path
            d="M11 31L24 36L37 31"
            stroke="#84d2ff"
            strokeWidth="1.5"
            strokeOpacity="0.85"
          />
          <circle cx="24" cy="23" r="16" stroke="#84d2ff" strokeOpacity="0.25" strokeDasharray="3 4" />
        </svg>
        <div className="text-xs tracking-[0.28em] text-sky-200/85 font-tactical uppercase hud-text-shadow">
          軌道防衛戦 · Orbital Command
        </div>
      </div>

      <h1 className="font-tactical font-bold tracking-[0.06em] text-slate-50 hud-text-shadow leading-[0.94] text-[clamp(2.5rem,6vw,4.5rem)]">
        ORBITAL
        <span className="block text-[#f6ab48]">AEGIS</span>
      </h1>
      <div className="mt-2 h-[2px] w-48 bg-gradient-to-r from-[#f6ab48] via-sky-300/70 to-transparent" />
    </div>
  );
}
