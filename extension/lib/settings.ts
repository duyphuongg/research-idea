import { browser } from 'wxt/browser';
import { DEFAULT_RULES } from './highlight';
import type { Conn, DisplaySettings, Settings } from './types';

// Storage layout:
// - local "conn": URL, user, password. The background calls setAccessLevel(TRUSTED_CONTEXTS), so content scripts cannot read it.
// - sync "display": everything the content script needs (enabled, showCards, showPanel, panelOpen, rules).
// - local "l:*" / "s:*": response caches (see cache.ts).
const CONN_KEY = 'conn';
const DISPLAY_KEY = 'display';
const LEGACY_KEY = 'settings';

export const DEFAULT_CONN: Conn = {
  radarUrl: 'https://207-211-166-68.sslip.io',
  user: 'radar',
  password: '',
};

export const DEFAULT_DISPLAY: DisplaySettings = {
  radarUrl: DEFAULT_CONN.radarUrl,
  enabled: true,
  showCards: true,
  showPanel: true,
  panelOpen: true,
  rules: DEFAULT_RULES,
  connRev: 0,
};

export const DEFAULT_SETTINGS: Settings = { ...DEFAULT_CONN, ...DEFAULT_DISPLAY };

const CONN_FIELDS: (keyof Conn)[] = ['radarUrl', 'user', 'password'];

// Trusted contexts only (background, popup, options).
export async function loadConn(): Promise<Conn> {
  const { [CONN_KEY]: conn } = await browser.storage.local.get(CONN_KEY);
  return { ...DEFAULT_CONN, ...((conn as Partial<Conn>) ?? {}) };
}

export async function saveConn(patch: Partial<Conn>): Promise<Conn> {
  const next = { ...(await loadConn()), ...patch };
  await browser.storage.local.set({ [CONN_KEY]: next });
  return next;
}

// Safe for content scripts.
export async function loadDisplay(): Promise<DisplaySettings> {
  const { [DISPLAY_KEY]: display } = await browser.storage.sync.get(DISPLAY_KEY);
  return { ...DEFAULT_DISPLAY, ...((display as Partial<DisplaySettings>) ?? {}) };
}

export async function saveDisplay(patch: Partial<DisplaySettings>): Promise<DisplaySettings> {
  const next = { ...(await loadDisplay()), ...patch };
  await browser.storage.sync.set({ [DISPLAY_KEY]: next });
  return next;
}

export function onDisplayChanged(cb: (s: DisplaySettings) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes[DISPLAY_KEY]) {
      cb({ ...DEFAULT_DISPLAY, ...(changes[DISPLAY_KEY].newValue as Partial<DisplaySettings>) });
    }
  });
}

// Popup and options pages edit both halves.
export async function loadSettings(): Promise<Settings> {
  const [conn, display] = await Promise.all([loadConn(), loadDisplay()]);
  return { ...display, ...conn };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const connPatch: Partial<Conn> = {};
  const displayPatch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if ((CONN_FIELDS as string[]).includes(k)) (connPatch as Record<string, unknown>)[k] = v;
    else displayPatch[k] = v;
  }
  const touchesConn = Object.keys(connPatch).length > 0;
  if (touchesConn) displayPatch.connRev = Date.now();
  if (connPatch.radarUrl !== undefined) displayPatch.radarUrl = connPatch.radarUrl;
  const [conn, display] = await Promise.all([
    touchesConn ? saveConn(connPatch) : loadConn(),
    Object.keys(displayPatch).length ? saveDisplay(displayPatch as Partial<DisplaySettings>) : loadDisplay(),
  ]);
  return { ...display, ...conn };
}

// One-off: older versions kept everything, password included, under local "settings".
export async function migrateLegacySettings(): Promise<void> {
  const { [LEGACY_KEY]: old } = await browser.storage.local.get(LEGACY_KEY);
  if (!old || typeof old !== 'object') return;
  const o = old as Partial<Settings>;
  const conn: Partial<Conn> = {};
  const display: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if ((CONN_FIELDS as string[]).includes(k)) (conn as Record<string, unknown>)[k] = v;
    else if (k in DEFAULT_DISPLAY) display[k] = v;
  }
  if (conn.radarUrl !== undefined) display.radarUrl = conn.radarUrl;
  await saveConn(conn);
  await saveDisplay(display as Partial<DisplaySettings>);
  await browser.storage.local.remove(LEGACY_KEY);
}
