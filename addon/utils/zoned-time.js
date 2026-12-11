/**
 * Dates in the time zone a user picked, rather than the browser's.
 *
 * Calendars read a Date's local fields. To show an instant in another zone we
 * hand them a "wall-clock" Date: one whose local fields are the time on a
 * clock in that zone (`toWallClock`). What a calendar gives back (a drop, a
 * clicked slot) is a wall-clock Date too; `fromWallClock` turns it into the
 * instant it means. Both follow the zone's daylight-saving rules at that date.
 *
 * Every conversion names its zone, so none depends on the browser's default
 * time zone or on `Intl`'s idea of it.
 */

const PARTS_CACHE = new Map();

function partsFormat(timeZone) {
    let format = PARTS_CACHE.get(timeZone);
    if (!format) {
        format = new Intl.DateTimeFormat('en-US', {
            timeZone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });
        PARTS_CACHE.set(timeZone, format);
    }
    return format;
}

function asDate(value) {
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The browser's own time zone: the one its clock (`Date`) runs in. `Intl`
 * names it; where `Intl` disagrees with the clock (some embedded browsers
 * report UTC on a +08:00 clock), the clock's whole-hour offset as an
 * `Etc/GMT` zone instead.
 */
export function browserTimezone(now = new Date()) {
    const named = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const clock = -now.getTimezoneOffset();
    if (zoneOffsetMinutes(named, now) === clock || clock % 60 !== 0) {
        return named;
    }
    // Etc/GMT zones count the other way: +08:00 is Etc/GMT-8.
    const hours = clock / 60;
    return hours === 0 ? 'Etc/UTC' : `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}`;
}

/** Whether `timeZone` is a zone `Intl` knows. */
export function isValidTimezone(timeZone) {
    if (!timeZone || typeof timeZone !== 'string') {
        return false;
    }
    try {
        partsFormat(timeZone);
        return true;
    } catch {
        return false;
    }
}

/**
 * The time zone a user sees dates in: the one they picked in the account
 * menu, else their profile's, else the browser's.
 *
 * @param {Object} currentUser The current-user service
 * @returns {String} An IANA zone, e.g. 'Asia/Singapore'
 */
export function userTimezone(currentUser) {
    const picked = currentUser?.getOption?.('timezone');
    if (isValidTimezone(picked)) {
        return picked;
    }
    const profile = currentUser?.timezone;
    return isValidTimezone(profile) ? profile : browserTimezone();
}

/**
 * The time on a clock in `timeZone` at an instant.
 *
 * @returns {{year: Number, month: Number, day: Number, hour: Number, minute: Number, second: Number}|null}
 */
export function wallClockParts(instant, timeZone) {
    const date = asDate(instant);
    if (!date || !isValidTimezone(timeZone)) {
        return null;
    }
    const parts = {};
    for (const { type, value } of partsFormat(timeZone).formatToParts(date)) {
        parts[type] = value;
    }
    return { year: +parts.year, month: +parts.month, day: +parts.day, hour: +parts.hour % 24, minute: +parts.minute, second: +parts.second };
}

/**
 * Minutes `timeZone` is ahead of UTC at an instant (+480 for Singapore, -300
 * for New York in winter).
 */
export function zoneOffsetMinutes(timeZone, instant = new Date()) {
    const date = asDate(instant);
    const parts = wallClockParts(date, timeZone);
    if (!parts) {
        return 0;
    }
    const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return Math.round((wall - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** An offset in minutes as '+08:00', '-05:00' or '+05:45'. */
export function offsetString(minutes) {
    const sign = minutes < 0 ? '-' : '+';
    const abs = Math.abs(minutes);
    const pad = (n) => String(n).padStart(2, '0');
    return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/**
 * A Date whose local fields are the time on a clock in `timeZone` at
 * `instant`: what a calendar should be given. Without a known zone, the
 * instant as it is.
 */
export function toWallClock(instant, timeZone) {
    const date = asDate(instant);
    const parts = date && wallClockParts(date, timeZone);
    if (!parts) {
        return date;
    }
    return new Date(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

/**
 * The instant a wall-clock Date (its local fields) means in `timeZone`: what a
 * calendar's dates are turned back into. Without a known zone, the Date as it is.
 */
export function fromWallClock(wallClock, timeZone) {
    const date = asDate(wallClock);
    if (!date || !isValidTimezone(timeZone)) {
        return date;
    }
    const wall = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds());
    // The zone's offset at the wall time itself, found from a first guess; the second pass
    // settles a guess that fell on the other side of a daylight-saving change.
    let instant = wall - zoneOffsetMinutes(timeZone, new Date(wall)) * 60000;
    instant = wall - zoneOffsetMinutes(timeZone, new Date(instant)) * 60000;
    return new Date(instant);
}

/** A Date's local fields as a floating ISO string, '2026-05-04T09:30:00', with no zone. */
export function floatingString(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Whether `Intl`'s default zone is the one the browser's clock runs in. Where
 * it is not (`browserTimezone`), a library that formats Dates with `Intl`'s
 * default reads them in the wrong zone.
 */
export function intlMatchesClock(now = new Date()) {
    return browserTimezone(now) === Intl.DateTimeFormat().resolvedOptions().timeZone;
}
