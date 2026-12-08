import { listingIdFromUrl, pageKind, shopNameFromUrl } from '@/lib/etsy-dom';
import { ago } from '@/lib/format';
import { saveSettings } from '@/lib/settings';
import { OptionsLink } from './call';
import { ListingPanel } from './ListingPanel';
import { ShopPanel } from './ShopPanel';
import { store, useStore } from './store';

export function Panel() {
  const open = useStore(() => store.settings.panelOpen);
  const picked = useStore(() => store.panelListingId);
  const quotaLow = useStore(() => store.quotaLow);
  const staleAt = useStore(() => store.staleAt);
  const error = useStore(() => store.error);
  const kind = pageKind(location.href);
  const pageListing = kind === 'listing' ? listingIdFromUrl(location.href) : null;
  const shopName = kind === 'shop' ? shopNameFromUrl(location.href) : null;
  const listingId = picked ?? pageListing;

  if (!listingId && !shopName) return null;
  const setOpen = (v: boolean) => {
    store.setSettings({ ...store.settings, panelOpen: v });
    void saveSettings({ panelOpen: v }).catch(() => {});
  };
  if (!open && !picked) return <div className="tab" onClick={() => setOpen(true)}>POD Radar</div>;

  return (
    <div className="panel">
      <button className="close" onClick={() => (picked ? store.openPanel(null) : setOpen(false))}>×</button>
      {error?.kind === 'auth' && <div className="note error">⚠ Chưa kết nối Radar (<OptionsLink />): nhập mật khẩu trong Tùy chọn của extension.</div>}
      {listingId ? <ListingPanel id={listingId} onListingPage={listingId === pageListing} /> : <ShopPanel name={shopName!} />}
      {listingId && quotaLow && <div className="note">Hết quota Etsy hôm nay: chỉ hiện số liệu đã có.</div>}
      {staleAt != null && <div className="note">Mất kết nối Radar: số liệu cập nhật {ago(staleAt)}.</div>}
    </div>
  );
}
