import { useState } from 'react';
import { localRecentIconStorage, withRecentIcon, type RecentIconStorage } from './recentIcons';

/** The icons picked last, remembered in the browser. */
export function useRecentIcons(storage: RecentIconStorage = localRecentIconStorage) {
  const [recent, setRecent] = useState<readonly string[]>(() => storage.load());
  const add = (icon: string) => {
    const next = withRecentIcon(recent, icon);
    setRecent(next);
    storage.save(next);
  };
  return { recent, add };
}
