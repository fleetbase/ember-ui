import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { debug } from '@ember/debug';
import { htmlSafe } from '@ember/template';
import { registerDestructor, isDestroying, isDestroyed } from '@ember/destroyable';
import { chartLibrary } from '../utils/lazy-libraries';
import {
    parse,
    parseISO,
    toDate,
    isValid,
    format,
    startOfSecond,
    startOfMinute,
    startOfHour,
    startOfDay,
    startOfWeek,
    startOfMonth,
    startOfQuarter,
    startOfYear,
    addMilliseconds,
    addSeconds,
    addMinutes,
    addHours,
    addDays,
    addWeeks,
    addMonths,
    addQuarters,
    addYears,
    differenceInMilliseconds,
    differenceInSeconds,
    differenceInMinutes,
    differenceInHours,
    differenceInDays,
    differenceInWeeks,
    differenceInMonths,
    differenceInQuarters,
    differenceInYears,
    endOfSecond,
    endOfMinute,
    endOfHour,
    endOfDay,
    endOfWeek,
    endOfMonth,
    endOfQuarter,
    endOfYear,
} from 'date-fns';

export default class ChartComponent extends Component {
    @tracked chart;
    @tracked isLoading = this.args.isLoading;

    /** chart.js, downloaded when the first chart appears. */
    library = chartLibrary;

    constructor() {
        super(...arguments);
        this.library.request();
    }

    /**
     * The space the chart will take, kept while chart.js downloads: what is left of its
     * container when the options let go of the aspect ratio, else chart.js's own ratio.
     */
    get placeholderStyle() {
        const { maintainAspectRatio, aspectRatio } = this.args.options ?? {};
        if (maintainAspectRatio === false) {
            return htmlSafe('height: 100%');
        }

        const isRound = ['doughnut', 'pie', 'polarArea', 'radar'].includes(this.args.type);
        return htmlSafe(`aspect-ratio: ${Number(aspectRatio) || (isRound ? 1 : 2)}`);
    }

    @action async renderChart(ctx) {
        const options = {
            type: this.args.type,
            options: this.args.options,
            data: {
                labels: this.args.labels,
                datasets: this.args.datasets,
            },
        };

        // Every chart owns its Chart.js instance and its resize listener; without this each
        // re-render leaked one.
        registerDestructor(this, () => {
            this.chart?.destroy();
            this.chart = null;
        });

        if (typeof options.data.datasets === 'function') {
            try {
                this.isLoading = true;
                options.data.datasets = await options.data.datasets();
            } catch (err) {
                // Leave a usable value behind: falling through with `datasets` still holding the
                // FUNCTION made Chart.js throw "config.data.datasets.forEach is not a function",
                // and because that happens after an await inside a {{did-insert}} action it
                // escapes as an uncaught global error that setupOnerror cannot intercept.
                options.data.datasets = [];
                debug('Error loading Chart dataset: ' + err.message);
            } finally {
                this.isLoading = false;
            }

            // The await above yields; the component may be gone by the time we resume, and
            // building a chart against a detached canvas leaks it.
            if (isDestroying(this) || isDestroyed(this)) {
                return;
            }
        }

        this.useDateFns();
        this.chart = new this.library.library.Chart(ctx, options);
    }

    useDateFns() {
        const FORMATS = {
            datetime: 'MMM d, yyyy, h:mm:ss aaaa',
            millisecond: 'h:mm:ss.SSS aaaa',
            second: 'h:mm:ss aaaa',
            minute: 'h:mm aaaa',
            hour: 'ha',
            day: 'MMM d',
            week: 'PP',
            month: 'MMM yyyy',
            quarter: 'qqq - yyyy',
            year: 'yyyy',
        };

        this.library.library._adapters._date.override({
            _id: 'date-fns', // DEBUG

            formats: function () {
                return FORMATS;
            },

            parse: function (value, fmt) {
                if (value === null || typeof value === 'undefined') {
                    return null;
                }
                const type = typeof value;
                if (type === 'number' || value instanceof Date) {
                    value = toDate(value);
                } else if (type === 'string') {
                    if (typeof fmt === 'string') {
                        value = parse(value, fmt, new Date(), this.options);
                    } else {
                        value = parseISO(value, this.options);
                    }
                }
                return isValid(value) ? value.getTime() : null;
            },

            format: function (time, fmt) {
                return format(time, fmt, this.options);
            },

            add: function (time, amount, unit) {
                switch (unit) {
                    case 'millisecond':
                        return addMilliseconds(time, amount);
                    case 'second':
                        return addSeconds(time, amount);
                    case 'minute':
                        return addMinutes(time, amount);
                    case 'hour':
                        return addHours(time, amount);
                    case 'day':
                        return addDays(time, amount);
                    case 'week':
                        return addWeeks(time, amount);
                    case 'month':
                        return addMonths(time, amount);
                    case 'quarter':
                        return addQuarters(time, amount);
                    case 'year':
                        return addYears(time, amount);
                    default:
                        return time;
                }
            },

            diff: function (max, min, unit) {
                switch (unit) {
                    case 'millisecond':
                        return differenceInMilliseconds(max, min);
                    case 'second':
                        return differenceInSeconds(max, min);
                    case 'minute':
                        return differenceInMinutes(max, min);
                    case 'hour':
                        return differenceInHours(max, min);
                    case 'day':
                        return differenceInDays(max, min);
                    case 'week':
                        return differenceInWeeks(max, min);
                    case 'month':
                        return differenceInMonths(max, min);
                    case 'quarter':
                        return differenceInQuarters(max, min);
                    case 'year':
                        return differenceInYears(max, min);
                    default:
                        return 0;
                }
            },

            startOf: function (time, unit, weekday) {
                switch (unit) {
                    case 'second':
                        return startOfSecond(time);
                    case 'minute':
                        return startOfMinute(time);
                    case 'hour':
                        return startOfHour(time);
                    case 'day':
                        return startOfDay(time);
                    case 'week':
                        return startOfWeek(time);
                    case 'isoWeek':
                        return startOfWeek(time, { weekStartsOn: +weekday });
                    case 'month':
                        return startOfMonth(time);
                    case 'quarter':
                        return startOfQuarter(time);
                    case 'year':
                        return startOfYear(time);
                    default:
                        return time;
                }
            },

            endOf: function (time, unit) {
                switch (unit) {
                    case 'second':
                        return endOfSecond(time);
                    case 'minute':
                        return endOfMinute(time);
                    case 'hour':
                        return endOfHour(time);
                    case 'day':
                        return endOfDay(time);
                    case 'week':
                        return endOfWeek(time);
                    case 'month':
                        return endOfMonth(time);
                    case 'quarter':
                        return endOfQuarter(time);
                    case 'year':
                        return endOfYear(time);
                    default:
                        return time;
                }
            },
        });
    }
}
