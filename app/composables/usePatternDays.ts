import type { CalendarDays, PatternDates } from '~/utils/patternDates'

export type DatedPattern = PatternDates & { name: string, route?: { name: unknown } | null }

/** A question names this many patterns, then how many more. */
const MAX_NAMES = 5

/** The operator's day and what the pages say about a pattern's days (office#234). */
export function usePatternDays() {
  const { t, locale } = useI18n()
  const op = useOperator()
  const text = useText()
  const today = () => dateInTimeZone(new Date(), op.timezone.value)
  const day = (date: string) => formatDay(date, locale.value, today())
  /** "from 1 Apr", "until 31 Mar" (also while it is still used); null without such a day or when archived. */
  function daysNote(p: PatternDates): string | null {
    const use = patternUse(p, today())
    if (use === 'later') return t('patterns.from', { day: day(p.valid_from!) })
    return use !== 'archived' && p.valid_until ? t('patterns.until', { day: day(lastDay(p)!) }) : null
  }
  /** "Morning loop (from 1 Apr)" */
  function nameWithDays(p: PatternDates & { name: string }): string {
    const note = daysNote(p)
    return note ? t('patterns.nameWithDays', { name: p.name, days: note }) : p.name
  }
  /**
   * What staff are asked before a calendar gets days on which patterns of its
   * trips are not used: the server widens the patterns' days to cover them, so
   * an old timetable would come back. Null: nothing to ask.
   */
  function widenQuestion(patterns: readonly DatedPattern[], calendar: CalendarDays): string | null {
    const names = patterns.flatMap((p) => {
      const w = p.archived_at ? null : widenedDays(p, calendar)
      if (!w) return []
      const days = [w.first && t('patterns.from', { day: day(w.first) }), w.last && t('patterns.until', { day: day(w.last) })].filter(Boolean).join(' ')
      return [t('patterns.nameWithDays', { name: [text(p.route?.name), p.name].filter(Boolean).join(' · '), days })]
    })
    if (names.length === 0) return null
    const list = names.slice(0, MAX_NAMES).join(locale.value === 'ja' ? '、' : ', ')
    return names.length > MAX_NAMES
      ? t('schedule.calendars.widenTextMore', { names: list, n: names.length - MAX_NAMES })
      : t('schedule.calendars.widenText', { names: list })
  }
  return { today, day, daysNote, nameWithDays, widenQuestion }
}
