import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import css from './style.css?inline';

export function mountShadow(host: HTMLElement, node: ReactNode): void {
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  const div = document.createElement('div');
  root.append(style, div);
  createRoot(div).render(node);
}
