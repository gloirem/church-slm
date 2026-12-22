/**
 * Flowing lines behind the sign-in card: two ribbons of thin curves in the
 * church's colours (Apparence), drifting slowly. Plain SVG drawn on the server; the motion is CSS
 * and stops for people who ask their device for less motion.
 */
function ribbon(count: number, base: number, amp: number, phase: number, tilt: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const a = amp * (0.55 + 0.45 * Math.sin(t * Math.PI));
    const y0 = base + (t - 0.5) * 120 + tilt;
    const y = (x: number) => y0 + a * Math.sin((x / 1600) * Math.PI * 2 + phase + t * 1.1) - tilt * (x / 1600) * 2;
    // Catmull-Rom through evenly spaced points, written as cubic curves: smooth, no steps.
    const points = Array.from({ length: 25 }, (_, k) => [(k * 1700) / 24 - 50, y((k * 1700) / 24 - 50)] as const);
    let d = `M${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
    for (let k = 0; k < points.length - 1; k++) {
      const p0 = points[Math.max(0, k - 1)];
      const p1 = points[k];
      const p2 = points[k + 1];
      const p3 = points[Math.min(points.length - 1, k + 2)];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  });
}

type Stops = readonly [string, string, string];

export function Waves({ upper: upperColors, lower: lowerColors, glow }: { upper: Stops; lower: Stops; glow: string }) {
  const upper = ribbon(46, 330, 150, 0.4, 120);
  const lower = ribbon(46, 560, 120, 2.6, -90);
  return (
    <svg aria-hidden="true" className="auth-waves pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="wave-a" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={upperColors[0]} />
          <stop offset="45%" stopColor={upperColors[1]} />
          <stop offset="100%" stopColor={upperColors[2]} />
        </linearGradient>
        <linearGradient id="wave-b" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={lowerColors[0]} />
          <stop offset="55%" stopColor={lowerColors[1]} />
          <stop offset="100%" stopColor={lowerColors[2]} />
        </linearGradient>
        <radialGradient id="wave-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={glow} stopOpacity="0.45" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#wave-glow)" />
      <g className="auth-wave-a" fill="none" stroke="url(#wave-a)" strokeWidth="1.1" opacity="0.85">
        {upper.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      <g className="auth-wave-b" fill="none" stroke="url(#wave-b)" strokeWidth="1" opacity="0.7">
        {lower.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}
