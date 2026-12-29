import { afterEach, describe, expect, it, vi } from 'vitest';
import { localRecentIconStorage, withRecentIcon } from './recentIcons';

describe('withRecentIcon', () => {
  it('puts the icon first, once', () => {
    expect(withRecentIcon([], 'a')).toEqual(['a']);
    expect(withRecentIcon(['a'], 'b')).toEqual(['b', 'a']);
    expect(withRecentIcon(['a', 'b'], 'b')).toEqual(['b', 'a']);
  });

  it('drops the oldest icon past the 16th', () => {
    const icons = Array.from({ length: 16 }, (_, index) => `icon-${index}`);
    const next = withRecentIcon(icons, 'new');
    expect(next).toHaveLength(16);
    expect(next[0]).toBe('new');
    expect(next).not.toContain('icon-15');
  });

  it('leaves the given list as it was', () => {
    const icons = ['a', 'b'];
    withRecentIcon(icons, 'b');
    expect(icons).toEqual(['a', 'b']);
  });
});

describe('localRecentIconStorage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem('recent_icons');
  });

  it("reads v1's list, and what it saved", () => {
    localStorage.setItem('recent_icons', '["setting-icon-home"]');
    expect(localRecentIconStorage.load()).toEqual(['setting-icon-home']);
    localRecentIconStorage.save(['b', 'a']);
    expect(localStorage.getItem('recent_icons')).toBe('["b","a"]');
    expect(localRecentIconStorage.load()).toEqual(['b', 'a']);
  });

  it.each(['{', '{"a":1}', '"setting-icon-home"', 'null', ''])('has none when %s is stored', stored => {
    localStorage.setItem('recent_icons', stored);
    expect(localRecentIconStorage.load()).toEqual([]);
  });

  it('has none when nothing is stored', () => {
    expect(localRecentIconStorage.load()).toEqual([]);
  });

  it('keeps the texts of a mixed list, each once', () => {
    localStorage.setItem('recent_icons', '["a",1,null,"b","a"]');
    expect(localRecentIconStorage.load()).toEqual(['a', 'b']);
  });

  it('goes without a storage that throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(localRecentIconStorage.load()).toEqual([]);
    expect(() => localRecentIconStorage.save(['a'])).not.toThrow();
  });
});
