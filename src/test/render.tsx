import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach } from 'vitest';
import { createStore, StoreContext, type Store } from '../store/store';

const open: Store[] = [];
let n = 0;
afterEach(() => open.splice(0).forEach(s => s.close()));

/** Рисует экран с отдельным состоянием и возвращает это состояние. */
export function renderApp(ui: ReactNode): Store {
  const store = createStore(`test-${n++}`);
  open.push(store);
  render(<StoreContext value={store}>{ui}</StoreContext>);
  return store;
}
