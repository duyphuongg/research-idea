import { send } from './messages';
import type { Request } from './messages';
import type { Result } from './types';

// Every send can reject (service worker asleep, extension context invalidated): treat as offline.
export async function call<T>(req: Request): Promise<Result<T>> {
  try {
    return await send<T>(req);
  } catch {
    return { ok: false, error: { kind: 'offline', message: 'Không kết nối được Radar' } };
  }
}
