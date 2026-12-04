// Run: node tests/unit/season.mjs
import { thanksgivingDay, isChristmasSeason, christmasLightsLevel } from '../../js/season.js';
let fails = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + ' ' + x); if (!ok) fails++; };
const known = { 2023: 23, 2024: 28, 2025: 27, 2026: 26, 2027: 25, 2028: 23 };   // Thanksgiving dates
for (const [y, d] of Object.entries(known)) check(`Thanksgiving ${y} is Nov ${d}`, thanksgivingDay(+y) === d, `got ${thanksgivingDay(+y)}`);
const on = (y, m, d) => isChristmasSeason(new Date(y, m - 1, d, 12));
check('the day before Thanksgiving: off', !on(2026, 11, 25));
check('Thanksgiving itself: on', on(2026, 11, 26));
check('Dec 1: on', on(2026, 12, 1));
check('Christmas Day: on', on(2026, 12, 25));
check('Dec 26: off', !on(2026, 12, 26));
check('January: off', !on(2027, 1, 5));
check('summer: off', !on(2026, 7, 4));
check('early November: off', !on(2026, 11, 2));
// the lights on the trees: off in daylight, on at dusk, full after dark; a stormy day brings them on early
check('Christmas lights: off at noon, off with the sun 3 degrees up, half on at the horizon... and full 3 degrees below it', christmasLightsLevel(60) === 0 && christmasLightsLevel(3) === 0 && Math.abs(christmasLightsLevel(-1) - 0.5) < 0.01 && christmasLightsLevel(-3) === 1 && christmasLightsLevel(-30) === 1, `${christmasLightsLevel(1)} ${christmasLightsLevel(-1)}`);
check('Christmas lights: rising through the dusk (never going down as the sun sets)', (() => { let p = 0; for (let a = 5; a >= -8; a -= 0.5) { const l = christmasLightsLevel(a); if (l < p - 1e-12) return false; p = l; } return true; })());
check('Christmas lights: a black storm brings them on at noon, a light overcast a little before dusk, clear sky makes no difference', christmasLightsLevel(60, 1) === 0 && christmasLightsLevel(4, 1) > 0.4 && christmasLightsLevel(2, 0.5) > christmasLightsLevel(2, 0) && christmasLightsLevel(-1, 0) === christmasLightsLevel(-1));
check('Christmas lights: rubbish gives off (a missing sun is daylight), never above 1', christmasLightsLevel(NaN) === 0 && christmasLightsLevel(undefined) === 0 && christmasLightsLevel(-90, 9) === 1 && christmasLightsLevel(-10, NaN) === 1);
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
