/** «1 фото», «2 рамки»: форма слова по числу. */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10, dd = n % 100;
  return d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
}

export const t = {
  common: { back: 'Назад', cancel: 'Отмена', save: 'Сохранить', done: 'Готово', close: 'Закрыть', demo: 'демо', soon: 'скоро', whoIsIt: 'Кто это?' },
  show: { prev: 'Назад', next: 'Вперёд', pause: 'Пауза', play: 'Продолжить', albums: 'Альбомы', ask: 'Попросить', add: 'Добавить', updated: (d: string) => `Обновлено ${d}`, paused: 'Пауза' },
  add: {
    title: 'Добавьте фото', usb: 'Флешка', usbHint: 'Вставьте сбоку', phone: 'С телефона', phoneHint: 'iPhone и Android, без интернета',
    bluetooth: 'Bluetooth', bluetoothHint: 'только Android', airdrop: 'AirDrop', airdropHint: 'эксперимент', cloud: 'Подключить облако', cloudHint: 'Google Drive', skip: 'Пропустить',
  },
};
