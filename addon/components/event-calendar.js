import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { scheduleOnce } from '@ember/runloop';
import { htmlSafe } from '@ember/template';
// Its few styles stay with the console's: loaded later, they would come after the styles that adjust them.
import '@event-calendar/core/index.css';
import { eventCalendarLibrary } from '../utils/lazy-libraries';
import { browserTimezone, floatingString, intlMatchesClock, isValidTimezone, offsetString, toWallClock, zoneOffsetMinutes } from '../utils/zoned-time';

/**
 * The library's own label formats (its defaults), for browsers whose `Intl` names
 * another zone than their clock runs in: there they are given as formatters in
 * the clock's zone (`clockFormats`). Ranges are formatted as ranges.
 */
const LABEL_FORMATS = {
    dayHeaderFormat: { weekday: 'short', month: 'numeric', day: 'numeric' },
    dayHeaderAriaLabelFormat: { dateStyle: 'full' },
    slotLabelFormat: { hour: 'numeric', minute: '2-digit' },
    dayCellFormat: { day: 'numeric' },
    dayPopoverFormat: { month: 'long', day: 'numeric', year: 'numeric' },
    listDayFormat: { weekday: 'long' },
    listDaySideFormat: { year: 'numeric', month: 'long', day: 'numeric' },
};
const RANGE_FORMATS = {
    titleFormat: { year: 'numeric', month: 'short', day: 'numeric' },
    eventTimeFormat: { hour: 'numeric', minute: '2-digit' },
};

/**
 * The label formats, as formatters pinned to the zone the browser's clock runs
 * in; none (the calendar's own) if this Intl cannot format in that zone.
 */
export function clockFormats(locale) {
    const timeZone = browserTimezone();
    try {
        new Intl.DateTimeFormat(locale, { timeZone });
    } catch {
        return {};
    }

    const formats = {};
    for (const [key, options] of Object.entries(LABEL_FORMATS)) {
        const intl = new Intl.DateTimeFormat(locale, { ...options, timeZone });
        formats[key] = (date) => intl.format(date);
    }
    for (const [key, options] of Object.entries(RANGE_FORMATS)) {
        const intl = new Intl.DateTimeFormat(locale, { ...options, timeZone });
        formats[key] = (start, end) => (start <= end ? intl.formatRange(start, end) : intl.formatRange(end, start));
    }
    return formats;
}

/**
 * EventCalendar component wrapping @event-calendar/core (MIT licensed).
 *
 * This is the preferred calendar component for resource-timeline views in
 * Fleetbase. It replaces the need for FullCalendar Premium plugins
 * (@fullcalendar/resource-timeline etc.) which carry a commercial license
 * incompatible with Fleetbase's dual AGPL v3 / commercial licensing model.
 *
 * @see https://github.com/vkurko/calendar
 *
 * Supported views (all MIT, no license key required):
 *   - resourceTimelineDay / resourceTimelineWeek / resourceTimelineMonth
 *   - resourceTimeGridDay / resourceTimeGridWeek
 *   - timeGridDay / timeGridWeek
 *   - dayGridMonth / dayGridWeek / dayGridDay
 *   - listDay / listWeek / listMonth / listYear
 *
 * Usage:
 * ```hbs
 * <EventCalendar
 *   @view="resourceTimelineDay"
 *   @resources={{this.calendarResources}}
 *   @events={{this.calendarEvents}}
 *   @editable={{true}}
 *   @onEventDrop={{this.handleEventDrop}}
 *   @onEventReceive={{this.handleEventReceive}}
 *   @onEventClick={{this.handleEventClick}}
 *   @onDateClick={{this.handleDateClick}}
 *   @resourceLabelContent={{this.renderResourceLabel}}
 *   @eventContent={{this.renderEventContent}}
 *   @onCalendarReady={{this.onCalendarReady}}
 *   @options={{this.extraCalendarOptions}}
 * />
 * ```
 *
 * The `@options` arg is merged last, allowing full override of any option.
 *
 * Time zones: `@timeZone` (an IANA zone, e.g. the user's from `userTimezone`)
 * is the zone the calendar shows. Give it wall-clock Dates in that zone
 * (`toWallClock` from `utils/zoned-time`) for event start/end and `@date`; it
 * places them as given, and its now line and today follow that zone, not the
 * browser's. What it hands back (a drop, a clicked slot, `dateFromPoint`) is
 * wall-clock in that zone too: `fromWallClock` turns it into the instant.
 *
 * Callback args:
 *   @onEventDrop(info)        — info.event, info.oldResource, info.newResource, info.revert
 *   @onEventReceive(info)     — info.event, info.revert (external drop)
 *   @onEventClick(info)       — info.event, info.el, info.jsEvent
 *   @onDateClick(info)        — info.date, info.resource, info.jsEvent
 *   @onEventResize(info)      — info.event, info.revert
 *   @onEventMouseEnter(info)  — info.event, info.el, info.jsEvent
 *   @onEventMouseLeave(info)  — info.event, info.el, info.jsEvent
 *   @onDatesSet(info)         — info.start, info.end, info.view
 *   @onLoading(isLoading)     — boolean
 *
 * Render hook args (no 'on' prefix — these return content descriptors):
 *   @eventContent             — function(info) returning { html } or { domNodes }
 *   @resourceLabelContent     — function(info) returning { html } or { domNodes }
 *   @dayCellContent           — function(info) returning { html } or { domNodes }
 *   @slotLabelContent         — function(info) returning { html } or { domNodes }
 */
