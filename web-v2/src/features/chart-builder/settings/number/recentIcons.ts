/** Where the icons last picked live between visits (v1 `DataManager.saveRecentIcons`). */
export interface RecentIconStorage {
  load(): string[];
  save(icons: readonly string[]): void;
}

/** v1's key, so icons picked in v1 show on the same origin. */
const KEY = 'recent_icons';

export const localRecentIconStorage: RecentIconStorage = {
  load() {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      return Array.isArray(stored) ? [...new Set(stored.filter(icon => typeof icon === 'string'))] : [];
    } catch {
      return [];
    }
  },
  save(icons) {
    try {
      localStorage.setItem(KEY, JSON.stringify(icons));
    } catch {
      // Private mode or full storage: the icons just aren't remembered.
    }
  }
};

/** The recent icons once one is picked: the newest first, each once. v1 listed the oldest first, without a limit. */
export function withRecentIcon(icons: readonly string[], icon: string, limit = 16): string[] {
  return [icon, ...icons.filter(item => item !== icon)].slice(0, limit);
}
