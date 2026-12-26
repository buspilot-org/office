import type { PatternDates } from '~/utils/patternDates'

/** The operator's day and what the pages say about a pattern's days (office#234). */
export function usePatternDays() {
  const { t, locale } = useI18n()
  const op = useOperator()
  const today = () => dateInTimeZone(new Date(), op.timezone.value)
  const day = (date: string) => formatDay(date, locale.value, today())
  /** "from 1 Apr", "until 31 Mar"; null for one that is used today or archived. */
  function daysNote(p: PatternDates): string | null {
    const use = patternUse(p, today())
    if (use === 'later') return t('patterns.from', { day: day(p.valid_from!) })
    return use === 'over' ? t('patterns.until', { day: day(lastDay(p)!) }) : null
  }
  /** "Morning loop (from 1 Apr)" */
  function nameWithDays(p: PatternDates & { name: string }): string {
    const note = daysNote(p)
    return note ? t('patterns.nameWithDays', { name: p.name, days: note }) : p.name
  }
  return { today, day, daysNote, nameWithDays }
}
