import Component from '@glimmer/component';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { next } from '@ember/runloop';
import { shellState } from '../services/shell';
import { PERIODS } from '../services/dashboard';

/**
 * DashboardComponent for managing dashboards in an Ember application.
 * This component handles actions such as selecting, creating, deleting dashboards,
 * and managing widget selectors and dashboard editing states.
 *
 * `@defaultPeriod` (`today`, `week` or `month`) is the period the toggle starts on until
 * the user picks one: `month` suits a dashboard of money, `today` one of live operations.
 *
 * @extends Component
 */
export default class DashboardComponent extends Component {
    @service store;
    @service intl;
    @service notifications;
    @service modalsManager;
    @service fetch;
    @service dashboard;

    /**
     * Creates an instance of DashboardComponent.
     * @memberof DashboardComponent
     */
    // The component always receives an args object, even when the caller passes no arguments.
    constructor(
        owner,
        /* istanbul ignore next */ { defaultDashboardId = 'dashboard', defaultDashboardName = 'Default Dashboard', showPanelWhenZeroWidgets = false, extension = 'core', slot = null } = {}
    ) {
        super(...arguments);
        // reset() queues its store.unloadAll() calls onto the next runloop tick
        // to avoid mutating tracked tags from inside the current render. We
        // mirror that here for loadDashboards.perform() so both happen in the
        // same next-runloop pass IN ORDER (unloads first, then re-query),
        // not interleaved with the synchronous reset().
        this.dashboard.reset();
        next(() => {
            // Before the widgets load, so they start on the period the toggle shows.
            if (this.isCanvas) {
                this.dashboard.showPeriod(this.args.defaultPeriod);
            }
            this.dashboard.showPanelWhenZeroWidgets = showPanelWhenZeroWidgets;
            this.dashboard.loadDashboards.perform({ defaultDashboardId, defaultDashboardName, extension, slot });
        });
    }

    /**
     * True when the active dashboard is the virtual system/default record (not persisted).
     * Used to hide edit affordances since save/destroy on these records 404s on the backend.
     */
    get isSystemDashboard() {
        return this.dashboard.currentDashboard?.user_uuid === 'system';
    }

    /** Whether the page is on the canvas, where the header is a floating pill (S2). */
    get isCanvas() {
        return (this.args.layout ?? shellState.layout) === 'canvas';
    }

    /** The period toggle: Today, Week, Month. */
    get periods() {
        return PERIODS.map(({ id }) => ({ id, label: this.intl.t(`component.dashboard.period.${id}`) }));
    }

    get hasManyDashboards() {
        return (this.dashboard.dashboards?.length ?? 0) > 1;
    }

    /** The dashboard picker's items, the current one checked. */
    get dashboardItems() {
        const currentId = this.dashboard.currentDashboard?.id;
        return this.dashboard.dashboards.map((dashboard) => ({
            label: dashboard.name,
            checked: dashboard.id === currentId,
            action: () => this.selectDashboard(dashboard),
        }));
    }

    /** The ⋯ menu: a new dashboard, and deleting this one unless it is the system's. */
    get moreItems() {
        const items = [{ label: this.intl.t('component.dashboard.create-new-dashboard'), action: () => this.createDashboard() }];
        if (!this.isSystemDashboard) {
            items.push({ label: this.intl.t('component.dashboard.delete-dashboard'), action: () => this.deleteDashboard(this.dashboard.currentDashboard) });
        }
        return items;
    }

    /**
     * Customize: toggles layout editing. The system dashboard cannot be saved, so
     * there it offers to create a dashboard of one's own first.
     */
    @action customize() {
        if (this.isSystemDashboard) {
            return this.createDashboard();
        }
        this.onChangeEdit(!this.dashboard.isEditingDashboard);
    }

    /** + Widget: opens the widget panel, or, on the system dashboard, offers a dashboard of one's own. */
    @action addWidget() {
        if (this.isSystemDashboard) {
            return this.createDashboard();
        }
        this.onAddingWidget(true);
    }

    /**
     * Action to select a dashboard.
     * @param {Object} dashboard - The dashboard to be selected.
     */
    @action selectDashboard(dashboard) {
        this.dashboard.selectDashboard.perform(dashboard);
    }

    /**
     * Sets the context for the widget selector panel.
     * @param {Object} widgetSelectorContext - The context object for the widget selector.
     */
    @action setWidgetSelectorPanelContext(widgetSelectorContext) {
        this.widgetSelectorContext = widgetSelectorContext;
    }

    /**
     * Creates a new dashboard.
     * @param {Object} dashboard - The dashboard to be created.
     * @param {Object} [options={}] - Optional parameters for dashboard creation.
     */
    @action createDashboard(dashboard, options = {}) {
        this.modalsManager.show('modals/create-dashboard', {
            title: this.intl.t('component.dashboard.create-a-new-dashboard'),
            acceptButtonText: this.intl.t('component.dashboard.confirm-create-dashboard'),
            confirm: async (modal, done) => {
                modal.startLoading();

                // Get the name from the modal options
                const { name } = modal.getOptions();

                await this.dashboard.createDashboard.perform(name, {
                    extension: this.args.extension,
                    options: {
                        widget_source_dashboard_id: this.dashboard.currentWidgetSourceDashboardId,
                    },
                });
                done();
            },
            ...options,
        });
    }

    /**
     * Deletes a dashboard.
     * @param {Object} dashboard - The dashboard to be deleted.
     * @param {Object} [options={}] - Optional parameters for dashboard deletion.
     */
    // The only call site is dashboard.hbs, which passes the dashboard and nothing else.
    @action deleteDashboard(dashboard, /* istanbul ignore next */ options = {}) {
        if (this.dashboard.dashboards?.length === 1) {
            return this.notifications.error(this.intl.t('component.dashboard.you-cannot-delete-this-dashboard'));
        }

        this.modalsManager.confirm({
            title: this.intl.t('component.dashboard.are-you-sure-you-want-delete-dashboard', { dashboardName: dashboard.name }),
            confirm: async (modal, done) => {
                modal.startLoading();
                await this.dashboard.deleteDashboard.perform(dashboard);
                done();
            },
            ...options,
        });
    }

    /**
     * Action to handle the addition of a widget.
     * @param {boolean} [state=true] - The state to set for adding a widget.
     */
    // Both call sites in dashboard.hbs pass the state explicitly.
    @action onAddingWidget(/* istanbul ignore next */ state = true) {
        this.dashboard.onAddingWidget(state);
    }

    /**
     * Changes the editing state of the dashboard.
     * @param {boolean} [state=true] - The state to set for editing the dashboard.
     */
    // Both call sites in dashboard.hbs pass the state explicitly.
    @action onChangeEdit(/* istanbul ignore next */ state = true) {
        this.dashboard.onChangeEdit(state);
    }
}
