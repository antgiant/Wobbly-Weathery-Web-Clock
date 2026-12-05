// Looking at the date the moment it changes: how long until midnight on the wall of a zone, so the Christmas season ends exactly as the year changes (js/timezone.js). Run: node tests/unit/datechange.test.mjs
import { check, done } from '../lib/check.mjs';
import { installDomStub } from '../lib/dom-stub.mjs';
installDomStub({});
const { msUntilMidnight, untilDateChanges } = await import('../../js/timezone.js');
const ny = 'America/New_York', tokyo = 'Asia/Tokyo';

check('midnight is 24 hours away a moment after midnight, and a millisecond away a millisecond before it', msUntilMidnight(new Date('2027-01-01T05:00:00.000Z'), ny) === 86400000 && msUntilMidnight(new Date('2027-01-01T04:59:59.999Z'), ny) === 1);
check('it counts down in real time: ten seconds before the new year in New York is 10 000 ms; at 23:00 an hour', msUntilMidnight(new Date('2027-01-01T04:59:50.000Z'), ny) === 10000 && msUntilMidnight(new Date('2027-01-01T04:00:00.000Z'), ny) === 3600000);
check('on the wall of another zone: 23:30 UTC on Dec 31 is half an hour from midnight in London and already past it in Tokyo (15.5 hours to the next)', msUntilMidnight(new Date('2026-12-31T23:30:00Z'), 'Europe/London') === 1800000 && msUntilMidnight(new Date('2026-12-31T23:30:00Z'), tokyo) === (24 - 8.5) * 3600000);
check('the wait is capped at the longest the page would wait, and is the time to midnight when that comes first (plus a few ms to be past it)', untilDateChanges(new Date('2027-01-01T04:58:00.000Z'), 60000, ny) === 60000 && untilDateChanges(new Date('2027-01-01T04:59:30.000Z'), 60000, ny) === 30040 && untilDateChanges(new Date('2027-01-01T04:59:59.900Z'), 60000, ny) === 250);
check('looking again after the wait, midnight has just passed (the date has changed: the next midnight is a whole day off)', (() => { const t0 = new Date('2027-01-01T04:59:30.000Z'), wait = untilDateChanges(t0, 60000, ny); return msUntilMidnight(new Date(+t0 + wait), ny) > 86000000; })());
check('a name that is not a zone means the device\'s own wall clock', typeof msUntilMidnight(new Date(), 'Not/AZone') === 'number' && msUntilMidnight(new Date(), 'Not/AZone') > 0 && msUntilMidnight(new Date(), 'Not/AZone') <= 86400000);
done();
