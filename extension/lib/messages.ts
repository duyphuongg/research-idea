import { browser } from 'wxt/browser';
import type { Result } from './types';

export type Request =
  | { type: 'listings'; ids: string[] }
  | { type: 'history'; id: string }
  | { type: 'shop'; name: string }
  | { type: 'track'; kind: 'listings' | 'shops'; id: string; on: boolean; name?: string }
  | { type: 'tracked' }
  | { type: 'status' }
  | { type: 'zip'; urls: string[] }
  | { type: 'clearCache' }
  | { type: 'openOptions' };

export function send<T>(req: Request): Promise<Result<T>> {
  return browser.runtime.sendMessage(req) as Promise<Result<T>>;
}
