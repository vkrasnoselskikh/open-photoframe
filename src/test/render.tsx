import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach } from 'vitest';
import { initialState } from '../domain/reducer';
import { createStore, StoreContext, type Store } from '../store/store';

const open: Store[] = [];
let n = 0;
afterEach(() => open.splice(0).forEach(s => s.close()));

/** Рисует экран с отдельным состоянием и возвращает это состояние. kiosk – как на настоящей рамке. */
export function renderApp(ui: ReactNode, { kiosk = false } = {}): Store {
  const store = createStore(`test-${n++}`, kiosk ? { initial: initialState(), save: async () => {} } : undefined);
  open.push(store);
  render(<StoreContext value={store}>{ui}</StoreContext>);
  return store;
}
