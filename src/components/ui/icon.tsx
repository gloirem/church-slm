const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  clock: "M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  alert: "M12 8v5m0 3.5v.01M10.3 3.9L2.6 17.5A2 2 0 004.3 20.5h15.4a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
  info: "M12 11v6m0-9.5v.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  offline: "M3 3l18 18M8.5 16.5a5 5 0 017 0M5 13a10 10 0 014-2.4m6 0A10 10 0 0119 13M2 9.5A15 15 0 017 6.6m5-1.1c3.7 0 7.2 1.4 10 4M12 20v.01",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  chevron: "M9 6l6 6-6 6",
  home: "M4 11l8-7 8 7v8a1 1 0 01-1 1h-4v-6h-6v6H5a1 1 0 01-1-1v-8z",
  users: "M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 19v-1a4 4 0 00-3-3.900M15.5 3.200a3.5 3.5 0 010 6.6",
  book: "M4 5.500A2.5 2.5 0 016.5 3H20v15H6.500A2.5 2.5 0 004 20.500v-15zM4 20.500A2.5 2.5 0 006.5 23H20v-5",
  heart: "M12 20s-7-4.4-7-10a4 4 0 017-2.600A4 4 0 0119 10c0 5.6-7 10-7 10z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  plus: "M12 5v14M5 12h14",
  calendar: "M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z",
  chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  wallet: "M3 7a2 2 0 012-2h13v4M3 7v10a2 2 0 002 2h15V9H5a2 2 0 01-2-2zm13 7h.01",
  cap: "M2 9l10-5 10 5-10 5L2 9zm4 2.500V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5",
  pin: "M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 1113 0c0 5.2-6.5 11-6.5 11zm0-8.500a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
} as const;

export type IconName = keyof typeof PATHS;

/** Decorative line icon. Always pair it with visible text. */
export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
