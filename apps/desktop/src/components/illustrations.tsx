/**
 * Small hand-drawn-style illustrations. Colours come from --c-illus-* tokens,
 * so each theme recolours them automatically.
 */
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size: number, rest: SVGProps<SVGSVGElement>) => ({
  width: size,
  height: size,
  'aria-hidden': true as const,
  fill: 'none',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  ...rest,
});
const LINE = 'var(--c-illus-line)';

/** A little smiling diya — the app's mascot. */
export function Diya({ size = 96, ...rest }: P) {
  return (
    <svg viewBox="0 0 100 100" {...base(size, rest)}>
      <path d="M50 14c7 10 9 18 0 27-9-9-7-17 0-27z" fill="var(--c-illus-1)" stroke={LINE} strokeWidth="2.5" />
      <path d="M50 24c3 5 3 9 0 13-3-4-3-8 0-13z" fill="var(--c-illus-2)" />
      <path d="M14 52h72c-3 20-18 30-36 30S17 72 14 52z" fill="var(--c-illus-2)" stroke={LINE} strokeWidth="2.5" />
      <path d="M22 60c8 4 18 6 28 6s20-2 28-6" stroke={LINE} strokeWidth="2" opacity=".35" />
      <circle cx="40" cy="66" r="2.6" fill={LINE} />
      <circle cx="60" cy="66" r="2.6" fill={LINE} />
      <path d="M45 72c3 3 7 3 10 0" stroke={LINE} strokeWidth="2.2" />
      <circle cx="33" cy="71" r="3" fill="var(--c-illus-1)" opacity=".7" />
      <circle cx="67" cy="71" r="3" fill="var(--c-illus-1)" opacity=".7" />
      <path d="M38 86h24" stroke={LINE} strokeWidth="2.5" />
    </svg>
  );
}

export function Lotus({ size = 96, ...rest }: P) {
  return (
    <svg viewBox="0 0 100 100" {...base(size, rest)}>
      <path d="M50 24c10 12 10 30 0 44-10-14-10-32 0-44z" fill="var(--c-illus-2)" stroke={LINE} strokeWidth="2.5" />
      <path d="M50 68C38 64 26 52 24 36c14 2 24 14 26 32z" fill="var(--c-illus-2)" opacity=".8" stroke={LINE} strokeWidth="2.5" />
      <path d="M50 68c12-4 24-16 26-32-14 2-24 14-26 32z" fill="var(--c-illus-2)" opacity=".8" stroke={LINE} strokeWidth="2.5" />
      <path d="M50 68c-12 4-26 2-36-8 12-6 26-4 36 8zM50 68c12 4 26 2 36-8-12-6-26-4-36 8z" fill="var(--c-illus-3)" stroke={LINE} strokeWidth="2.5" />
      <path d="M20 80c10-4 20-4 30 0s20 4 30 0" stroke="var(--c-illus-3)" strokeWidth="3" />
    </svg>
  );
}

export function Rangoli({ size = 96, ...rest }: P) {
  const petals = Array.from({ length: 8 }, (_, i) => i * 45);
  return (
    <svg viewBox="0 0 100 100" {...base(size, rest)}>
      {petals.map((a) => (
        <path key={a} d="M50 50c-6-10-6-22 0-32 6 10 6 22 0 32z" transform={`rotate(${a} 50 50)`} fill={a % 90 ? 'var(--c-illus-3)' : 'var(--c-illus-1)'} stroke={LINE} strokeWidth="2" />
      ))}
      <circle cx="50" cy="50" r="10" fill="var(--c-illus-2)" stroke={LINE} strokeWidth="2.5" />
      <circle cx="50" cy="50" r="3.5" fill={LINE} />
      {petals.map((a) => (
        <circle key={`d${a}`} cx="50" cy="8" r="2.6" transform={`rotate(${a + 22.5} 50 50)`} fill="var(--c-illus-1)" />
      ))}
    </svg>
  );
}

