// The Christmas season: from US Thanksgiving (the fourth Thursday of November) to New Year's Eve, ending exactly as the year changes, by the calendar the clock is showing: the date
// of the time being shown (time travel works), in the time zone the digits show when one is chosen (else the device's own). Pure functions: testable in node.

/** Day of the month of the fourth Thursday of November. */
export function thanksgivingDay(year) {
  const first = new Date(year, 10, 1).getDay();            // 0 Sunday .. 6 Saturday (the weekday of a date is the same everywhere)
  return 1 + ((4 - first + 7) % 7) + 21;
}

/** The calendar date {y, m (0 to 11), d} of a moment on the wall of a time zone (the device's own when none, or a name that is not a zone). */
export function calendarIn(date, zone) {
  if (zone && typeof zone === 'string') {
    try {
      const p = {}; for (const x of new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date)) p[x.type] = Number(x.value);
      return { y: p.year, m: p.month - 1, d: p.day };
    } catch (_) { /* not a zone: the device's own */ }
  }
  return { y: date.getFullYear(), m: date.getMonth(), d: date.getDate() };
}

/** True from Thanksgiving through the last second of December 31: the season ends at the stroke of midnight that brings the new year (on the wall of `zone`, else the device's own). */
export function isChristmasSeason(date, zone) {
  const { y, m, d } = calendarIn(date, zone);
  if (m === 11) return true;
  return m === 10 && d >= thanksgivingDay(y);
}

/**
 * How brightly people have their Christmas lights on, 0 (off) .. 1 (full), from the sun's height in degrees: off in daylight, coming on as the sun gets to the horizon and full
 * by the time it is 3 degrees below it (dusk: the hour people switch them on). A dark, stormy day counts as later in the day: `cloudDark` (0 clear .. 1 black storm) lowers the
 * sun's height by up to 5 degrees, so lights come on at noon under the blackest cloud and, in a lighter overcast, a little before dusk.
 */
export function christmasLightsLevel(sunAltDeg, cloudDark = 0) {
  const alt = (Number.isFinite(sunAltDeg) ? sunAltDeg : 90) - 5 * Math.min(1, Math.max(0, Number.isFinite(cloudDark) ? cloudDark : 0));
  const t = Math.min(1, Math.max(0, (1 - alt) / 4));
  return t * t * (3 - 2 * t);
}

/** The compass bearing (degrees from north, clockwise) of Bethlehem from a place: the start of the great circle there. */
export function bethlehemBearing(lat, lon) {
  const R = Math.PI / 180, bl = 31.7054 * R, bo = 35.2024 * R, a = lat * R, dl = bo - lon * R;
  const y = Math.sin(dl) * Math.cos(bl), x = Math.cos(a) * Math.sin(bl) - Math.sin(a) * Math.cos(bl) * Math.cos(dl);
  if (Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12) return 0;
  return (Math.atan2(y, x) / R + 360) % 360;
}
