import { browser } from 'wxt/browser';
import { DEFAULT_RULES } from './highlight';
import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  radarUrl: 'https://207-211-166-68.sslip.io',
  user: 'radar',
  password: '',
  enabled: true,
  showCards: true,
  showPanel: true,
  panelOpen: true,
  rules: DEFAULT_RULES,
};

export async function loadSettings(): Promise<Settings> {
  const { settings } = await browser.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...((settings as Partial<Settings>) ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await browser.storage.local.set({ settings: next });
  return next;
}

export function onSettingsChanged(cb: (s: Settings) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) {
      cb({ ...DEFAULT_SETTINGS, ...(changes.settings.newValue as Partial<Settings>) });
    }
  });
}
