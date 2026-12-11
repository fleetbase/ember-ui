import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { parse, parseISO, format, isValid } from 'date-fns';
import { fromWallClock, isValidTimezone, toWallClock } from '../utils/zoned-time';

/**
 * A date and a time field.
 *
 * With `@timeZone` (an IANA zone, e.g. the user's from `userTimezone`) the
 * value is an instant (a Date, or an ISO string with its offset): the fields
 * show it on a clock in that zone, and what they hand back is the instant
 * the typed time means there. Without it, the fields are the browser's.
 */
export default class DateTimeInputComponent extends Component {
    @tracked timeFormat = 'HH:mm';
    @tracked dateFormat = 'yyyy-MM-dd';
    @tracked dateTimeFormat = 'yyyy-MM-dd HH:mm';
    @tracked date;
    @tracked time;

    constructor() {
        super(...arguments);

        this.syncValue(this.args.value);
    }

    get timeZone() {
        return isValidTimezone(this.args.timeZone) ? this.args.timeZone : null;
    }

    syncValue(value) {
        const parsedValue = this.timeZone ? this.parseInstant(value) : this.parseValue(value);

        this.date = parsedValue ? format(parsedValue, this.dateFormat) : null;
        this.time = parsedValue ? format(parsedValue, this.timeFormat) : null;
    }

    /** An instant, on a clock in `@timeZone`. */
    parseInstant(value) {
        const instant = value instanceof Date ? value : typeof value === 'string' ? parseISO(value) : null;
        return instant && isValid(instant) ? toWallClock(instant, this.timeZone) : null;
    }

    parseValue(value) {
        if (value instanceof Date && isValid(value)) {
            return value;
        }

        if (typeof value === 'string') {
            const dateTimeValue = parse(value, this.dateTimeFormat, new Date());

            if (isValid(dateTimeValue)) {
                return dateTimeValue;
            }

            const isoLocalValue = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);

            if (isoLocalValue) {
                const localDateTimeValue = parse(`${isoLocalValue[1]} ${isoLocalValue[2]}`, this.dateTimeFormat, new Date());

                if (isValid(localDateTimeValue)) {
                    return localDateTimeValue;
                }
            }

            const isoValue = parseISO(value);

            if (isValid(isoValue)) {
                return isoValue;
            }
        }

        return null;
    }

    /**
     * Update component value.
     *
     * @param {*} prop
     * @param {*} { target }
     * @memberof DateTimeInputComponent
     */
    @action update(prop, { target }) {
        const { onUpdate, onChange } = this.args;
        let { dateTimeFormat, date, time } = this;
        let { value } = target;
        let dateTimeInstance;

        this[prop] = value;

        if (prop === 'time') {
            time = value;
            dateTimeInstance = date ? parse(`${date} ${time}`, dateTimeFormat, new Date()) : parse(`${time}`, this.timeFormat, new Date());
        }

        if (prop === 'date') {
            date = value;
            dateTimeInstance = time ? parse(`${date} ${time}`, dateTimeFormat, new Date()) : parse(`${date}`, this.dateFormat, new Date());
        }

        if (!dateTimeInstance || !isValid(dateTimeInstance)) {
            return;
        }

        const dateTime = format(dateTimeInstance, dateTimeFormat);
        if (this.timeZone) {
            // The typed time is on the zone's clock; hand back the instant it means.
            dateTimeInstance = fromWallClock(dateTimeInstance, this.timeZone);
        }

        if (typeof onUpdate === 'function') {
            onUpdate(dateTimeInstance, dateTime);
        }

        if (typeof onChange === 'function') {
            onChange(dateTimeInstance, dateTime);
        }
    }
}
