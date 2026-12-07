const STORAGE_KEY = 'rk_studio_creator_keys';

function readMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveCreatorKey(slug: string, creatorKey: string): void {
  if (!slug || !creatorKey) return;
  try {
    const map = readMap();
    map[slug] = creatorKey;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCreatorKey(slug: string): string | null {
  if (!slug) return null;
  const map = readMap();
  return typeof map[slug] === 'string' && map[slug] ? map[slug] : null;
}

export function isProjectEditable(slug: string): boolean {
  if (slug === 'rajaram-pooja') return true;
  return Boolean(getCreatorKey(slug));
}