export default class EventCalendarComponent extends Component {
    /**
     * All plugins enabled by default. Consumers can override via @plugins.
     * @type {Array}
     */
    get defaultPlugins() {
        const { ResourceTimeline, ResourceTimeGrid, TimeGrid, DayGrid, List, Interaction } = this.library.library;
        return [ResourceTimeline, ResourceTimeGrid, TimeGrid, DayGrid, List, Interaction];
    }

    /** @event-calendar/core, downloaded when the first calendar appears. */
    library = eventCalendarLibrary;

    /**
     * Reference to the DOM element the calendar is mounted on.
     * @type {HTMLElement}
     */
    /* istanbul ignore next -- setup assigns this before anything reads it */
    @tracked calendarEl = null;

    /**
     * The EventCalendar instance returned by createCalendar().
     * Exposes .setOption(name, value) and .getOption(name).
     * @type {Object}
     */
    /* istanbul ignore next -- setup assigns this before anything reads it */
    @tracked calendar = null;

    /**
     * Callback arg names that map to @event-calendar/core event options.
     * Each entry is the raw option name; the corresponding @arg is prefixed
     * with 'on' (e.g. 'eventDrop' → @onEventDrop).
     * @type {string[]}
     */
    callbackOptions = [
        'eventClick',
        'eventDrop',
        'eventResize',
        'eventReceive',
        'eventLeave',
        'eventMouseEnter',
        'eventMouseLeave',
        'dateClick',
        'datesSet',
        'loading',
        'viewDidMount',
        'eventDidMount',
        'eventWillUnmount',
        'select',
        'unselect',
    ];

    /**
     * Render hook option names. These are passed directly (no 'on' prefix)
     * because they return content descriptors, not fire-and-forget callbacks.
     * @type {string[]}
     */
    renderHooks = ['eventContent', 'resourceLabelContent', 'resourceLabelDidMount', 'dayCellContent', 'dayCellDidMount', 'slotLabelContent', 'slotLabelDidMount', 'nowIndicatorContent'];

    // -------------------------------------------------------------------------
    // Lifecycle
    // -------------------------------------------------------------------------

    constructor() {
        super(...arguments);
        this.library.request();
    }

    /** The space the calendar will take, kept while the library downloads. */
    get placeholderStyle() {
        const { height } = this.args;
        return htmlSafe(`height: ${height ? String(height).replace(/[^\w%.()+\- ]/g, '') : '100%'}`);
    }

