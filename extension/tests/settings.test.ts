import { beforeEach, describe, expect, it } from 'vitest';
import { browser } from 'wxt/browser';
import {
  loadConn, loadDisplay, loadSettings, migrateLegacySettings, saveSettings,
} from '../lib/settings';

beforeEach(async () => {
  await browser.storage.local.clear();
  await browser.storage.sync.clear();
});

describe('settings storage split', () => {
  it('keeps the password in local "conn" and display options in sync "display"', async () => {
    await saveSettings({ password: 'secret', user: 'me', showCards: false });
    const local = await browser.storage.local.get(null);
    const sync = await browser.storage.sync.get(null);
    expect(local.conn).toMatchObject({ user: 'me', password: 'secret' });
    expect(JSON.stringify(sync)).not.toContain('secret');
    expect((sync.display as { showCards: boolean }).showCards).toBe(false);
    expect((await loadDisplay()).showCards).toBe(false);
    expect(await loadSettings()).toMatchObject({ password: 'secret', showCards: false });
  });

  it('migrates the old single "settings" object once and deletes it', async () => {
    await browser.storage.local.set({ settings: {
      radarUrl: 'https://old', user: 'u', password: 'pw', enabled: false, panelOpen: false, rules: [],
    } });
    await migrateLegacySettings();
    expect(await loadConn()).toEqual({ radarUrl: 'https://old', user: 'u', password: 'pw' });
    expect(await loadDisplay()).toMatchObject({ enabled: false, panelOpen: false, rules: [] });
    const sync = await browser.storage.sync.get(null);
    expect(JSON.stringify(sync)).not.toContain('pw');
    expect((await browser.storage.local.get('settings')).settings).toBeUndefined();
  });
});
