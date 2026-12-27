import type { Person } from '../domain/types';

export interface Look { skin: string; hair: string; shirt: string; style: 'short' | 'pigtails' | 'long' | 'grandpa'; adult: boolean }

/** Вымышленные люди. На рамку они попадают без имён – имена даёт пользователь. */
export const demoLooks: Record<string, Look> = {
  misha: { skin: '#F3C9A5', hair: '#8A5A2B', shirt: '#E4572E', style: 'short', adult: false },
  alyona: { skin: '#F6D3B3', hair: '#D9A441', shirt: '#F2B441', style: 'pigtails', adult: false },
  anya: { skin: '#EFC09A', hair: '#5B3420', shirt: '#2F7F79', style: 'long', adult: true },
  vitya: { skin: '#E9B892', hair: '#E8E6E1', shirt: '#4A6FA5', style: 'grandpa', adult: true },
  groom: { skin: '#E6B58C', hair: '#2B211C', shirt: '#26303B', style: 'short', adult: true },
};

export const demoPeople: Person[] = ['misha', 'alyona', 'anya', 'vitya'].map(id => ({ id, name: null }));
