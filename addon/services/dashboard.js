import Service from '@ember/service';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { task } from 'ember-concurrency';
import { action } from '@ember/object';
import { isArray } from '@ember/array';
import { next } from '@ember/runloop';

/**
 * The dashboard's period toggle (S2). `id` is what the toolbar shows and what
 * widgets read as `period`; `metric` is the same window in the metrics API's
 * vocabulary (`?period=`).
 */
export const PERIODS = [
    { id: 'today', metric: 'today' },
    { id: 'week', metric: '7d' },
    { id: 'month', metric: '30d' },
];

export const DEFAULT_PERIOD = 'today';

/**
 * Service for managing dashboards, including loading, creating, and deleting dashboards, as well as managing the current dashboard and widget states.
 * Utilizes Ember services such as `store`, `fetch`, `notifications`, and `universe` for data management and user interaction.
 *
 * @extends Service
 */
export default class DashboardService extends Service {
    @service store;
    @service fetch;
    @service notifications;
    @service universe;
    @service('universe/widget-service') widgetService;
    @service intl;

    /**
     * Tracked array of available dashboards.
     * @type {Array}
     */
    @tracked dashboards = [];

    /**
     * Tracked property representing the currently selected dashboard.
     * @type {Object}
     */
    @tracked currentDashboard;

    /**
     * Tracked boolean indicating if the dashboard is in editing mode.
     * @type {boolean}
     */
    @tracked isEditingDashboard = false;

    /**
     * Tracked boolean indicating if a widget is being added.
     * @type {boolean}
     */
    @tracked isAddingWidget = false;

    /**
     * Determines if panel should render open when no widgets are loaded in the dashboard.
     *
     * @memberof DashboardService
     */
    @tracked showPanelWhenZeroWidgets = false;

    /**
     * The window the dashboard's widgets report on: `today`, `week` or `month`.
     * Widgets get it as `@period`, and its metrics-API form as `@metricPeriod`; both are
     * empty where the toggle is not shown (the classic layout), and a widget then reports
     * on its own default window. A module service that holds its widgets' date range can
     * follow the toggle with `followPeriod`.
     *
     * @type {string}
     */
    @tracked period = DEFAULT_PERIOD;

    get metricPeriod() {
        return PERIODS.find((period) => period.id === this.period).metric;
    }

    /** Whether a dashboard has shown the period toggle. */
    isPeriodShown = false;

    /** Whether the user picked the period. Their choice carries over to every dashboard. */
    isPeriodChosen = false;

    periodFollowers = new Set();

    /**
     * Sets the period; anything that is not one of `PERIODS` is ignored.
     * @param {string} period
     */
    @action setPeriod(period) {
        if (PERIODS.some((option) => option.id === period)) {
            this.isPeriodChosen = true;
            this.period = period;
            this._announcePeriod();
        }
    }

    /**
     * A dashboard with the period toggle came on screen. It starts on its own default
     * until the user picks a period.
     * @param {string} [defaultPeriod] One of `PERIODS`' ids.
     */
    showPeriod(defaultPeriod = DEFAULT_PERIOD) {
        if (!this.isPeriodChosen) {
            this.period = PERIODS.some((option) => option.id === defaultPeriod) ? defaultPeriod : DEFAULT_PERIOD;
        }

        this.isPeriodShown = true;
        this._announcePeriod();
    }

    /**
     * The period the toggle shows, or null when no dashboard has shown one: the classic
     * layout has no toggle, and the modules' own date pickers set the range there.
     * @type {?string}
     */
    get shownPeriod() {
        return this.isPeriodShown ? this.period : null;
    }

    /**
     * Calls back with the period whenever it is set or a dashboard shows it (for the one
     * already shown, read `shownPeriod`). It may repeat the same period, so a follower that
     * reloads its widgets should skip a range it already has.
     * @param {(period: string) => void} callback
     * @returns {Function} Stops following.
     */
    followPeriod(callback) {
        this.periodFollowers.add(callback);

        return () => {
            this.periodFollowers.delete(callback);
        };
    }

    _announcePeriod() {
        this.periodFollowers.forEach((callback) => callback(this.period));
    }

    /**
     * Last options used to load dashboards. Used when a delete/reload needs to
     * preserve the current component scope.
     *
     * @memberof DashboardService
     */
    lastLoadOptions = {};

