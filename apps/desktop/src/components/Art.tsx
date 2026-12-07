/**
 * The app's own decorative drawings, in a soft sandstone-and-leaf style.
 * All are aria-hidden; the decoration level (Settings → Appearance) hides them with CSS.
 */
const STONE = '#e3bd94';
const STONE_2 = '#cf9a70';
const BRICK = '#b8674a';
const LINE = '#9a6a4b';
const LEAF = ['#5f7d4e', '#7d9763', '#9db07d'];

type Props = { className?: string };

const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

/** A round-crowned tree: a few overlapping washes of green. */
function Tree({ x, y, r }: { x: number; y: number; r: number }) {
  const puffs = [[0, 0, 1, 1], [-0.75, 0.35, 0.7, 2], [0.8, 0.3, 0.72, 0], [-0.3, -0.55, 0.65, 2], [0.4, -0.45, 0.6, 1], [0.05, 0.45, 0.75, 0]] as const;
  return (
    <g>
      <path d={`M${x} ${y + r * 1.7}V${y}`} stroke={LINE} strokeWidth={r / 8} />
      {puffs.map(([dx, dy, s, c], i) => <circle key={i} cx={x + dx * r} cy={y + dy * r} r={s * r} fill={LEAF[c]} opacity=".82" />)}
      {times(14, (i) => <circle key={i} cx={x + Math.cos(i * 2.4) * r * (0.3 + (i % 4) * 0.22)} cy={y + Math.sin(i * 2.4) * r * (0.25 + (i % 3) * 0.24)} r={r * 0.09} fill="#c3cf9f" opacity=".7" />)}
    </g>
  );
}

const Sun = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <>
    <defs>
      <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ff856a" stopOpacity=".55" />
        <stop offset="1" stopColor="#ff856a" stopOpacity=".12" />
      </linearGradient>
    </defs>
    <circle cx={x} cy={y} r={r} fill="url(#sun)" />
  </>
);

const Chhatri = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} stroke={LINE} strokeWidth="1.2">
    <path d="M-12 0v-14M-4 0v-14M4 0v-14M12 0v-14" />
    <path d="M-16-14h32v-3h-32z" fill={STONE} />
    <path d="M-12-17q1-14 12-17 11 3 12 17z" fill={STONE_2} />
    <path d="M0-34v-8" />
  </g>
);

const Flag = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0 0v-34" stroke={LINE} strokeWidth="1.5" />
    <path d="M0-34h24v5H0z" fill="#ee8a3c" />
    <path d="M0-29h24v5H0z" fill="#fbf8f1" />
    <path d="M0-24h24v5H0z" fill="#4f8a4c" />
    <circle cx="12" cy="-26.5" r="2" fill="none" stroke="#2c4a8c" />
  </g>
);

/** Rashtrapati Bhavan: long colonnade under the great dome. */
export function Bhavan({ className }: Props) {
  return (
    <svg viewBox="0 0 640 220" preserveAspectRatio="xMaxYMax meet" className={className} aria-hidden="true" fill="none">
      <Sun x={300} y={112} r={104} />
      <g stroke={LINE} strokeWidth="1.2">
        <path d="M120 200v-62h130v-14h200v14h130v62z" fill={STONE} />
        <path d="M116 138h138M446 138h138M246 124h208M120 192h460" />
        {times(11, (i) => <path key={i} d={`M${132 + i * 10.5} 188v-36M${462 + i * 10.5} 188v-36`} />)}
        {times(14, (i) => <path key={`c${i}`} d={`M${262 + i * 13.4} 188v-52`} strokeWidth="3" stroke={STONE_2} />)}
        <path d="M322 124V96h56v28" fill={STONE} />
        {times(6, (i) => <path key={`w${i}`} d={`M${329 + i * 8.5} 118v-14`} />)}
        <path d="M312 96h76v-6h-76z" fill={STONE_2} />
        <path d="M318 90q0-38 32-50 32 12 32 50z" fill={BRICK} opacity=".75" />
        <path d="M334 88q0-30 16-46 16 16 16 46M350 40v-8" />
      </g>
      <Flag x={350} y={34} />
      <Chhatri x={272} y={124} />
      <Chhatri x={428} y={124} />
      <Chhatri x={140} y={138} s={0.85} />
      <Chhatri x={560} y={138} s={0.85} />
      {[[40, 188, 20], [84, 196, 16], [118, 204, 13], [168, 207, 11], [224, 210, 12], [486, 210, 12], [540, 206, 14], [592, 190, 24], [632, 176, 28]].map(([x, y, r]) => <Tree key={x} x={x!} y={y!} r={r!} />)}
    </svg>
  );
}

/** India Gate among neem trees. */
export function Gate({ className }: Props) {
  return (
    <svg viewBox="0 0 640 220" preserveAspectRatio="xMaxYMax meet" className={className} aria-hidden="true" fill="none">
      <Sun x={420} y={96} r={76} />
      <g stroke={LINE} strokeWidth="1.3">
        <path d="M418 214V76h104v138h-30v-62q0-24-22-32-22 8-22 32v62z" fill={STONE} />
        <path d="M410 76h120v-10H410zM422 66V50h96v16M434 50v-10h72v10M452 40q18-14 36 0" fill={STONE_2} />
        <path d="M418 92h104M418 104h104M448 214v-62q0-24 22-32 22 8 22 32v62M406 214h128" />
      </g>
      <text x="470" y="62" textAnchor="middle" fontSize="10" letterSpacing="3" fill={LINE}>INDIA</text>
      {[[150, 196, 16], [196, 188, 22], [250, 170, 34], [318, 196, 20], [370, 200, 18], [566, 180, 30], [622, 192, 24]].map(([x, y, r]) => <Tree key={x} x={x!} y={y!} r={r!} />)}
    </svg>
  );
}

