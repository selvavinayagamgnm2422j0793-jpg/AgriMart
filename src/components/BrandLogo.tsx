interface BrandLogoProps {
  light?: boolean;
  onClick?: () => void;
}

export function BrandLogo({ light = false, onClick }: BrandLogoProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 rounded transition-transform duration-150 active:scale-[0.98]"
      aria-label="AgriMart Home"
    >
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 transition-transform duration-300 group-hover:scale-105"
        aria-hidden="true"
      >
        <rect
          width="32"
          height="32"
          rx="9"
          fill={light ? '#DCEED8' : '#174D32'}
        />
        <path
          d="M16 24V12M16 14C16 10.6 19 8 23 8C23 12 20.4 15 16 15M16 17.5C16 14.3 13 11.8 9 11.8C9 15.6 11.6 18.5 16 18.5"
          stroke={light ? '#174D32' : '#DCEED8'}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="22.5" cy="22.5" r="3" fill="#D99A35" />
      </svg>
      <span
        className={`font-display text-xl font-bold tracking-tight ${
          light ? 'text-white' : 'text-forest-900'
        }`}
      >
        Agri<span className={light ? 'text-harvest-400' : 'text-harvest-500'}>Mart</span>
      </span>
    </button>
  );
}