    /**
     * Task for loading dashboards from the store. It sets the current dashboard and checks if adding widget is necessary.
     * Uses drop modifier to prevent concurrent executions and race conditions.
     */
    @task({ drop: true }) *loadDashboards({ defaultDashboardId = 'dashboard', defaultDashboardName = 'Default Dashboard', extension = 'core', slot = null } = {}) {
        this.lastLoadOptions = { defaultDashboardId, defaultDashboardName, extension, slot };
        this.universe.registerDashboard(defaultDashboardId);

        const dashboards = yield this.store.query('dashboard', { limit: -1, extension });
        if (isArray(dashboards)) {
            const savedDashboards = typeof dashboards.toArray === 'function' ? dashboards.toArray() : dashboards;
            const systemDashboards = this._createSystemDashboards({ defaultDashboardId, defaultDashboardName, extension, slot });

            this.dashboards = [...systemDashboards, ...savedDashboards];

            // Set the current dashboard
            this.currentDashboard = this._getNextDashboard({ defaultDashboardId, slot });
            if (this.currentDashboard && this.currentDashboard.widgets.length === 0 && this.showPanelWhenZeroWidgets === true) {
                this.onAddingWidget(true);
            }
        }
    }

    /**
     * Task for selecting a dashboard. Handles dashboard switching and updates the current dashboard.
     * @param {Object} dashboard - The dashboard object to select.
     */
    @task *selectDashboard(dashboard) {
        if (dashboard.user_uuid === 'system') {
            this.currentDashboard = dashboard;
            yield this.fetch.post('dashboards/reset-default');
            return;
        }

        const currentDashboard = yield this.fetch.post('dashboards/switch', { dashboard_uuid: dashboard.id }, { normalizeToEmberData: true }).catch((error) => {
            this.notifications.serverError(error);
        });

        if (currentDashboard) {
            this.currentDashboard = currentDashboard;
        }
    }

    /**
     * Task for creating a new dashboard. It handles dashboard creation, success notification, and dashboard selection.
     * @param {string} name - Name of the new dashboard.
     */
    @task *createDashboard(name, attributes = {}) {
        try {
            const dashboardRecord = this.store.createRecord('dashboard', { name, is_default: true, ...attributes });
            const dashboard = yield dashboardRecord.save();

            if (dashboard) {
                this.notifications.success(this.intl.t('services.dashboard-service.create-dashboard-success-notification', { dashboardName: dashboard.name }));
                this.selectDashboard.perform(dashboard);
                this.dashboards = [...this.dashboards, dashboard];
            }
        } catch (err) {
            this.notifications.serverError(err);
        }
    }

    /**
     * Task for deleting a dashboard. Handles dashboard deletion and success notification.
     * @param {Object} dashboard - The dashboard object to delete.
     * @param {Object} [options={}] - Optional configuration options.
     */
    @task *deleteDashboard(dashboard, options = {}) {
        let destroyFailed = false;
        yield dashboard.destroyRecord().catch((error) => {
            destroyFailed = true;

            // Call the caller hook FIRST: a failure inside the notification must not swallow it.
            if (typeof options.onError === 'function') {
                options.onError(error, dashboard);
            }

            this.notifications.serverError(error);
        });

        if (destroyFailed) {
            return;
        }

        this.notifications.success(this.intl.t('services.dashboard-service.delete-dashboard-success-notification', { dashboardName: dashboard.name }));
        yield this.loadDashboards.perform(this.lastLoadOptions);
        yield this.selectDashboard.perform(this._getNextDashboard(this.lastLoadOptions));

        if (typeof options.callback === 'function') {
            options.callback(this.currentDashboard);
        }
    }

    /**
     * Task for setting the current dashboard.
     * @param {Object} dashboard - The dashboard object to set as current.
     */
    @task *setCurrentDashboard(dashboard) {
        const currentDashboard = yield this.fetch.post('dashboards/switch', { dashboard_uuid: dashboard.id }, { normalizeToEmberData: true }).catch((error) => {
            this.notifications.serverError(error);
        });

        if (currentDashboard) {
            this.currentDashboard = currentDashboard;
        }
    }