    /**
     * Initialises the EventCalendar instance on the container element.
     * Called via {{did-insert this.setup}} in the template.
     *
     * @param {HTMLElement} el
     */
    @action setup(el) {
        this.calendarEl = el;
        const plugins = this.args.plugins ?? this.defaultPlugins;
        const options = this._buildOptions();
        this.calendar = this.library.library.createCalendar(el, plugins, options);

        if (typeof this.args.onCalendarReady === 'function') {
            this.args.onCalendarReady(this.calendar);
        }
    }

    /**
     * Responds to tracked arg changes and updates the calendar options.
     * Called via {{did-update this.update ...watchedArgs}} in the template.
     */
    @action update() {
        /* istanbul ignore if -- {{did-update}} only fires after {{did-insert this.setup}} has
           built the calendar */
        if (!this.calendar) {
            return;
        }
        scheduleOnce('afterRender', this, this._applyDynamicOptions);
    }

    /**
     * Destroys the EventCalendar instance when the component is torn down.
     * Called via {{will-destroy this.teardown}} in the template.
     */
    @action teardown() {
        /* istanbul ignore else -- teardown runs from {{will-destroy}} on the element setup built
           the calendar on */
        if (this.calendar) {
            this.library.library.destroyCalendar(this.calendar);
        }
        this.calendar = null;
        this.calendarEl = null;
    }

    // -------------------------------------------------------------------------
    // Public API helpers (callable by parent via @onCalendarReady)
    // -------------------------------------------------------------------------

    // -------------------------------------------------------------------------
    // Private helpers
    // -------------------------------------------------------------------------

    /**
     * Build the full options object passed to createCalendar().
     * @returns {Object}
     */
    _buildOptions() {
        const {
            view,
            resources,
            events,
            editable,
            selectable,
            nowIndicator,
            slotMinTime,
            slotMaxTime,
            slotDuration,
            slotLabelInterval,
            slotWidth,
            firstDay,
            height,
            headerToolbar,
            locale,
            scrollTime,
            date,
            options: extraOptions,
        } = this.args;

        const base = {
            // Where Intl misnames the clock's zone, labels in the clock's zone.
            ...(intlMatchesClock() ? {} : clockFormats(locale)),
            // The zone first: the dates after it are read in it.
            ...this._zoneOption(),
            view: view ?? 'resourceTimelineDay',
            resources: resources ?? [],
            events: this._zonedEvents(events ?? []),
            editable: editable !== false,
            // No `droppable` here: @event-calendar/core has no such option (it configures
            // external drag-and-drop through the Interaction plugin and `editable`), so the
            // argument was accepted, documented and then silently discarded.
            selectable: selectable ?? false,
            nowIndicator: nowIndicator !== false,
            slotMinTime: slotMinTime ?? '00:00:00',
            slotMaxTime: slotMaxTime ?? '24:00:00',
            firstDay: firstDay ?? 0,
            height: height ?? '100%',
            headerToolbar: headerToolbar ?? {
                start: 'prev,next today',
                center: 'title',
                end: 'resourceTimelineDay,resourceTimelineWeek',
            },
            locale: locale ?? 'en',
            scrollTime: scrollTime ?? this._scrollToNow(),
        };

        if (slotDuration !== undefined) base.slotDuration = slotDuration;
        if (slotLabelInterval !== undefined) base.slotLabelInterval = slotLabelInterval;
        if (slotWidth !== undefined) base.slotWidth = slotWidth;
        if (date !== undefined) {
            base.date = this._zonedDate(date);
        } else if (this._timeZone) {
            // Today in the zone, not the browser's.
            base.date = floatingString(toWallClock(new Date(), this._timeZone)).slice(0, 10);
        }

        // Wire up callback args (@onEventDrop → eventDrop option)
        for (const name of this.callbackOptions) {
            const argName = `on${name.charAt(0).toUpperCase()}${name.slice(1)}`;
            if (typeof this.args[argName] === 'function') {
                base[name] = this.args[argName];
            }
        }

        // Wire up render hooks (passed directly, no 'on' prefix)
        for (const hook of this.renderHooks) {
            if (typeof this.args[hook] === 'function') {
                base[hook] = this.args[hook];
            }
        }

        // Merge extra options last — allows full override of any option
        return { ...base, ...(extraOptions ?? {}) };
    }

