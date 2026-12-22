import { useId } from "react";

/** EYANO TECH artwork, taken as is from the company's brand kit (mark, lettering and colours). */
const MARK =
  "M119.2 50 A60 60 0 0 0 60 0 A60 60 0 0 0 0 60 A60 60 0 0 0 60 120 A60 60 0 0 0 106 98.6 L83.8 81 A31 31 0 0 1 30 69 L114 69 L137 59.5 L119.2 50 Z M31.6 50 A31 31 0 0 1 88.4 50 Z";
const E = "M44 0 H7 Q0 0 0 7 V19 Q0 26 7 26 H44 M0 13 H35.2";
const EYANO: [number, string][] = [
  [0, E],
  [58, "M0 0 L22 13 L44 0 M22 13 V26"],
  [116, "M0 26 L22 0 L44 26"],
  [174, "M0 26 V0 L44 26 V0"],
  [232, "M7 0 H37 Q44 0 44 7 V19 Q44 26 37 26 H7 Q0 26 0 19 V7 Q0 0 7 0 Z"],
];
const TECH: [number, string][] = [
  [316, "M0 0 H44 M22 0 V26"],
  [374, E],
  [432, "M44 0 H7 Q0 0 0 7 V19 Q0 26 7 26 H44"],
  [490, "M0 0 V26 M44 0 V26 M0 13 H44"],
];

/** The white "e" on its teal square. */
export function EyanoTechIcon({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 160 160" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#087A80" />
          <stop offset="1" stopColor="#1FB8BC" />
        </linearGradient>
      </defs>
      <rect width="160" height="160" rx="36" fill={`url(#${id})`} />
      <g transform="translate(32.4,38) scale(0.7) translate(10,0) skewX(-10)">
        <path d={MARK} fill="#fff" fillRule="evenodd" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** The mark with "EYANO TECH" beside it. "EYANO" takes the text colour, so it reads on light and dark. */
export function EyanoTechLogo({ className }: { className?: string }) {
  const id = useId();
  const letters = (list: [number, string][]) => list.map(([x, d]) => <path key={x} transform={`translate(${x},0)`} d={d} />);
  return (
    <svg viewBox="14 20 1010 102" className={className} role="img" aria-label="Eyano Tech">
      <defs>
        <linearGradient id={id} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#087A80" />
          <stop offset="0.55" stopColor="#0E9AA0" />
          <stop offset="1" stopColor="#1FB8BC" />
        </linearGradient>
      </defs>
      <g transform="translate(20,26) scale(0.75) translate(10,0) skewX(-10)">
        <path d={MARK} fill={`url(#${id})`} fillRule="evenodd" stroke={`url(#${id})`} strokeWidth="2.4" strokeLinejoin="round" />
      </g>
      <g transform="translate(162,50.2) scale(1.6)" fill="none" strokeWidth="3.4" strokeLinejoin="round" strokeLinecap="round">
        <g stroke="currentColor">{letters(EYANO)}</g>
        <g stroke="#0E9AA0">{letters(TECH)}</g>
      </g>
    </svg>
  );
}

/** "EYANO Church OS · Powered by" and the logo, for the foot of a page. */
export function PoweredBy({ className = "" }: { className?: string }) {
  return (
    <p className={`flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 text-caption ${className}`}>
      <span>EYANO Church OS · Powered by</span>
      <EyanoTechLogo className="h-[1.4rem] w-auto" />
    </p>
  );
}