    /**
     * Action to toggle dashboard editing state.
     * @param {boolean} [state=true] - State to set for editing.
     */
    @action onChangeEdit(state = true) {
        this.isEditingDashboard = state;
    }

    /**
     * Action to toggle the state of adding a widget.
     * @param {boolean} [state=true] - State to set for adding a widget.
     */
    @action onAddingWidget(state = true) {
        this.isAddingWidget = state;
    }

    /**
     * Reset dashboards
     *
     * @memberof DashboardService
     */
    reset() {
        this.currentDashboard = null;
        this.dashboards = [];

        // Defer the store.unloadAll() pair to the next runloop tick. reset() is
        // invoked from DashboardComponent's constructor, which itself runs
        // during a render. Calling unloadAll() synchronously mutates the
        // `<RelatedCollection:dashboard-widget>.length` tracked tag that the
        // PREVIOUSLY-rendered Dashboard (if any) consumed earlier in the same
        // computation, triggering: "Assertion Failed: You attempted to update
        // <RelatedCollection:dashboard-widget>.length, but it had already been
        // used previously in the same computation." This blows up the app
        // whenever a user navigates between two routes that each mount a
        // Dashboard.
        //
        // Scheduling via next() pushes the unloads into the next runloop's
        // actions queue, after the in-flight render finishes — so the tag
        // mutation no longer conflicts with the current tracking frame.
        //
        // Widgets must be unloaded before their parent dashboard to avoid
        // orphaned-record warnings.
        next(() => {
            this.store.unloadAll('dashboard-widget');
            this.store.unloadAll('dashboard');
        });
    }

    /**
     * Dashboard namespace used for the widget selector panel.
     *
     * System dashboards use their own ID. Saved dashboards can pin a widget
     * source in options, otherwise they fall back to the current load scope.
     *
     * @readonly
     * @memberof DashboardService
     */
    get currentWidgetSourceDashboardId() {
        if (this.currentDashboard?.user_uuid === 'system') {
            return this.currentDashboard.id;
        }

        return this.currentDashboard?.options?.widget_source_dashboard_id ?? this.lastLoadOptions.defaultDashboardId ?? 'dashboard';
    }

    /**
     * Creates a default dashboard with predefined widgets.
     * @private
     * @returns {Object} The default dashboard object.
     */
    _createDefaultDashboard(defaultDashboardId = 'dashboard', defaultDashboardName = 'Default Dashboard') {
        let defaultDashboard;

        // Reuse the in-store record if it's still in a valid state. peekRecord already
        // does an identity-map lookup, so an additional peekAll().find() is redundant.
        const existingDashboard = this.store.peekRecord('dashboard', defaultDashboardId);
        if (existingDashboard && !existingDashboard.isDeleted && !existingDashboard.isDestroying && !existingDashboard.isDestroyed) {
            return existingDashboard;
        }

        // create new default dashboard
        try {
            defaultDashboard = this.store.createRecord('dashboard', {
                id: defaultDashboardId,
                uuid: defaultDashboardId,
                name: defaultDashboardName,
                is_default: false,
                user_uuid: 'system',
                widgets: this._createDefaultDashboardWidgets(defaultDashboardId),
            });
        } catch (error) {
            // Handle race condition where record was created between our peek and createRecord
            if (error.message && error.message.includes('already been used')) {
                defaultDashboard = this.store.peekRecord('dashboard', defaultDashboardId);
                if (defaultDashboard) return defaultDashboard;
            }
            // Re-throw if it's a different error
            throw error;
        }

        return defaultDashboard;
    }

    /**
     * Creates every system dashboard registered for a slot.
     * Falls back to the historical single default dashboard when no slot
     * dashboards are registered.
     *
     * @private
     * @returns {Array}
     */
    _createSystemDashboards({ defaultDashboardId = 'dashboard', defaultDashboardName = 'Default Dashboard', extension = 'core', slot = null } = {}) {
        const slotDashboards = slot && typeof this.widgetService.getDashboardsForSlot === 'function' ? this.widgetService.getDashboardsForSlot(slot) : [];

        if (!slotDashboards.length) {
            return [this._createDefaultDashboard(defaultDashboardId, defaultDashboardName)];
        }

        const hasDefaultDashboard = slotDashboards.some((dashboard) => dashboard.id === defaultDashboardId || dashboard.dashboardId === defaultDashboardId);
        const dashboards = hasDefaultDashboard
            ? slotDashboards
            : [
                  {
                      id: defaultDashboardId,
                      dashboardId: defaultDashboardId,
                      name: defaultDashboardName,
                      extension,
                      priority: 0,
                  },
                  ...slotDashboards,
              ];

        return dashboards.map((dashboard) =>
            this._createDefaultDashboard(dashboard.dashboardId ?? dashboard.id, dashboard.name ?? dashboard.defaultDashboardName ?? dashboard.dashboardId ?? dashboard.id)
        );
    }