export function PeacockFeather({ size = 96, ...rest }: P) {
  return (
    <svg viewBox="0 0 100 100" {...base(size, rest)}>
      <path d="M30 92C44 70 54 50 60 22" stroke={LINE} strokeWidth="2.5" />
      <ellipse cx="62" cy="30" rx="20" ry="24" transform="rotate(20 62 30)" fill="var(--c-illus-3)" stroke={LINE} strokeWidth="2.5" />
      <ellipse cx="63" cy="30" rx="12" ry="15" transform="rotate(20 63 30)" fill="var(--c-illus-1)" />
      <ellipse cx="64" cy="31" rx="6" ry="8" transform="rotate(20 64 31)" fill="var(--c-illus-line)" />
      <path d="M40 72l-12-4M46 60l-14-6M36 80l-10-2M50 50l14 2M44 66l14 4" stroke="var(--c-illus-3)" strokeWidth="2" />
    </svg>
  );
}

export function ChaiCup({ size = 96, ...rest }: P) {
  return (
    <svg viewBox="0 0 100 100" {...base(size, rest)}>
      <path d="M40 16c-4 6 4 8 0 14M52 12c-4 6 4 8 0 14M64 16c-4 6 4 8 0 14" stroke="var(--c-illus-3)" strokeWidth="2.5" />
      <path d="M24 40h56l-6 40c-1 5-5 8-10 8H40c-5 0-9-3-10-8z" fill="var(--c-illus-1)" stroke={LINE} strokeWidth="2.5" />
      <path d="M78 48c10 0 10 18-2 18" stroke={LINE} strokeWidth="2.5" />
      <circle cx="44" cy="62" r="2.4" fill={LINE} />
      <circle cx="60" cy="62" r="2.4" fill={LINE} />
      <path d="M48 69c2.5 2.5 6 2.5 8.5 0" stroke={LINE} strokeWidth="2" />
      <path d="M26 48h52" stroke="var(--c-illus-2)" strokeWidth="4" />
    </svg>
  );
}

export function BookStack({ size = 96, ...rest }: P) {
  return (
    <svg viewBox="0 0 100 100" {...base(size, rest)}>
      <rect x="18" y="66" width="64" height="14" rx="3" fill="var(--c-illus-2)" stroke={LINE} strokeWidth="2.5" />
      <rect x="24" y="52" width="56" height="14" rx="3" fill="var(--c-illus-3)" stroke={LINE} strokeWidth="2.5" />
      <rect x="20" y="38" width="58" height="14" rx="3" fill="var(--c-illus-1)" stroke={LINE} strokeWidth="2.5" />
      <path d="M30 38v14M36 52v14M28 66v14" stroke={LINE} strokeWidth="2" opacity=".4" />
      <path d="M60 38c0-10 6-18 14-20-2 8-6 14-14 20z" fill="var(--c-illus-3)" stroke={LINE} strokeWidth="2" />
    </svg>
  );
}

export function Kite({ size = 96, ...rest }: P) {
  return (
    <svg viewBox="0 0 100 100" {...base(size, rest)}>
      <path d="M50 10l26 30-26 30-26-30z" fill="var(--c-illus-1)" stroke={LINE} strokeWidth="2.5" />
      <path d="M50 10v60M24 40h52" stroke={LINE} strokeWidth="2" opacity=".5" />
      <path d="M50 10l26 30H50z" fill="var(--c-illus-2)" />
      <path d="M50 70c-4 8 6 10 2 18" stroke="var(--c-illus-3)" strokeWidth="2.5" />
      <path d="M44 78l-6 3 6 3zM56 86l6 3-6 3z" fill="var(--c-illus-3)" />
    </svg>
  );
}

export const illustrations = { Diya, Lotus, Rangoli, PeacockFeather, ChaiCup, BookStack, Kite };
export type IllustrationName = keyof typeof illustrations;

export function Illustration({ name, size, ...rest }: P & { name: IllustrationName }) {
  const C = illustrations[name];
  return <C size={size} {...rest} />;
}
