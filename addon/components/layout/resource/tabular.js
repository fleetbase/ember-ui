import Component from '@glimmer/component';
import { tracked, cached } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action, get, set, setProperties } from '@ember/object';
import { isNone } from '@ember/utils';
import { getOwner } from '@ember/application';
import lookupResourceView, { mergeHeaderButtons } from '../../../utils/resource-view';
import getUrlParam from '../../../utils/get-url-param';
import { shellState } from '../../../services/shell';
import { taskbarState } from '../../../utils/taskbar';
import TableFilters, { declaredQueryParams } from '../../../utils/table-filters';
import { applyTableState, columnKey, emptyTableState, moveColumnState, normalizeTableState, updateColumnState } from '../../../utils/table-state';
import { defaultTableViewsAdapter } from '../../../utils/table-views';

export { columnKey };

/**
 * A resource's list page: header (title, search, filters, columns, actions)
 * over a table of `@data`.
 *
 * In the canvas layout (or with `@layout="canvas"`) it also has, per F5, F6
 * and C2: a filter bar with chips, an add-filter popover and an AND/OR
 * builder; saved views; a column header menu (sort, pin, resize, move, hide);
 * row density; and loading, error and no-results states. Column state and
 * views are kept per table under `@persistKey` (default `@registry`). The
 * classic layout renders as before.
 *
 * On the canvas the list claims its window's frame; `@claimWindow={{false}}`
 * leaves the frame to a page that draws its own around the list (the system
 * admin's panel, J4).
 */
export default class LayoutResourceTabularComponent extends Component {
    @service filters;
    @tracked table;

    /**
     * What the column picker set, by column key. Applied over the columns on
     * every recompute rather than kept on the column objects, which a
     * controller getter may rebuild. (Classic layout.)
     */
    @tracked columnVisibility = {};

    /** Columns, pins, widths, order and density. (Canvas layout.) */
    @tracked tableState = emptyTableState();

    /** Bumped on every route change, so filters read from the URL are read again. */
    @tracked urlRevision = 0;

    constructor() {
        super(...arguments);

        if (this.isCanvas && this.persistKey && this.viewsAdapter) {
            this.tableState = normalizeTableState(this.viewsAdapter.loadState(this.persistKey));
        }

        this._routeHandler = () => this.urlRevision++;
        // Kept to stop listening: a split pane's instance is destroyed before its components, so it cannot be looked up again then.
        this._listenedRouter = this.activeRouter;
        this._listenedRouter.on('routeDidChange', this._routeHandler);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this._listenedRouter.off('routeDidChange', this._routeHandler);
    }

    get resourceView() {
        return lookupResourceView(getOwner(this));
    }

    get activeRouter() {
        const owner = getOwner(this);
        return owner.lookup('service:hostRouter') ?? owner.lookup('service:router');
    }

    get events() {
        return getOwner(this).lookup('service:events');
    }

    get isCanvas() {
        return (this.args.layout ?? shellState.layout) === 'canvas';
    }

    /** Where column state and views are kept. */
    get persistKey() {
        return this.args.persistKey ?? this.args.registry ?? null;
    }

    @cached get viewsAdapter() {
        return this.args.viewsAdapter ?? defaultTableViewsAdapter(getOwner(this));
    }

    get canSaveViews() {
        return Boolean(this.persistKey && this.viewsAdapter);
    }

    /**
     * What registered handlers receive as their context. `table` is a getter:
     * the table is only set up after the first render.
     */
    get viewContext() {
        const component = this;
        return {
            controller: this.args.controller,
            get table() {
                return component.table;
            },
            getSelectedRows: () => component.table?.selectedRows ?? [],
        };
    }

    /**
     * `@columns` with anything registered under `@registry` merged in, and the
     * column picker's choices (classic) or the column state (canvas) applied.
     */
    @cached get columns() {
        let columns = this.args.columns ?? [];
        const { resourceView } = this;
        const { registry } = this.args;

        if (resourceView && registry) {
            columns = resourceView.mergeSlot(registry, 'columns', columns, this.viewContext);
            columns = resourceView.mergeRowActions(registry, columns, this.viewContext);
        }

        if (this.isCanvas) {
            return applyTableState(columns, this.tableState);
        }

        const visibility = this.columnVisibility;
        for (const column of columns) {
            const key = columnKey(column);
            if (key in visibility && column.hidden !== visibility[key]) {
                column.hidden = visibility[key];
            }
        }

        return columns;
    }

