/**
 * A date formatter, made once and kept.
 *
 * Making one is the slow part: a mid-range phone takes a millisecond or two,
 * and a page with a season's dates made about a hundred while it was being
 * drawn (2026-12-25: a quarter of a second on /season2 and /schedule).
 *
 * Name the time zone. A formatter without one keeps the zone it was made in.
 */
const made = new Map<string, Intl.DateTimeFormat>();

export function dateFormat(locale: string, options: Intl.DateTimeFormatOptions & { timeZone: string }): Intl.DateTimeFormat {
  const name = locale + JSON.stringify(options);
  let format = made.get(name);
  if (!format) made.set(name, (format = new Intl.DateTimeFormat(locale, options)));
  return format;
}
