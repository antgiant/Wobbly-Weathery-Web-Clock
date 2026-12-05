// The Christmas season: from US Thanksgiving (the fourth Thursday of November) to Christmas Day, in the viewer's
// own calendar (the date the clock is showing, so time travel works). Pure functions: testable in node.

/** Day of the month of the fourth Thursday of November. */
export function thanksgivingDay(year) {
  const first = new Date(year, 10, 1).getDay();            // 0 Sunday .. 6 Saturday
  return 1 + ((4 - first + 7) % 7) + 21;
}

/** True from Thanksgiving through December 25 (local time of `date`). */
export function isChristmasSeason(date) {
  const m = date.getMonth(), d = date.getDate();
  if (m === 11) return d <= 25;
  return m === 10 && d >= thanksgivingDay(date.getFullYear());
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
