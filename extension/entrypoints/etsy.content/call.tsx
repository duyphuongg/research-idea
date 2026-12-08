import { call } from '@/lib/call';

export { call };

export function OptionsLink() {
  const open = (e: React.MouseEvent) => {
    e.preventDefault();
    void call({ type: 'openOptions' });
  };
  return <a href="#" onClick={open}>mở Tùy chọn</a>;
}
