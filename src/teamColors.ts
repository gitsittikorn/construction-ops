import type { Master } from './models';

// Distinct backgrounds, each with a text colour that stays readable on it.
export const teamPalette: readonly (readonly [string, string])[] = [
  ['#1d4ed8', '#fff'],
  ['#b91c1c', '#fff'],
  ['#15803d', '#fff'],
  ['#facc15', '#111'],
  ['#7e22ce', '#fff'],
  ['#c2410c', '#fff'],
  ['#0e7490', '#fff'],
  ['#be185d', '#fff'],
  ['#a3e635', '#111'],
  ['#4b5563', '#fff'],
  ['#7c2d12', '#fff'],
  ['#67e8f9', '#111'],
  ['#f9a8d4', '#111'],
  ['#111827', '#fff'],
  ['#fdba74', '#111'],
  ['#c4b5fd', '#111'],
];

/**
 * One colour per team in the order teams were created, so a new team never repaints the others.
 * Colours repeat only after every palette entry is used; the team name is always shown too.
 */
export function teamColors(masters: Master[]) {
  const teams = masters
    .filter((item) => item.kind === 'tag')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name, 'th'));
  return new Map(
    teams.map((team, index) => [team.id, teamPalette[index % teamPalette.length]] as const),
  );
}

export const teamStyle = (colors: ReturnType<typeof teamColors>, id: string) => {
  const [background, color] = colors.get(id) ?? ['#e5e7eb', '#111'];
  return { background, color };
};
