// Run: node tests/unit/season.mjs
import { thanksgivingDay, isChristmasSeason, christmasLightsLevel, calendarIn, bethlehemBearing } from '../../js/season.js';
let fails = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + ' ' + x); if (!ok) fails++; };
const known = { 2023: 23, 2024: 28, 2025: 27, 2026: 26, 2027: 25, 2028: 23 };   // Thanksgiving dates
for (const [y, d] of Object.entries(known)) check(`Thanksgiving ${y} is Nov ${d}`, thanksgivingDay(+y) === d, `got ${thanksgivingDay(+y)}`);
const on = (y, m, d) => isChristmasSeason(new Date(y, m - 1, d, 12));
check('the day before Thanksgiving: off', !on(2026, 11, 25));
check('Thanksgiving itself: on', on(2026, 11, 26));
check('Dec 1: on', on(2026, 12, 1));
check('Christmas Day: on', on(2026, 12, 25));
check('Dec 26 to Dec 31: still on (the season runs to New Year\'s Eve)', [26, 27, 28, 29, 30, 31].every((d) => on(2026, 12, d)));
check('Jan 1: off, and every month after to the day before Thanksgiving', !on(2027, 1, 1) && [2, 3, 4, 5, 6, 7, 8, 9, 10].every((m) => !on(2027, m, 15)) && !on(2026, 11, 25));
check('January: off', !on(2027, 1, 5));
check('summer: off', !on(2026, 7, 4));
check('early November: off', !on(2026, 11, 2));
// the lights on the trees: off in daylight, on at dusk, full after dark; a stormy day brings them on early
check('Christmas lights: off at noon, off with the sun 3 degrees up, half on at the horizon... and full 3 degrees below it', christmasLightsLevel(60) === 0 && christmasLightsLevel(3) === 0 && Math.abs(christmasLightsLevel(-1) - 0.5) < 0.01 && christmasLightsLevel(-3) === 1 && christmasLightsLevel(-30) === 1, `${christmasLightsLevel(1)} ${christmasLightsLevel(-1)}`);
check('Christmas lights: rising through the dusk (never going down as the sun sets)', (() => { let p = 0; for (let a = 5; a >= -8; a -= 0.5) { const l = christmasLightsLevel(a); if (l < p - 1e-12) return false; p = l; } return true; })());
check('Christmas lights: a black storm brings them on at noon, a light overcast a little before dusk, clear sky makes no difference', christmasLightsLevel(60, 1) === 0 && christmasLightsLevel(4, 1) > 0.4 && christmasLightsLevel(2, 0.5) > christmasLightsLevel(2, 0) && christmasLightsLevel(-1, 0) === christmasLightsLevel(-1));
check('Christmas lights: rubbish gives off (a missing sun is daylight), never above 1', christmasLightsLevel(NaN) === 0 && christmasLightsLevel(undefined) === 0 && christmasLightsLevel(-90, 9) === 1 && christmasLightsLevel(-10, NaN) === 1);
// it ends exactly as the year changes: the last millisecond of Dec 31 is in, the first of Jan 1 is out, on the wall of the zone the clock shows
const ny = 'America/New_York', tokyo = 'Asia/Tokyo';
check('exactly at the new year in New York: 23:59:59.999 on Dec 31 (04:59:59.999 UTC) is in, 00:00:00.000 on Jan 1 (05:00 UTC) is out', isChristmasSeason(new Date('2027-01-01T04:59:59.999Z'), ny) && !isChristmasSeason(new Date('2027-01-01T05:00:00.000Z'), ny));
check('the same moments in Tokyo (14 hours on): Dec 31 14:59:59.999 UTC is in, 15:00 UTC (midnight in Tokyo) is out', isChristmasSeason(new Date('2026-12-31T14:59:59.999Z'), tokyo) && !isChristmasSeason(new Date('2026-12-31T15:00:00.000Z'), tokyo));
check('a clock showing Tokyo is out of the season at 23:30 UTC on Dec 31 while one showing London is still in; the start follows the zone too (Thanksgiving 2026 is Nov 26)', !isChristmasSeason(new Date('2026-12-31T23:30:00Z'), tokyo) && isChristmasSeason(new Date('2026-12-31T23:30:00Z'), 'Europe/London') && !isChristmasSeason(new Date('2026-11-26T04:30:00Z'), ny) && isChristmasSeason(new Date('2026-11-26T05:00:00Z'), ny) && isChristmasSeason(new Date('2026-11-26T04:30:00Z'), tokyo));
check('a name that is not a zone, or none, means the device\'s own calendar', (() => { const d = new Date(2026, 11, 31, 23, 59, 59, 999); return isChristmasSeason(d) && isChristmasSeason(d, 'Not/AZone') && isChristmasSeason(d, '') && !isChristmasSeason(new Date(2027, 0, 1, 0, 0, 0, 0)) && calendarIn(d).d === 31; })());
// the nativity faces Bethlehem: due-ish directions from well-known places (great-circle start bearings)
const near = (a, b, tol = 2) => Math.abs(((a - b + 540) % 360) - 180) <= tol;
check('Bethlehem from New York is north-east (about 54 degrees), from London east-south-east (about 114), from Sydney west-north-west (about 287), from Tokyo north-west (about 304)', near(bethlehemBearing(40.7, -74), 54, 3) && near(bethlehemBearing(51.5, -0.12), 114, 3) && near(bethlehemBearing(-33.87, 151.2), 287, 3) && near(bethlehemBearing(35.68, 139.7), 304, 3), [bethlehemBearing(40.7, -74), bethlehemBearing(51.5, -0.12), bethlehemBearing(-33.87, 151.2), bethlehemBearing(35.68, 139.7)].map(Math.round).join(' '));
check('Bethlehem due north, due south of it, and standing in it: sensible numbers, never NaN', near(bethlehemBearing(10, 35.2024), 0, 1) && near(bethlehemBearing(50, 35.2024), 180, 1) && Number.isFinite(bethlehemBearing(31.7054, 35.2024)));
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