    /**
     * Re-apply all dynamic options to the live calendar instance.
     * Batched via scheduleOnce('afterRender') to coalesce multiple arg changes.
     */
    _applyDynamicOptions() {
        /* istanbul ignore if -- the only caller is update(), which has already checked */
        if (!this.calendar) {
            return;
        }

        // The zone before the dates read in it: a zone set after them would move them.
        const zone = this._zoneOption();
        if (zone.timeZone) {
            this._setOption('timeZone', zone.timeZone);
        }

        const dynamicKeys = [
            'view',
            'resources',
            'events',
            'editable',
            'selectable',
            'slotMinTime',
            'slotMaxTime',
            'slotDuration',
            'height',
            'headerToolbar',
            'locale',
            'scrollTime',
            'nowIndicator',
            'date',
        ];

        for (const key of dynamicKeys) {
            if (this.args[key] !== undefined) {
                this._setOption(key, this._zonedArg(key, this.args[key]));
            }
        }

        // Re-wire render hooks in case they changed
        for (const hook of this.renderHooks) {
            if (typeof this.args[hook] === 'function') {
                this._setOption(hook, this.args[hook]);
            }
        }

        // Re-wire callback options in case they changed
        for (const name of this.callbackOptions) {
            const argName = `on${name.charAt(0).toUpperCase()}${name.slice(1)}`;
            if (typeof this.args[argName] === 'function') {
                this._setOption(name, this.args[argName]);
            }
        }

        // Merge any extra options override
        if (this.args.options) {
            for (const [key, value] of Object.entries(this.args.options)) {
                this._setOption(key, value);
            }
        }
    }

    // -------------------------------------------------------------------------
    // Time zone
    // -------------------------------------------------------------------------

    /** `@timeZone` when it is a zone `Intl` knows. */
    get _timeZone() {
        return isValidTimezone(this.args.timeZone) ? this.args.timeZone : null;
    }

    /**
     * The calendar's own zone: the offset `@timeZone` has now, which moves its
     * now line and today there. (The library takes offsets, not zone names; the
     * dates themselves come as wall-clock times, so daylight-saving changes
     * inside the range shift nothing.)
     */
    /**
     * Where the calendar opens: the hour before now, in its zone, so the now
     * line is in view rather than at 06:00 with now an afternoon's scroll away.
     */
    _scrollToNow(now = new Date()) {
        const wall = this._timeZone ? toWallClock(now, this._timeZone) : now;
        const hour = Math.max(0, wall.getHours() - 1);
        return `${String(hour).padStart(2, '0')}:00:00`;
    }

    _zoneOption() {
        return this._timeZone ? { timeZone: offsetString(zoneOffsetMinutes(this._timeZone)) } : {};
    }

    /**
     * A wall-clock Date as a floating time ('2026-05-04T09:30:00'), which the
     * library places as written under any zone; anything else as it is.
     */
    _zonedDate(value) {
        return this._timeZone && value instanceof Date ? floatingString(value) : value;
    }

    _zonedEvents(events) {
        if (!this._timeZone) {
            return events;
        }
        return events.map((event) => {
            if (!(event?.start instanceof Date) && !(event?.end instanceof Date)) {
                return event;
            }
            const zoned = { ...event };
            if ('start' in event) zoned.start = this._zonedDate(event.start);
            if ('end' in event) zoned.end = this._zonedDate(event.end);
            return zoned;
        });
    }

    _zonedArg(key, value) {
        if (key === 'events') return this._zonedEvents(value);
        if (key === 'date') return this._zonedDate(value);
        return value;
    }

    /**
     * Safely call calendar.setOption().
     * @param {string} key
     * @param {*}      value
     */
    _setOption(key, value) {
        /* istanbul ignore else -- every caller runs from _applyDynamicOptions, which has already
           established the calendar, and the library always exposes setOption */
        if (this.calendar && typeof this.calendar.setOption === 'function') {
            this.calendar.setOption(key, value);
        }
    }
}