    get actionButtons() {
        return mergeHeaderButtons(this.resourceView, this.args.registry, this.args.actionButtons, this.viewContext);
    }

    get bulkActions() {
        const { resourceView } = this;
        const { registry, bulkActions } = this.args;
        return resourceView && registry ? resourceView.mergeSlot(registry, 'bulk-actions', bulkActions, this.viewContext) : bulkActions;
    }

    /**
     * Whether the table hands its pagination to the canvas taskbar's pager
     * instead of paginating inside its card: in the canvas layout, while a
     * `Taskbar::Pager` is mounted, for the built-in table with pagination on.
     * `@paginationInCard={{true}}` keeps it in the card.
     */
    get paginateInTaskbar() {
        return shellState.isCanvas && taskbarState.hasPagerHost && this.args.pagination !== false && this.args.paginationInCard !== true;
    }

    /**
     * The canvas header's column chips (F6): what is pinned on each side, and
     * how many columns are hidden. Null when nothing is pinned or hidden.
     */
    get columnSummary() {
        if (!this.isCanvas) return null;

        const columns = this.columns.filter((column) => column?.label);
        const visible = columns.filter((column) => !column.hidden);
        const left = visible.filter((column) => column.sticky === 'left' || column.sticky === true).length;
        const right = visible.filter((column) => column.sticky === 'right').length;
        const hidden = columns.length - visible.length;

        if (!left && !right && !hidden) return null;

        const pinned = [left && `${left} pinned left`, right && `${right} pinned right`].filter(Boolean).join(' · ');
        return {
            pinned: pinned || null,
            columns: hidden ? `${columns.length} columns · ${hidden} hidden` : null,
        };
    }

    get checkboxSticky() {
        if (!isNone(this.args.checkboxSticky)) return this.args.checkboxSticky;

        return this.columns.some((c) => !isNone(c?.sticky) && c.sticky !== false);
    }

    // ------------------------------------------------------------------------
    // Filters (canvas)
    // ------------------------------------------------------------------------

    /** The query params the controller declares, or null without a controller. */
    @cached get declaredParams() {
        return this.args.controller ? declaredQueryParams(this.args.controller) : null;
    }

    @cached get tableFilters() {
        return new TableFilters({
            columns: () => this.columns,
            read: this.readParam,
            write: this.writeParams,
            canWrite: this.canWriteParam,
            treeParam: this.args.filterTreeParam,
        });
    }

    readParam = (key) => {
        const { controller } = this.args;
        if (controller) {
            return this.declaredParams.has(key) ? get(controller, key) : undefined;
        }

        // Passing the revision consumes it, so the URL is read again after every route change.
        return getUrlParam(key, this.urlRevision);
    };

    canWriteParam = (key) => !this.declaredParams || this.declaredParams.has(key);

    /**
     * Sets filter query params: on the controller when there is one (back to
     * page one), else by a transition on the current route.
     */
    @action writeParams(params) {
        const { controller } = this.args;

        if (this.events) {
            this.events.trackEvent('ui.filter.applied', params);
        }

        if (controller) {
            const changes = {};
            for (const [key, value] of Object.entries(params)) {
                if (this.declaredParams.has(key)) {
                    changes[key] = value;
                }
            }

            if (this.declaredParams.has('page')) {
                changes.page = 1;
            }

            setProperties(controller, changes);
            return;
        }

        const router = this.activeRouter;
        return router.transitionTo({ queryParams: params }).catch((error) => {
            if (error?.name !== 'TransitionAborted') {
                throw error;
            }
        });
    }

    /** What the table's no-results state needs (K10). */
    get noResultsFilters() {
        return {
            items: this.tableFilters.chips,
            onRemove: this.removeFilter,
            onClear: this.clearFilters,
        };
    }

