export type Route =
  | { page: 'home' }
  | { page: 'search' }
  | { page: 'liked' }
  | { page: 'whats-new' }
  | { page: 'preferences' }
  | { page: 'profile' }
  | { page: 'about' }
  | { page: 'lyrics' }
  | { page: 'genre'; id: string }
  | { page: 'track'; id: string }
  | { page: 'artist'; id: string }
  | { page: 'album'; id: string }
  | { page: 'playlist'; id: string }
  | { page: 'section'; id: string };

const PLAIN_PAGES = ['search', 'liked', 'whats-new', 'preferences', 'profile', 'about', 'lyrics'] as const;
const ID_PAGES = ['genre', 'track', 'artist', 'album', 'playlist', 'section'] as const;

/** Page addresses live after the # so the app works from any static host */
export function routeToHash(route: Route, query = ''): string {
  if (route.page === 'home') return '#/';
  if (route.page === 'search') return query ? `#/search?q=${encodeURIComponent(query)}` : '#/search';
  return 'id' in route ? `#/${route.page}/${encodeURIComponent(route.id)}` : `#/${route.page}`;
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function parseHash(hash: string): { route: Route; query: string } {
  const [path, search = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page, ...rest] = path.split('/');
  const id = decode(rest.join('/'));
  const query = new URLSearchParams(search).get('q') ?? '';
  const plain = PLAIN_PAGES.find((p) => p === page);
  if (plain) return { route: { page: plain }, query };
  const withId = ID_PAGES.find((p) => p === page);
  if (withId && id) return { route: { page: withId, id }, query };
  return { route: { page: 'home' }, query };
}
