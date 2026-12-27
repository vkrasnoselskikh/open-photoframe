/** Ближайший населённый пункт по координатам съёмки. Список городов лежит в приложении: сеть не нужна. */
export interface Place { place: string; country: string }
export type FindPlace = (lat: number, lon: number) => Place | null;

const KM_PER_DEGREE = 111.2;
/** Дальше этого фото уже не «в городе»: лучше без подписи, чем с неверной. */
const FAR_KM = 60;
/** Примерный радиус города: у Москвы около 16 км, у посёлка – сотни метров. */
const reach = (people: number) => 0.005 * Math.sqrt(people);

export function readPlaces(text: string): FindPlace {
  const rows = text.split('\n').filter(r => r && !r.startsWith('#'));
  const lats = new Float32Array(rows.length), lons = new Float32Array(rows.length), people = new Float32Array(rows.length);
  rows.forEach((row, i) => { const [, , lat, lon, thousands] = row.split('\t'); lats[i] = Number(lat); lons[i] = Number(lon); people[i] = Number(thousands) * 1000; });
  const countries = new Intl.DisplayNames(['ru'], { type: 'region', style: 'short' });

  return (lat, lon) => {
    const shrink = Math.cos((lat * Math.PI) / 180);
    let inside = -1, nearest = -1, least = FAR_KM;
    for (let i = 0; i < rows.length; i++) {
      const dy = Math.abs(lats[i] - lat) * KM_PER_DEGREE;
      if (dy > FAR_KM) continue;
      const turn = Math.abs(lons[i] - lon);
      const km = Math.hypot(dy, Math.min(turn, 360 - turn) * shrink * KM_PER_DEGREE);
      if (km < least) { least = km; nearest = i; }
      // На окраине большого города ближе может быть посёлок, но человек скажет «Москва».
      if (km <= reach(people[i]) && (inside < 0 || people[i] > people[inside])) inside = i;
    }
    const found = inside >= 0 ? inside : nearest;
    if (found < 0) return null;
    const [place, code] = rows[found].split('\t');
    return { place, country: countries.of(code) ?? code };
  };
}

export async function openPlaces(): Promise<FindPlace> {
  const r = await fetch(`${import.meta.env.BASE_URL}places.txt`);
  if (!r.ok) throw new Error(`places.txt: ${r.status}`);
  return readPlaces(await r.text());
}
