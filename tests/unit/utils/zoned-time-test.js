import { module, test } from 'qunit';
import {
    browserTimezone,
    intlMatchesClock,
    floatingString,
    fromWallClock,
    isValidTimezone,
    offsetString,
    toWallClock,
    userTimezone,
    wallClockParts,
    zoneOffsetMinutes,
} from '@fleetbase/ember-ui/utils/zoned-time';

const local = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()];

module('Unit | Utility | zoned-time', function () {
    test('an instant reads as the clock in a zone, whatever the browser is in', function (assert) {
        const instant = new Date('2026-04-06T14:30:00Z');
        assert.deepEqual(local(toWallClock(instant, 'Asia/Singapore')), [2026, 4, 6, 22, 30, 0]);
        assert.deepEqual(local(toWallClock(instant, 'America/New_York')), [2026, 4, 6, 10, 30, 0], 'daylight time');
        assert.deepEqual(local(toWallClock('2026-01-06T14:30:00Z', 'America/New_York')), [2026, 1, 6, 9, 30, 0], 'standard time');
        assert.deepEqual(local(toWallClock(instant, 'Asia/Kathmandu')), [2026, 4, 6, 20, 15, 0], 'a quarter-hour zone');
        assert.deepEqual(local(toWallClock('2026-04-06T00:00:00Z', 'UTC')), [2026, 4, 6, 0, 0, 0], 'midnight is 0, not 24');
        assert.deepEqual(wallClockParts(instant, 'Asia/Singapore'), { year: 2026, month: 4, day: 6, hour: 22, minute: 30, second: 0 });
    });

    test('a wall-clock time goes back to its instant, across daylight-saving changes', function (assert) {
        const cases = ['2026-04-06T14:30:00Z', '2026-01-06T14:30:00Z', '2026-03-08T06:59:00Z', '2026-03-08T07:00:00Z', '2026-11-01T05:30:00Z', '2026-11-01T07:30:00Z'];
        for (const iso of cases) {
            for (const zone of ['America/New_York', 'Asia/Singapore', 'Asia/Kathmandu', 'Europe/London', 'Pacific/Chatham']) {
                const instant = new Date(iso);
                assert.strictEqual(fromWallClock(toWallClock(instant, zone), zone).toISOString(), instant.toISOString(), `${iso} in ${zone}`);
            }
        }
    });

    test('an hour that happens twice reads as its first', function (assert) {
        const wall = toWallClock('2026-11-01T06:30:00Z', 'America/New_York');
        assert.deepEqual(local(wall), [2026, 11, 1, 1, 30, 0], '01:30 standard time');
        assert.strictEqual(fromWallClock(wall, 'America/New_York').toISOString(), '2026-11-01T05:30:00.000Z', '01:30 daylight time, the first');
    });

    test('offsets, in minutes and as the calendar writes them', function (assert) {
        assert.strictEqual(zoneOffsetMinutes('Asia/Singapore', new Date('2026-04-06T00:00:00Z')), 480);
        assert.strictEqual(zoneOffsetMinutes('America/New_York', new Date('2026-01-06T00:00:00Z')), -300);
        assert.strictEqual(zoneOffsetMinutes('America/New_York', new Date('2026-07-06T00:00:00Z')), -240);
        assert.strictEqual(zoneOffsetMinutes('Asia/Kathmandu', new Date('2026-07-06T00:00:00Z')), 345);
        assert.strictEqual(zoneOffsetMinutes('Nowhere/Else'), 0);
        assert.strictEqual(typeof zoneOffsetMinutes('UTC'), 'number', 'now by default');
        assert.strictEqual(offsetString(480), '+08:00');
        assert.strictEqual(offsetString(-300), '-05:00');
        assert.strictEqual(offsetString(345), '+05:45');
        assert.strictEqual(offsetString(0), '+00:00');
    });

    test('without a known zone or date, things stay as they are', function (assert) {
        const instant = new Date('2026-04-06T14:30:00Z');
        assert.strictEqual(toWallClock(instant, 'Nowhere/Else'), instant);
        assert.strictEqual(toWallClock(instant, null), instant);
        assert.strictEqual(fromWallClock(instant, undefined), instant);
        assert.strictEqual(toWallClock('nope', 'UTC'), null);
        assert.strictEqual(fromWallClock('nope', 'UTC'), null);
        assert.strictEqual(wallClockParts('nope', 'UTC'), null);
        assert.false(isValidTimezone(''));
        assert.false(isValidTimezone(42));
        assert.true(isValidTimezone('Europe/Paris'));
    });

    test('the zone a user sees: their pick, else their profile, else the browser', function (assert) {
        const user = (options, timezone) => ({ getOption: (key) => options[key], timezone });
        assert.strictEqual(userTimezone(user({ timezone: 'Europe/Paris' }, 'Asia/Singapore')), 'Europe/Paris');
        assert.strictEqual(userTimezone(user({}, 'Asia/Singapore')), 'Asia/Singapore');
        assert.strictEqual(userTimezone(user({ timezone: 'Nowhere/Else' }, 'Asia/Singapore')), 'Asia/Singapore', 'an unknown pick is passed over');
        assert.strictEqual(userTimezone(user({}, undefined)), browserTimezone());
        assert.strictEqual(userTimezone(null), browserTimezone());
        assert.strictEqual(userTimezone({ timezone: 'Asia/Singapore' }), 'Asia/Singapore', 'a user with no options');
    });

    test('a UTC clock under an Intl that names another zone is Etc/UTC, wherever the tests run', function (assert) {
        const realResolved = Intl.DateTimeFormat.prototype.resolvedOptions;
        const realOffset = Date.prototype.getTimezoneOffset;
        // Intl says Singapore (+08:00); the clock runs on UTC.
        Intl.DateTimeFormat.prototype.resolvedOptions = function () {
            return { ...realResolved.call(this), timeZone: 'Asia/Singapore' };
        };
        Date.prototype.getTimezoneOffset = () => 0;
        try {
            assert.strictEqual(browserTimezone(new Date('2026-12-23T00:00:00Z')), 'Etc/UTC');
        } finally {
            Intl.DateTimeFormat.prototype.resolvedOptions = realResolved;
            Date.prototype.getTimezoneOffset = realOffset;
        }
    });

    test("the browser's zone is the one its clock runs in, even where Intl names another", function (assert) {
        const named = Intl.DateTimeFormat().resolvedOptions().timeZone;
        assert.strictEqual(browserTimezone(), named, 'they agree here');
        assert.true(intlMatchesClock());

        const realOffset = Date.prototype.getTimezoneOffset;
        const fakeClock = (minutes) => {
            // A clock `minutes` ahead of what Intl's zone says.
            Date.prototype.getTimezoneOffset = function () {
                return -(zoneOffsetMinutes(named, this) + minutes);
            };
        };
        try {
            fakeClock(480 - zoneOffsetMinutes(named, new Date()));
            assert.strictEqual(intlMatchesClock(), zoneOffsetMinutes(named, new Date()) === 480);
            assert.strictEqual(browserTimezone(), zoneOffsetMinutes(named, new Date()) === 480 ? named : 'Etc/GMT-8');
            fakeClock(-300 - zoneOffsetMinutes(named, new Date()));
            assert.strictEqual(browserTimezone(), zoneOffsetMinutes(named, new Date()) === -300 ? named : 'Etc/GMT+5');
            fakeClock(-zoneOffsetMinutes(named, new Date()));
            assert.strictEqual(browserTimezone(), zoneOffsetMinutes(named, new Date()) === 0 ? named : 'Etc/UTC');
            // Whatever zone this browser is in, a whole-hour clock ahead of UTC that Intl does not name.
            const ahead = zoneOffsetMinutes(named, new Date()) === 540 ? 600 : 540;
            fakeClock(ahead - zoneOffsetMinutes(named, new Date()));
            assert.strictEqual(browserTimezone(), `Etc/GMT-${ahead / 60}`, 'a clock ahead of UTC is an Etc/GMT- zone');
            fakeClock(345 - zoneOffsetMinutes(named, new Date()));
            assert.strictEqual(browserTimezone(), named, 'no Etc zone for a part hour: Intl it is');
        } finally {
            Date.prototype.getTimezoneOffset = realOffset;
        }
    });

    test('a floating time is the local fields, with no zone', function (assert) {
        assert.strictEqual(floatingString(new Date(2026, 4, 4, 9, 5, 7)), '2026-05-04T09:05:07');
    });
});
