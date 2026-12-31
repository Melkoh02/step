import { addDays, DAYS, isDay, MONTHS, today, toDate, toKey } from './days'
import type { Priority } from './types'

/** Something recognised in what was typed. `raw` is how it was written. */
export type Found = { raw: string } & ({ is: 'due'; due: string } | { is: 'pri'; pri: Priority } | { is: 'tag'; tag: string })
type Make = (match: string[]) => ({ is: 'due'; due: string } | { is: 'pri'; pri: Priority } | { is: 'tag'; tag: string }) | undefined

const END = '(?=\\s|$)'
const SHORT_MONTHS = MONTHS.map((month) => month.slice(0, 3)).join('|')

/** Reads dates, tags and priority out of a task as it is typed. Anything in `ignored` stays text. */
export function readTask(typed: string, ignored: string[] = [], now = today()): { title: string; found: Found[] } {
  let text = typed
  const found: Found[] = []
  const take = (pattern: RegExp, make: Make) => {
    text = text.replace(pattern, (all: string, ...rest: string[]) => {
      const raw = all.trim().toLowerCase()
      const made = make(rest)
      if (!made || ignored.includes(raw)) return all
      if (made.is !== 'tag' && found.some((other) => other.is === made.is)) return all
      found.push({ ...made, raw })
      return ' '
    })
  }
  const dayOfYear = (day: string, month: string) => {
    const from = toDate(now)
    const index = MONTHS.findIndex((name) => name.startsWith(month.toLowerCase()))
    const at = (year: number) => `${year}-${String(index + 1).padStart(2, '0')}-${day.padStart(2, '0')}`
    const due = at(from.getFullYear()) < now ? at(from.getFullYear() + 1) : at(from.getFullYear())
    return isDay(due) ? { is: 'due' as const, due } : undefined
  }
  take(new RegExp(`(?:^|\\s)(today|tomorrow|next week)${END}`, 'i'), ([word]) => ({ is: 'due', due: addDays(now, { today: 0, tomorrow: 1 }[word.toLowerCase()] ?? 7) }))
  take(new RegExp(`(?:^|\\s)in (\\d{1,3}) (day|week)s?${END}`, 'i'), ([count, unit]) => ({ is: 'due', due: addDays(now, +count * (unit.toLowerCase() === 'week' ? 7 : 1)) }))
  take(new RegExp(`(?:^|\\s)(?:on )?(${DAYS.join('|')})${END}`, 'i'), ([name]) => ({ is: 'due', due: addDays(now, (DAYS.indexOf(name.toLowerCase()) - toDate(now).getDay() + 7) % 7 || 7) }))
  take(new RegExp(`(?:^|\\s)(?:on )?(\\d{1,2}) (${SHORT_MONTHS})[a-z]*${END}`, 'i'), ([day, month]) => dayOfYear(day, month))
  take(new RegExp(`(?:^|\\s)(?:on )?(${MONTHS.join('|')}|${SHORT_MONTHS}) (\\d{1,2})${END}`, 'i'), ([month, day]) => dayOfYear(day, month.slice(0, 3)))
  take(/(?:^|\s)(!{1,2})(?=\s|$)/, ([marks]) => ({ is: 'pri', pri: marks.length as Priority }))
  take(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu, ([tag]) => ({ is: 'tag', tag: tag.toLowerCase() }))
  return { title: text.replace(/\s+/g, ' ').trim(), found }
}

/** The lines of a pasted list, without bullets, numbers or empty boxes. */
export const readLines = (text: string) =>
  text.split(/\r?\n/).map((line) => line.replace(/^\s*(?:(?:[-*•–]|\d+[.)])\s+)?(?:\[[ x]?\]\s+)?/i, '').trim()).filter(Boolean)

export const monthOf = (key: string, offset: number) => { const d = toDate(key); return toKey(new Date(d.getFullYear(), d.getMonth() + offset, 1)) }
