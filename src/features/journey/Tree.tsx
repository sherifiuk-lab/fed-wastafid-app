/** Where each fruit hangs, from the lowest to the gift at the top, and its branch. */
const FRUITS = [
  { x: 150, y: 212, branch: 'M150 292Q150 235 150 212' },
  { x: 222, y: 186, branch: 'M151 250Q175 205 222 186' },
  { x: 92, y: 166, branch: 'M150 240Q120 200 92 166' },
  { x: 240, y: 122, branch: 'M155 200Q190 150 240 122' },
  { x: 70, y: 104, branch: 'M150 190Q110 140 70 104' },
  { x: 196, y: 66, branch: 'M154 150Q170 100 196 66' },
  { x: 136, y: 34, branch: 'M151 140Q146 90 136 34' },
];
const LEAVES = [
  { x: -20, y: 6, r: -30 },
  { x: 20, y: 2, r: 35 },
  { x: -6, y: -22, r: -5 },
  { x: 12, y: 20, r: 60 },
];

/** The member's own tree: a fruit for every day done, the gift at the top. */
export function Tree({
  fruits,
  total,
  size,
  numbers = false,
}: {
  fruits: number;
  total: number;
  /** Its height. */
  size: number;
  numbers?: boolean;
}) {
  // Fewer tasks (set by the admin): fewer branches, and still the gift at the top.
  const places = [...FRUITS.slice(0, total - 1), ...FRUITS.slice(-1)];
  return (
    <svg
      viewBox="30 0 250 306"
      width={(size * 250) / 306}
      height={size}
      aria-hidden
      className="shrink-0"
    >
      <ellipse cx="151" cy="297" rx="70" ry="7" className="fill-line" />
      <path d="M140 296Q150 220 151 130Q153 220 162 296Z" fill="#8a6a35" />
      {places.map((p, i) => (
        <path
          key={p.branch}
          d={p.branch}
          fill="none"
          strokeLinecap="round"
          strokeWidth={i <= fruits ? 6 : 3}
          strokeDasharray={i <= fruits ? undefined : '2 8'}
          stroke={i <= fruits ? '#8a6a35' : 'var(--fw-line)'}
        />
      ))}
      {places.map((p, i) =>
        i < fruits ? (
          <g key={p.branch} className={numbers ? 'fw-pop' : undefined}>
            {LEAVES.map((l) => (
              <ellipse
                key={l.r}
                cx={p.x + l.x}
                cy={p.y + l.y}
                rx="15"
                ry="9"
                transform={`rotate(${String(l.r)} ${String(p.x + l.x)} ${String(p.y + l.y)})`}
                fill={l.x > 0 ? '#00a884' : '#1fc79b'}
              />
            ))}
            <circle cx={p.x} cy={p.y} r="17" fill="#f2b100" />
            <path
              d={`M${String(p.x - 7)} ${String(p.y)}l5 6l9 -11`}
              fill="none"
              stroke="#0f0f0f"
              strokeWidth="3.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ) : (
          <g key={p.branch}>
            <circle
              cx={p.x}
              cy={p.y}
              r={i === fruits ? 19 : 16}
              className={i === fruits ? 'fill-primary' : 'fill-chip stroke-line'}
              strokeWidth="2"
            />
            {numbers ? (
              <text
                x={p.x}
                y={p.y + 5.5}
                textAnchor="middle"
                fontSize="15"
                fontWeight="700"
                className={i === fruits ? 'fill-on-primary' : 'fill-sub'}
              >
                {i === places.length - 1 ? '🎁' : i + 1}
              </text>
            ) : null}
          </g>
        ),
      )}
    </svg>
  );
}
