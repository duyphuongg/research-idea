import { send } from '@/lib/messages';
import type { Request } from '@/lib/messages';
import type { Result } from '@/lib/types';

// Every send can reject (service worker asleep, extension context invalidated): treat as offline.
export async function call<T>(req: Request): Promise<Result<T>> {
  try {
    return await send<T>(req);
  } catch {
    return { ok: false, error: { kind: 'offline', message: 'Không kết nối được Radar' } };
  }
}

export function OptionsLink() {
  const open = (e: React.MouseEvent) => {
    e.preventDefault();
    void call({ type: 'openOptions' });
  };
  return <a href="#" onClick={open}>mở Tùy chọn</a>;
}
