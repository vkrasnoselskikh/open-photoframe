/** Форма слова по числу: 1 рамка, 2 рамки, 5 рамок. */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10, dd = n % 100;
  return d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
}

const gb = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(bytes < 1e10 ? 1 : 0).replace('.', ',')} ГБ` : `${Math.round(bytes / 1e6)} МБ`);

export const t = {
  common: { back: 'Назад', cancel: 'Отмена', save: 'Сохранить', done: 'Готово', close: 'Закрыть', demo: 'демо', soon: 'скоро', whoIsIt: 'Кто это?', person: 'человек' },

  show: { prev: 'Назад', next: 'Вперёд', pause: 'Пауза', play: 'Продолжить', albums: 'Альбомы', ask: 'Попросить', add: 'Добавить', updated: (d: string) => `Обновлено ${d}` },

  add: {
    title: 'Добавьте фото', usb: 'Флешка', usbHint: 'через переходник USB-C', phone: 'С телефона', phoneHint: 'iPhone и Android, без интернета',
    bluetooth: 'Bluetooth', bluetoothHint: 'только Android', airdrop: 'AirDrop', airdropHint: 'эксперимент', cloud: 'Подключить облако', cloudHint: 'Google Drive', skip: 'Пропустить',
    usbWait: 'Вставьте флешку в рамку', usbWaitHint: 'Рамка сама найдёт на ней фото', usbPick: 'Выбрать папку',
    usbFound: (n: number) => `На флешке ${n} фото`, usbFoundFiles: (n: number) => `На флешке ${n} ${plural(n, 'файл', 'файла', 'файлов')}`,
    usbEmpty: 'На флешке нет фото и видео', copyAll: 'Скопировать все', orFolder: 'Или только одну папку',
    copying: 'Копирую фото', copyingHint: 'Не вынимайте флешку', progress: (a: number, b: number) => `${a} из ${b}`,
    doneTitle: (n: number) => `Готово: ${n} новых фото`, nothingNew: 'Готово, новых фото нет', duplicates: (n: number) => `Уже были на рамке: ${n}`,
    skipped: (n: number) => `Пропущено: ${n}. Рамка не смогла их открыть`,
    full: (n: number) => `Место на рамке закончилось. Поместилось: ${n}`, watch: 'Смотреть',
    phoneTitle: 'Отправьте фото с телефона', phoneSteps: ['Наведите камеру телефона на квадрат', 'Подключитесь к Wi‑Fi рамки', 'Выберите фото'],
    phoneLink: 'Открыть страницу отправки', received: (n: number) => `Получено: ${n} фото`, waiting: 'Жду фото…',
    bluetoothTitle: 'Отправьте фото по Bluetooth', bluetoothSteps: (name: string) => ['Откройте фото на Android-телефоне', 'Нажмите «Поделиться», затем Bluetooth', `Выберите «${name}»`],
    cloudTitle: 'Подключите облако', cloudSteps: 'Откройте кабинет на телефоне или компьютере и введите код', codeLives: 'Код меняется каждые 10 минут', bound: 'Рамка привязана к кабинету', qr: 'QR-код',
    portalLink: 'Открыть кабинет',
    usbPickHint: 'Подождите пару секунд, затем нажмите «Выбрать папку» и найдите флешку в списке', files: 'Выбрать файлы', filesHint: 'из памяти планшета или с флешки',
    share: 'Поделиться', shareHint: 'из других приложений', shareTitle: 'Фото из других приложений',
    shareSteps: ['Откройте фото на этом планшете, например в «Галерее» или «Файлах»', 'Нажмите «Поделиться»', 'Выберите «Фоторамка»'], shareNote: 'Рамка появится в списке после установки. Так же добавляются фото, присланные на планшет по Bluetooth.',
    chosen: (n: number) => `Выбрано ${n} ${plural(n, 'файл', 'файла', 'файлов')}`, noneChosen: 'Среди выбранного нет фото и видео',
  },

  send: { title: 'Отправить фото', to: (name: string) => `На рамку «${name}»`, pick: 'Выбрать фото', sending: 'Отправляю…', sent: (n: number) => `Отправлено: ${n} фото`, more: 'Выбрать ещё', privacy: 'Фото идут прямо на рамку по её Wi‑Fi, без интернета.', demo: 'Демо: страница работает в том же браузере, что и рамка.' },

  library: {
    title: 'Альбомы', people: 'Люди', albums: 'Альбомы', videos: 'Видео', isNew: 'новое', watchAll: 'Включить показ', empty: 'Здесь пока пусто', allPhotos: 'Все фото',
    peopleHint: 'Рамка найдёт людей, когда на ней появятся фото', peopleByHand: 'Откройте любое фото и нажмите «Отметить человека»', count: (n: number) => `${n} фото`, video: 'Видео', from: (name: string) => `От ${name}`,
  },
  viewer: { prev: 'Предыдущее', next: 'Следующее', close: 'Закрыть', tag: 'Отметить человека', whoTitle: 'Кто на фото?', newName: 'Новое имя', add: 'Добавить', watch: 'Смотреть', pause: 'Пауза' },
  greeting: { title: (from: string) => `Вам поздравление от ${from}`, watch: 'Смотреть', later: 'Позже' },

  ask: {
    title: 'Что показать?', speak: 'Сказать', listening: 'Слушаю…', type: 'Или напишите', typeOnly: 'Например, лето на даче', find: 'Найти', heard: 'Я услышала так', examples: 'Например',
    refining: 'Уточняю…', found: (n: number) => `Нашлось: ${n} фото`, nothing: 'Таких фото не нашлось', tryThese: 'Попробуйте так', thinking: 'Думаю…',
    show: 'Показать', saveAlbum: 'Сохранить как альбом', albumName: 'Название альбома', saved: 'Альбом сохранён', noPhotos: 'Сначала добавьте фото',
  },

  settings: {
    gear: 'Настройки', hold: 'Удерживайте 2 секунды', title: 'Настройки', enterPin: 'Введите PIN', wrongPin: 'PIN не подошёл', erase: 'Стереть',
    whom: 'Кого показывать', everyone: 'Всех', speed: 'Менять фото', every: (s: number) => (s < 60 ? `${s} с` : `${s / 60} мин`),
    night: 'Ночью гасить экран', on: 'Включено', off: 'Выключено', from: 'с', to: 'до',
    names: 'Люди', nameFor: 'Имя', namesHint: 'Рамка нашла эти лица. Подпишите, кто это', namesByHand: 'Люди, которых вы отметили на фото',
    smart: 'Умные подборки', llm: { fast: 'Работают на рамке, без интернета', slow: 'Работают медленно, без интернета', none: 'Этот планшет их не потянет. Простой поиск работает' },
    storage: 'Место на рамке', used: (a: number, b: number) => `Занято ${gb(a)} из ${gb(b)}`, low: 'Осталось мало места', forever: 'Фото хранятся постоянно', notForever: 'Браузер может стереть фото, если на планшете кончится место. Установите рамку как приложение',
    pin: 'PIN на настройки', setPin: 'Задать PIN', newPin: 'Новый PIN, 4 цифры', removePin: 'Убрать PIN', pinOn: 'PIN включён',
    cloud: 'Кабинет и облака', driveOn: 'Google Drive подключён', driveOff: 'Google Drive не подключён', name: 'Название рамки',
  },

  portal: {
    brand: 'Кабинет фоторамки', demoNote: 'Демо: вход и облака имитируются, данные не покидают браузер.',
    loginTitle: 'Настройте рамку для близких', loginText: 'Подключите облако и выберите, кого рамка будет показывать. Фото хранятся на самой рамке.', google: 'Войти через Google', facebook: 'Войти через Facebook', signOut: 'Выйти',
    bindTitle: 'Введите код с экрана рамки', bindHint: 'На рамке: «Добавьте фото» → «Подключить облако»', code: 'Код рамки', bind: 'Привязать', nameTitle: 'Чья это рамка?', namePlaceholder: 'Например, рамка бабушки',
    wrong: 'Такого кода нет. Проверьте цифры на рамке', expired: 'Код устарел. Возьмите новый на рамке', offlineBind: 'Рамка не в сети. Подключите её к Wi‑Fi и попробуйте снова',
    sourcesTitle: 'Откуда брать фото', drive: 'Google Drive', connect: 'Подключить', connected: 'Подключён', consent: 'Google отдельно спросит разрешение на просмотр файлов.', consentTitle: 'Доступ к Google Drive', consentText: 'Рамка сможет только смотреть файлы. Изменить или удалить их она не сможет.', allow: 'Разрешить', other: ['Яндекс Диск', 'Dropbox', 'OneDrive'],
    folders: 'Какие папки показывать', foldersAll: 'Все папки', next: 'Дальше', skip: 'Пока пропустить',
    processing: 'Рамка разбирает фото и ищет лица', processingHint: 'Это происходит на самой рамке',
    peopleTitle: 'Кто на этих фото?', peopleHint: 'Подпишите тех, кого знаете. Рамка пришлёт сюда только маленькие вырезки лиц.', whomTitle: 'Кого показывать на рамке?', everyone: 'Всех',
    online: 'В сети', offline: 'Не в сети', photos: (n: number) => `${n} фото`, updated: (d: string) => `обновлена ${d}`, neverUpdated: 'облако ещё не подключено', pending: 'Применится, когда рамка будет в сети',
    showing: 'Показ', sources: 'Источники', people: 'Люди', greetings: 'Поздравить', about: 'Рамка', peopleOffline: 'Люди и лица хранятся на рамке. Они появятся здесь, когда она будет в сети.',
    speed: 'Менять фото', nightTitle: 'Ночью гасить экран', storage: 'Место', unbind: 'Отвязать рамку', unbindTitle: 'Отвязать рамку?', unbindText: 'Фото на рамке останутся. Новые из вашего облака приходить перестанут.',
    addFrame: 'Добавить ещё рамку',
    sendTitle: 'Отправить видеопоздравление', from: 'От кого', fromPlaceholder: 'Ани и Миши', fromHint: 'На рамке будет: «Вам поздравление от …»', video: 'Видео', demoVideos: { newyear: 'Новогоднее (демо)', birthday: 'День рождения (демо)' }, ownVideo: 'Своё видео', day: 'Показать', at_once: 'Сразу', onDay: 'В определённый день', dayLabel: 'День показа', send: 'Отправить', sent: 'Поздравление отправлено', willSend: 'Поздравление уйдёт, когда рамка будет в сети', badVideo: 'Не получилось открыть это видео', scheduled: (d: string) => `появится ${d}`, status: { new: 'ещё не открыли', later: 'отложили', seen: 'посмотрели' },
  },

  debug: {
    title: 'Панель отладки', internet: 'Интернет рамки', on: 'есть', off: 'нет', usbDemo: 'Вставить демо-флешку', usbOwn: 'Вставить свою папку', phrase: 'Сказать фразу', say: 'Сказать', micOn: 'Рамка слушает', micOff: 'Сначала нажмите микрофон на рамке',
    fresh: 'Новые фото в Drive', freshHint: 'Drive ещё не подключён', bluetooth: 'Прислать по Bluetooth', greeting: 'Пришло поздравление', date: 'Сегодня', today: 'Вернуть сегодня', llm: 'Модель на планшете', llms: { fast: 'быстрая', slow: 'медленная', none: 'нет' },
    screen: 'Экран', rotate: 'Повернуть', full: 'Память почти заполнена', reset: 'Сбросить к первому включению', frame: 'Рамка', portal: 'Кабинет', openSeparately: 'Открыть отдельно', note: 'Имитируются вход, Drive, передача, лица, речь и модель. Поиск, загрузка файлов и хранение настоящие.',
  },
};