    /**
     * Creates default widgets for the default dashboard.
     * @private
     * @returns {Array} An array of default dashboard widgets.
     */
    _createDefaultDashboardWidgets(defaultDashboardId = 'dashboard') {
        const widgets = this._orderDefaultWidgets(this.widgetService.getDefaultWidgets(defaultDashboardId));
        return widgets.map((defaultWidget) => this._buildDashboardWidget(defaultWidget));
    }

    /**
     * Put default widgets in the order the dashboard should lay them out.
     *
     * Several extensions contribute default widgets to the same dashboard, and the grid
     * auto-places them in order, so their registration order (which depends on which
     * extension boots first) used to decide the layout. A widget may declare a numeric
     * `order`: ordered widgets come first, lowest first; the rest follow in the order they
     * were registered.
     *
     * @private
     * @param {Array} widgets Default widget definitions
     * @returns {Array} The widgets, ordered
     */
    _orderDefaultWidgets(widgets) {
        const rank = (widget) => (typeof widget.order === 'number' && Number.isFinite(widget.order) ? widget.order : Infinity);

        return widgets
            .map((widget, index) => ({ widget, index, rank: rank(widget) }))
            .sort((a, b) => (a.rank === b.rank ? a.index - b.index : a.rank - b.rank))
            .map(({ widget }) => widget);
    }

    /**
     * Materialize a registry widget definition into a transient `dashboard-widget` record.
     *
     * The registry id (e.g. 'fleet-ops-kpi-earnings-widget') is a slug shared across every
     * dashboard that consumes the widget. Passing it through as the Ember Data record id
     * would collide in the identity map as soon as the widget appears on a second dashboard
     * (or is added/removed/re-added). Strip the slug and let Ember Data assign a client UUID
     * — but stash the slug under `options.widget_key` so persisted records can still be
     * resolved back to their registry definition.
     */
    _buildDashboardWidget(definition) {
        // eslint-disable-next-line no-unused-vars
        const { id: widgetKey, default: _isDefault, ...rest } = definition;
        return this.store.createRecord('dashboard-widget', {
            ...rest,
            options: { ...(rest.options ?? {}), widget_key: widgetKey },
        });
    }

    /**
     * Checks if default dashboard is already loaded.
     * @private
     * @return {Boolean}
     * @memberof DashboardService
     */
    _isDefaultDashboardLoaded(defaultDashboardId = 'dashboard') {
        return this.dashboards.some((dashboard) => dashboard && dashboard.id === defaultDashboardId);
    }

    /**
     * Checks if default dashboard is not already loaded.
     * @private
     * @return {Boolean}
     * @memberof DashboardService
     */
    _isDefaultDashboardNotLoaded(defaultDashboardId = 'dashboard') {
        return !this._isDefaultDashboardLoaded(defaultDashboardId);
    }

    /**
     * Gets the current dasbhoard or next available dashboard.
     *
     * @return {DashboardModel}
     * @memberof DashboardService
     */
    _getNextDashboard({ defaultDashboardId = 'dashboard', slot = null } = {}) {
        const configuredDefaultDashboardId =
            (slot && typeof this.widgetService.getDefaultDashboardForSlot === 'function' && this.widgetService.getDefaultDashboardForSlot(slot)) || defaultDashboardId;
        return (
            this.dashboards.find((dashboard) => dashboard.user_uuid !== 'system' && dashboard.is_default) ||
            this.dashboards.find((dashboard) => dashboard.user_uuid === 'system' && dashboard.id === configuredDefaultDashboardId) ||
            this.dashboards.find((dashboard) => dashboard.id === defaultDashboardId) ||
            this.dashboards[0]
        );
    }
}
