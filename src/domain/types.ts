export type Id = string;

/** Модель, которая переводит фразу в запрос. Работает на сервере; в прототипе её ответ имитируется. */
export type LlmId = 'gpt-6-luna' | 'gemini-3.5-flash-lite' | 'claude-haiku-5-5' | 'gemma4:e4b' | 'none';

export interface Media {
  id: Id;
  kind: 'photo' | 'video';
  src: { type: 'demo'; art: string } | { type: 'blob'; key: string };
  takenAt: string | null;
  addedAt: string;
  place?: string;
  country?: string;
  /** Координаты в файле уже искали. */
  located?: true;
  topics: string[];
  personIds: Id[];
  source: Id;
  folder?: string;
  hash: string;
  bytes: number;
}

/** name === null – лицо найдено, но ещё не названо. */
export interface Person { id: Id; name: string | null }
export interface Album { id: Id; name: string; mediaIds: Id[]; origin: 'folder' | 'ask' | 'hand';
  /** Фраза, из которой собран альбом. */
  asked?: string;
  cover?: Id;
  /** Порядок снимков меняли руками. */
  ordered?: true;
  changedAt?: string }
/** showOn – день (YYYY-MM-DD), раньше которого поздравление скрыто. */
export interface Greeting { id: Id; mediaId: Id; from: string; showOn: string | null; status: 'new' | 'later' | 'seen' }

export interface FrameSettings {
  name: string;
  personId: Id | null;
  /** Пустой список – все папки. */
  folders: string[];
  secondsPerPhoto: number;
  /** Что подписывать на фото. */
  showDate: boolean;
  showPlace: boolean;
  night: { on: boolean; from: string; to: string };
  pin: string | null;
}

/** Всё, что рамка хранит у себя. */
export interface FrameState {
  onboarded: boolean;
  media: Media[];
  people: Person[];
  albums: Album[];
  /** Хеши удалённых облачных фото: синхронизация их не возвращает. */
  removed?: string[];
  /** Удалённые альбомы и когда: чтобы они исчезли и в кабинете. */
  goneAlbums?: Record<Id, string>;
  greetings: Greeting[];
  settings: FrameSettings;
  settingsChangedAt: Partial<Record<keyof FrameSettings, string>>;
  google: { connected: boolean; lastSyncAt: string | null };
  bindCode: { code: string; expiresAt: string } | null;
  boundTo: Id | null;
  capacityBytes: number;
}

export type Provider = 'google' | 'facebook';
export interface PendingChange { patch: Partial<FrameSettings>; at: string }
export interface PendingGreeting { greeting: Greeting; media: Media }

export interface PortalState {
  account: { id: Id; name: string; via: Provider } | null;
  /** Ждут, пока рамка появится в сети. */
  pending: PendingChange[];
  pendingGreetings: PendingGreeting[];
}

/** Имитируемое окружение. */
export interface World {
  now: string;
  /** Сдвиг «сегодня» относительно настоящих часов, мс. */
  clockOffset: number;
  online: boolean;
  llm: LlmId;
  screen: 8 | 11 | 13;
  portrait: boolean;
  cloud: Media[];
}

export interface AppState { frame: FrameState; portal: PortalState; world: World }

export type Action =
  | { type: 'tick' }
  | { type: 'reset'; cloud?: Media[] }
  | { type: 'setWorld'; patch: Partial<Omit<World, 'now' | 'cloud'>> }
  | { type: 'setCapacity'; bytes: number }
  | { type: 'finishOnboarding' }
  | { type: 'addMedia'; media: Media[] }
  | { type: 'deleteMedia'; ids: Id[] }
  | { type: 'locate'; found: Record<Id, Pick<Media, 'place' | 'country' | 'located'>> }
  | { type: 'addCloudMedia'; media: Media[] }
  | { type: 'namePerson'; id: Id; name: string }
  | { type: 'tagPerson'; mediaId: Id; personId: Id }
  | { type: 'saveAlbum'; album: Album }
  /** Альбомы, пришедшие с сервера. */
  | { type: 'mergeAlbums'; albums: Album[]; gone: Id[] }
  | { type: 'changeSettings'; from: 'frame' | 'portal'; patch: Partial<FrameSettings> }
  | { type: 'newBindCode'; code: string }
  | { type: 'bind'; code: string }
  | { type: 'unbind' }
  | { type: 'signIn'; via: Provider }
  | { type: 'signOut' }
  | { type: 'connectGoogle' }
  | { type: 'sync' }
  | { type: 'sendGreeting'; greeting: Greeting; media: Media }
  | { type: 'setGreeting'; id: Id; status: Greeting['status'] };
