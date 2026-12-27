const PATHS = {
  back: 'M21 12H3M9 6l-6 6 6 6', next: 'M3 12h18M15 6l6 6-6 6', pause: 'M8 5v14M16 5v14', play: 'M8 5l11 7-11 7z', albums: 'M4 7h16v12H4zM7 4h10M4 15l4-4 4 4 3-3 5 5',
  edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18',
  usb: 'M8 10V3h8v7M6 10h12v11H6zM11 6v1M13 6v1', phone: 'M7 3h10v18H7zM11 18h2', bluetooth: 'M7 8l10 8-5 4V4l5 4-10 8', airdrop: 'M12 21l5-7H7zM5 17a9 9 0 1 1 14 0M8 13a5 5 0 1 1 8 0',
  cloud: 'M7 18a4 4 0 0 1 0-8 6 6 0 0 1 11-1 4.500 4.500 0 0 1 0 9z', gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5',
  files: 'M4 6h6l2 2h8v11H4zM12 11v5M9.5 13.500h5', share: 'M12 15V4M8 8l4-4 4 4M5 12v8h14v-8', search: 'M10.5 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500L20 20',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6', moon: 'M20 14a8 8 0 1 1-10-10 6.500 6.500 0 0 0 10 10z', lock: 'M6 11h12v9H6zM8.500 11V7.500a3.500 3.500 0 0 1 7 0V11', storage: 'M4 6h16v5H4zM4 13h16v5H4zM7 8.500h.1M7 15.500h.1',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', up: 'M12 20V5M6 11l6-6 6 6',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-5 4-7 8-7s8 2 8 7', check: 'M5 12l5 5L20 7', keyboard: 'M3 6h18v12H3zM7 10h.1M11 10h.1M15 10h.1M8 14h8', heart: 'M12 20s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z',
};
export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
