// Which simulated player, puzzle and fault injection a local request uses. Query parameters pick
// the settings and are remembered in cookies, so the client's own API calls (which carry no
// query string) see the same settings as the page that loaded them.

export type Session = {
  /** Player name, or 'anon' for a logged-out visitor. */
  user: string;
  /** The puzzle date the page is for, or null for today. */
  date: string | null;
  flaky: boolean;
  slow: boolean;
  /** Clear this player's attempt on the selected puzzle. */
  reset: boolean;
};

export const DEFAULT_USER = 'you';
export const ANONYMOUS_USER = 'anon';

const USER_PATTERN = /^[A-Za-z0-9_-]{1,20}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const parseCookies = (header: string | undefined): Map<string, string> => {
  const cookies = new Map<string, string>();
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) {
      cookies.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
    }
  }
  return cookies;
};

/**
 * Reads the session from the query string, falling back to cookies. `cookies` holds the
 * Set-Cookie values needed to remember any setting that came in on the query string.
 */
export const readSession = (
  url: URL,
  cookieHeader: string | undefined
): { session: Session; cookies: string[] } => {
  const stored = parseCookies(cookieHeader);
  const setCookies: string[] = [];
  const pick = (name: string): string | null => {
    const fromQuery = url.searchParams.get(name);
    if (fromQuery !== null) {
      setCookies.push(
        fromQuery === ''
          ? `tern_${name}=; Path=/; Max-Age=0`
          : `tern_${name}=${encodeURIComponent(fromQuery)}; Path=/; SameSite=Lax`
      );
      return fromQuery === '' ? null : fromQuery;
    }
    const fromCookie = stored.get(`tern_${name}`);
    return fromCookie ? decodeURIComponent(fromCookie) : null;
  };

  const user = pick('user');
  const date = pick('date');
  const session: Session = {
    user: user !== null && USER_PATTERN.test(user) ? user : DEFAULT_USER,
    date: date !== null && DATE_PATTERN.test(date) ? date : null,
    flaky: pick('flaky') === '1',
    slow: pick('slow') === '1',
    reset: url.searchParams.get('reset') === '1',
  };
  return { session, cookies: setCookies };
};
