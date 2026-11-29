// Stand-in snoovatars for local play: a small inline SVG per name, so avatars show without
// Reddit. One seeded player has none, to show the placeholder.

/** The seeded player who has no avatar (null), whatever puzzle they are on. */
export const NO_AVATAR_PLAYER = 'cardshark';

const hueOf = (name: string): number =>
  [...name].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 360, 7);

/** A square SVG of a coloured tile with the name's first letter, as a data URL. */
export const placeholderAvatar = (name: string): string => {
  const letter = (name[0] ?? '?').toUpperCase();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">` +
    `<rect width="24" height="24" fill="hsl(${hueOf(name)} 55% 45%)"/>` +
    `<text x="12" y="17" font-size="14" text-anchor="middle" fill="#fff" font-family="sans-serif">${letter}</text>` +
    `</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
};

/** The local avatar for a username: null for names with no avatar, else the placeholder. */
export const localAvatarUrl = (username: string): string | null => {
  const lower = username.toLowerCase();
  if (lower === NO_AVATAR_PLAYER || lower.startsWith('nobody')) return null;
  return placeholderAvatar(username);
};