/** The circular Parliament House. */
export function Parliament({ className }: Props) {
  return (
    <svg viewBox="0 0 640 220" preserveAspectRatio="xMaxYMax meet" className={className} aria-hidden="true" fill="none">
      <Sun x={500} y={100} r={72} />
      <g stroke={LINE} strokeWidth="1.2">
        <path d="M250 206v-70q150-34 300 0v70z" fill={STONE} />
        <path d="M244 136q156-36 312 0M250 150q150-30 300 0M250 196q150 14 300 0" />
        {times(24, (i) => {
          const x = 260 + i * 12.2;
          const lift = Math.sin((i / 23) * Math.PI) * 13;
          return <path key={i} d={`M${x} ${194 + lift * 0.4}V${150 - lift}`} strokeWidth="3.4" stroke={STONE_2} />;
        })}
        <path d="M356 116q44-26 88 0z" fill={BRICK} opacity=".7" />
      </g>
      <Flag x={400} y={103} />
      {[[190, 190, 24], [232, 204, 16], [572, 196, 22], [622, 180, 30]].map(([x, y, r]) => <Tree key={x} x={x!} y={y!} r={r!} />)}
    </svg>
  );
}

/** A leafy branch hanging in from the top-right corner. */
export function Branch({ className }: Props) {
  const leaf = (x: number, y: number, a: number, i: number) => (
    <path key={`${x}-${i}`} transform={`translate(${x} ${y}) rotate(${a})`} d="M0 0q12-9 28 0-16 9-28 0z" fill={LEAF[i % 3]} />
  );
  const twig = [[196, 18], [172, 26], [148, 38], [128, 54], [112, 74], [102, 96]];
  const twig2 = [[198, 14], [170, 8], [142, 6], [114, 10], [90, 20]];
  return (
    <svg viewBox="0 0 220 150" className={className} aria-hidden="true" fill="none">
      <path d="M220 8Q160 20 128 54T100 100M214 12Q150-2 86 22" stroke={LINE} strokeWidth="1.6" />
      {twig.map(([x, y], i) => [leaf(x!, y!, 95, i), leaf(x!, y!, 190 - i * 4, i + 1)])}
      {twig2.map(([x, y], i) => [leaf(x!, y!, 125, i + 2), leaf(x!, y!, 215, i)])}
    </svg>
  );
}

/** Lotus: the app's mark and divider ornament. */
export function Lotus({ className }: Props) {
  return (
    <svg viewBox="0 0 48 32" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M24 3q9 10 0 24-9-14 0-24zM24 27Q9 25 8 9q13 3 16 18zM24 27q15-2 16-18-13 3-16 18zM24 27q-14 5-22-8 13-2 22 8zM24 27q14 5 22-8-13-2-22 8z" />
    </svg>
  );
}

export function Divider() {
  return (
    <div className="deco-rich my-5 flex items-center gap-4 text-accent-ink" aria-hidden="true">
      <span className="h-px flex-1 bg-accent-ink/40" />
      <Lotus className="h-6 w-9" />
      <span className="h-px flex-1 bg-accent-ink/40" />
    </div>
  );
}

/** Bottom of every page: Red Fort wall, trees, and a lotus border. */
export function FooterBand({ className }: Props) {
  const wall = (from: number, to: number) => (
    <g stroke={LINE} strokeWidth="1">
      <path d={`M${from} 100V72h${to - from}v28z`} fill={BRICK} opacity=".8" />
      {times(Math.floor((to - from) / 14), (i) => <path key={i} d={`M${from + i * 14 + 2} 72v-5q5-7 10 0v5`} fill={STONE_2} />)}
    </g>
  );
  return (
    <svg viewBox="0 0 1600 100" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true" fill="none">
      {wall(0, 150)}
      {wall(210, 380)}
      <path d="M150 100V50h60v50h-18V80q0-14-12-18-12 4-12 18v20z" fill={STONE_2} stroke={LINE} />
      <Chhatri x={160} y={50} s={0.8} />
      <Chhatri x={200} y={50} s={0.8} />
      {wall(1220, 1450)}
      <Chhatri x={1240} y={66} />
      <Chhatri x={1430} y={66} />
      {[[40, 66, 18], [96, 78, 13], [262, 70, 17], [330, 80, 12], [410, 84, 13], [1190, 82, 14], [1480, 70, 20], [1550, 62, 24]].map(([x, y, r]) => <Tree key={x} x={x!} y={y!} r={r!} />)}
      <g stroke={STONE_2} strokeWidth="1.2">
        <path d="M450 80h310M840 80h310M450 96h310M840 96h310" />
        {times(24, (i) => <path key={i} d={`M${460 + i * 12.5} 88l6-5 6 5-6 5zM${844 + i * 12.5} 88l6-5 6 5-6 5z`} />)}
        <path d="M800 62q15 16 0 34-15-18 0-34zM800 96q-24-2-28-26 22 4 28 26zM800 96q24-2 28-26-22 4-28 26zM800 96q-24 8-40-12 24-4 40 12zM800 96q24 8 40-12-24-4-40 12z" fill="#fbe3cf" />
      </g>
      <path d="M0 99h1600" stroke={LINE} />
    </svg>
  );
}
