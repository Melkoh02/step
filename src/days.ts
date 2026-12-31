/* Days are kept as yyyy-mm-dd in local time, so they never move with the time zone. */
export const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

export const capital = (text: string) => text[0].toUpperCase() + text.slice(1)
export const toKey = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export function toDate(key: string) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}
export const isDay = (key: unknown): key is string => typeof key === 'string' && /^\d{4}-\d\d-\d\d$/.test(key) && toKey(toDate(key)) === key

export const today = () => toKey(new Date())
export function addDays(key: string, count: number) {
  const d = toDate(key)
  return toKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + count))
}
/** Whole days from today: negative when it has passed. */
export const daysAway = (key: string, from = today()) => Math.round((toDate(key).getTime() - toDate(from).getTime()) / 864e5)

export function sayDay(key: string, from = today()) {
  const count = daysAway(key, from)
  const d = toDate(key)
  if (count === 0) return 'Today'
  if (count === 1) return 'Tomorrow'
  if (count === -1) return 'Yesterday'
  if (count > 1 && count < 7) return capital(DAYS[d.getDay()])
  const short = `${d.getDate()} ${capital(MONTHS[d.getMonth()]).slice(0, 3)}`
  return d.getFullYear() === toDate(from).getFullYear() || Math.abs(count) < 180 ? short : `${short} ${d.getFullYear()}`
}
/** The same inside a sentence: "today", but still "1 Dec". */
export const sayWithin = (key: string, from = today()) => { const said = sayDay(key, from); return /\d/.test(said) ? said : said.toLowerCase() }
