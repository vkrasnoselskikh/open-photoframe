const pad = (n: number) => String(n).padStart(2, '0');

/** Местный день YYYY-MM-DD. Время съёмки хранится местным (без Z), служебное – в UTC. */
export function day(iso: string): string {
  if (!iso.endsWith('Z')) return iso.slice(0, 10);
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Местное время без часового пояса. */
export function localIso(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function addDays(dayIso: string, n: number): string {
  return new Date(Date.parse(`${dayIso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