    /** "No orders match these filters", from `@recordsName` or the title (K10). */
    get noResultsTitle() {
        if (this.args.noResultsTitle) return this.args.noResultsTitle;

        const records = this.args.recordsName ?? this.args.title?.toLowerCase();
        return records ? `No ${records} match these filters` : null;
    }

    @action removeFilter(id) {
        this.tableFilters.remove(id);
    }

    @action clearFilters() {
        this.tableFilters.clear();
    }

    get filterStatus() {
        const total = this.args.data?.meta?.total;
        if (isNone(total)) {
            return null;
        }

        return `${total} ${total === 1 ? (this.args.recordName ?? 'record') : (this.args.recordsName ?? 'records')}`;
    }

    // ------------------------------------------------------------------------
    // Column state (canvas)
    // ------------------------------------------------------------------------

    get density() {
        return this.tableState.density;
    }

    #saveTableState(state) {
        this.tableState = normalizeTableState(state);
        if (this.canSaveViews) {
            this.viewsAdapter.saveState(this.persistKey, this.tableState);
        }
    }

    @action toggleDensity() {
        this.#saveTableState({ ...this.tableState, density: this.density === 'compact' ? 'comfortable' : 'compact' });
    }

    /** A change from a column's header menu: `{ hidden }`, `{ sticky }`, `{ width }` or `{ move }`. */
    @action changeColumn(column, change) {
        if ('move' in change) {
            this.#saveTableState(moveColumnState(this.tableState, this.columns, column, change.move));
            return;
        }

        for (const [key, value] of Object.entries(change)) {
            set(column, key, value);
        }

        this.#saveTableState(updateColumnState(this.tableState, column, change));
    }

    @action setColumns(columns) {
        if (this.isCanvas) {
            let state = this.tableState;
            for (const column of columns) {
                state = updateColumnState(state, column, { hidden: Boolean(column.hidden) });
            }
            this.#saveTableState(state);
            return;
        }

        const visibility = { ...this.columnVisibility };
        for (const column of columns) {
            visibility[columnKey(column)] = Boolean(column.hidden);
        }
        this.columnVisibility = visibility;
    }

    // ------------------------------------------------------------------------
    // Saved views (canvas)
    // ------------------------------------------------------------------------

    get sortParam() {
        return this.args.controller?.sort ?? null;
    }

    /** The current filters, columns and sort, as a view saves them. */
    @action viewSnapshot() {
        return { filters: this.tableFilters.queryParams, table: this.tableState, sort: this.sortParam || null };
    }

    /** Applies a saved view, or with null goes back to no filters. */
    @action applyView(view) {
        if (!view) {
            this.tableFilters.clear();
            return;
        }

        this.tableState = normalizeTableState(view.table);
        applyTableState(this.columns, this.tableState, { notify: true });
        // Views are only offered when they can be saved, so there is a key and an adapter.
        this.viewsAdapter.saveState(this.persistKey, this.tableState);

        this.tableFilters.applyQueryParams(view.filters);

        const { controller } = this.args;
        if (controller && this.declaredParams.has('sort')) {
            set(controller, 'sort', view.sort ?? null);
        }
    }

    // ------------------------------------------------------------------------

    @action setupTable(table) {
        this.table = table;
        if (typeof this.args.setupTable === 'function') {
            this.args.setupTable(table);
        }
    }

    @action handleSort(sortString, sortColumns) {
        // sortString is comma-delimited format: "created_at,-order_date,status"
        // sortColumns is array format: [{ param: 'created_at', direction: 'asc' }, ...]

        if (this.args.controller && this.args.controller.sort !== undefined) {
            this.args.controller.sort = sortString;
        }

        if (typeof this.args.onSort === 'function') {
            this.args.onSort({
                sortString,
                sortColumns,
                // Legacy support for single column callbacks
                sortBy: sortColumns.length > 0 ? sortColumns[0].param : null,
                sortDirection: sortColumns.length > 0 ? sortColumns[0].direction : null,
                sortValue: sortString,
            });
        }
    }
}
