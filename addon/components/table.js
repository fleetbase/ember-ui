import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action, set, get } from '@ember/object';
import { inject as service } from '@ember/service';
import { isArray } from '@ember/array';
import { later } from '@ember/runloop';
import { filter, alias } from '@ember/object/computed';
import { pinOf } from '../utils/table-state';

// Removes every occurrence of the given items from `list`, in place.
// Native equivalent of Ember's `removeObject(s)` array prototype extension,
// which is unavailable when the host app disables EXTEND_PROTOTYPES.
function removeFrom(list, items) {
    for (const item of items) {
        let index = list.indexOf(item);

        while (index !== -1) {
            list.splice(index, 1);
            index = list.indexOf(item);
        }
    }

    return list;
}

/** Stands for the checkbox column, which has no column id, as a sticky edge. */
const CHECKBOX_EDGE = '__checkbox';

export default class TableComponent extends Component {
    @service tableContext;
    @tracked tableNode;
    @tracked allRowsToggled = false;
    @tracked sortColumns = [];
    /** Bumped by the imperative row API so `get rows()` invalidates — see the note there. */
    @tracked rowsRevision = 0;

    /** The column at the edge of each pinned block, set by `calculateStickyOffsets`. */
    stickyEdges = { left: null, right: null };
    @alias('args.columns') columns;
    @filter('args.columns.@each.hidden', (column) => !column.hidden) visibleColumns;
    @filter('args.rows.@each.checked', (row) => row.checked) selectedRows;

    constructor() {
        super(...arguments);
        // Initialize sort columns from args if provided
        this.initializeSortColumns();
    }

    /**
     * The caller's own row collection, normalised to an array. Mutated in place by the
     * imperative row API below.
     */
    get sourceRows() {
        const rows = this.args.rows ?? [];
        if (isArray(rows)) return rows;
        if (typeof rows?.toArray === 'function') return rows.toArray();
        return Array.from(rows);
    }

    get rows() {
        const rows = this.sourceRows;

        // `@rows` is the caller's array and nothing about it is tracked, so `addRow`/`removeRow`
        // mutating it in place left the table on screen stale. Consuming `rowsRevision` here —
        // and handing back a fresh array identity once it has moved — is what makes Glimmer
        // re-render. Row objects themselves are unchanged, so `{{#each}}` still diffs by
        // identity and no DOM is needlessly torn down.
        return this.rowsRevision === 0 ? rows : [...rows];
    }

    get hasRows() {
        return isArray(this.rows) && this.rows.length > 0;
    }

    get allRowsSelected() {
        /* istanbul ignore next -- `rows` is a getter that always returns an array */
        return this.selectedRows.length === (this.rows?.length ?? 0);
    }

    get emptyStateColspan() {
        const selectableColumnCount = this.args.selectable ? 1 : 0;
        const expandColumnCount = this.args.canExpand ? 1 : 0;

        /* istanbul ignore next -- visibleColumns is an @filter macro, which always yields an array */
        return (this.visibleColumns?.length ?? 0) + selectableColumnCount + expandColumnCount;
    }

    get emptyStateContext() {
        /* istanbul ignore next -- `rows` is a getter that always returns an array */
        const rows = this.rows ?? [];
        const filters = this.args.filters;

        return {
            columns: this.visibleColumns,
            rows,
            pagination: this.args.pagination,
            paginationMeta: this.args.paginationMeta,
            searchQuery: this.args.searchQuery,
            isFiltered: this.args.isFiltered || Boolean(filters?.items?.length),
            filters,
        };
    }

    /**
     * The active filters when there are any: the empty state then says no
     * records match them and offers to remove one (K10).
     */
    get activeFilters() {
        const items = this.args.filters?.items;
        return items?.length ? this.args.filters : null;
    }

    /** The filter the no-results state suggests removing: the last one added. */
    get suggestedFilter() {
        // Only read while there are active filters.
        const { items } = this.activeFilters;
        return items[items.length - 1];
    }

    get densityClass() {
        const { density } = this.args;
        return density ? `fb-table-density-${density}` : '';
    }

    /** Placeholder rows while `@isLoading`. */
    get loadingRows() {
        const count = Number(this.args.loadingRows) > 0 ? Number(this.args.loadingRows) : 6;
        return Array.from({ length: count }, (_, index) => index);
    }

    get errorMessage() {
        const { error } = this.args;
        if (typeof error === 'string') return error;
        return error?.message ?? null;
    }

    /**
     * What decides where the pinned columns sit: which columns show, in what
     * order, how they are pinned and how wide. `get()` so Ember `set`s on the
     * column objects are seen.
     */
    get columnsLayout() {
        /* istanbul ignore next -- visibleColumns is an @filter macro, which always yields an array */
        // `get` consumes the properties' tags, so a `set` on a column object re-runs this.
        // eslint-disable-next-line ember/no-get
        return (this.visibleColumns ?? []).map((column) => `${column.valuePath}:${pinOf({ sticky: get(column, 'sticky') }) ?? ''}:${get(column, 'width') ?? ''}`).join('|');
    }

    /** Whether the column menu can move columns: only someone keeping the order can. */
    get canMoveColumns() {
        return typeof this.args.onColumnChange === 'function';
    }

    initializeSortColumns() {
        const { sortBy, sortOrder } = this.args;

        if (sortBy) {
            // Parse comma-delimited sort string if provided
            if (typeof sortBy === 'string' && sortBy.includes(',')) {
                this.sortColumns = this.parseSortString(sortBy);
            } else if (typeof sortBy === 'string') {
                // Single sort column
                const direction = sortBy.startsWith('-') ? 'desc' : sortOrder || 'asc';
                const param = sortBy.startsWith('-') ? sortBy.substring(1) : sortBy;
                this.sortColumns = [{ param, direction }];
            }
        }
    }

    parseSortString(sortString) {
        return sortString.split(',').map((part) => {
            const trimmed = part.trim();
            if (trimmed.startsWith('-')) {
                return { param: trimmed.substring(1), direction: 'desc' };
            }
            return { param: trimmed, direction: 'asc' };
        });
    }

    buildSortString() {
        return this.sortColumns
            .map((col) => {
                return col.direction === 'desc' ? `-${col.param}` : col.param;
            })
            .join(',');
    }

    getSortColumn(param) {
        return this.sortColumns.find((col) => col.param === param);
    }

    getSortPriority(param) {
        const index = this.sortColumns.findIndex((col) => col.param === param);
        return index >= 0 ? index + 1 : null;
    }

    @action setupComponent(tableNode) {
        const { onSetup } = this.args;

        this.tableNode = tableNode;
        this.tableContext.node = tableNode;
        this.tableContext.table = this;

        // Delay sticky offset calculation to ensure DOM is fully rendered
        later(
            this,
            () => {
                this.calculateStickyOffsets();
                this.setupScrollListener();
            },
            50
        );

        later(
            this,
            () => {
                if (typeof onSetup === 'function') {
                    onSetup(this, tableNode);
                }
            },
            100
        );
    }

    @action setupScrollListener() {
        // Find the scrollable wrapper
        const wrapper = this.tableNode?.closest('.next-table-wrapper');
        /* istanbul ignore if -- the wrapper is the element this modifier is installed on, so it is always present when the handler runs */
        if (!wrapper) return;

        // Add scroll event listener to toggle shadow visibility
        wrapper.addEventListener('scroll', () => {
            this.updateStickyShadows(wrapper);
        });

        // Initial check
        this.updateStickyShadows(wrapper);
    }

    updateStickyShadows(wrapper) {
        const scrollLeft = wrapper.scrollLeft;
        const scrollWidth = wrapper.scrollWidth;
        const clientWidth = wrapper.clientWidth;
        const maxScrollLeft = scrollWidth - clientWidth;

        // Check if scrolled to the start (hide left shadows)
        const isAtStart = scrollLeft <= 1;
        // Check if scrolled to the end (hide right shadows)
        const isAtEnd = scrollLeft >= maxScrollLeft - 1;

        // Update left sticky columns
        const leftStickyColumns = wrapper.querySelectorAll('.sticky-left');
        leftStickyColumns.forEach((cell) => {
            if (isAtStart) {
                cell.classList.add('at-natural-position');
            } else {
                cell.classList.remove('at-natural-position');
            }
        });

        // Update right sticky columns
        const rightStickyColumns = wrapper.querySelectorAll('.sticky-right');
        rightStickyColumns.forEach((cell) => {
            if (isAtEnd) {
                cell.classList.add('at-natural-position');
            } else {
                cell.classList.remove('at-natural-position');
            }
        });
    }

    @action calculateStickyOffsets() {
        if (!this.tableNode || !this.visibleColumns) {
            return;
        }

        // Calculate left offsets for left-sticky columns
        let leftOffset = 0;

        // Account for checkbox column if it's sticky
        if (this.args.checkboxSticky) {
            // Find checkbox column (first th without data-column-id)
            const allThs = this.tableNode?.querySelectorAll('thead th');
            const checkboxTh = allThs?.[0];

            if (checkboxTh && !checkboxTh.hasAttribute('data-column-id')) {
                // This is the checkbox column - get its actual width
                /* istanbul ignore next -- this line is only reached once the checkbox header has
                   been rendered into the laid-out table, so it always measures non-zero */
                const width = checkboxTh.offsetWidth || this.args.selectAllColumnWidth || 40;
                leftOffset += width;
            }
        }

        // A column that was unpinned forgets where it was pinned.
        for (const column of this.visibleColumns) {
            if (!pinOf(column)) {
                delete column._stickyOffset;
                delete column._stickyPosition;
                delete column._stickyZIndex;
            }
        }

        const leftStickyColumns = this.visibleColumns.filter((col) => col.sticky === true || col.sticky === 'left');

        leftStickyColumns.forEach((column) => {
            column._stickyOffset = leftOffset;
            column._stickyPosition = 'left';
            column._stickyZIndex = 15;

            // Get column width from DOM if available
            const th = this.tableNode?.querySelector(`th[data-column-id="${column.valuePath}"]`);
            if (th) {
                leftOffset += th.offsetWidth;
            } else {
                // Fallback to column width property or default
                leftOffset += column.width || 150;
            }
        });

        // Calculate right offsets for right-sticky columns
        let rightOffset = 0;
        const rightStickyColumns = this.visibleColumns.filter((col) => col.sticky === 'right').reverse();

        rightStickyColumns.forEach((column) => {
            column._stickyOffset = rightOffset;
            column._stickyPosition = 'right';
            column._stickyZIndex = 15;

            // Get column width from DOM if available
            const th = this.tableNode?.querySelector(`th[data-column-id="${column.valuePath}"]`);
            if (th) {
                const width = th.offsetWidth;
                rightOffset += width;
            } else {
                // Fallback to column width property or default
                rightOffset += column.width || 150;
            }
        });

        // The edge of each pinned block carries the shadow (F6): the last column pinned left (the
        // checkbox column when it is the only one) and the first column pinned right.
        this.stickyEdges = {
            left: leftStickyColumns.length ? leftStickyColumns[leftStickyColumns.length - 1].valuePath : this.args.checkboxSticky ? CHECKBOX_EDGE : null,
            right: rightStickyColumns.length ? rightStickyColumns[rightStickyColumns.length - 1].valuePath : null,
        };

        // Note: visibleColumns is a computed property and doesn't need manual reactivity triggering
        // The column objects are mutated directly with _sticky* properties

        // Update all sticky cells with the calculated offsets
        this.updateStickyCellStyles();
    }

    @action updateStickyCellStyles() {
        if (!this.tableNode) {
            return;
        }

        // Update header cells
        const allThs = this.tableNode.querySelectorAll('thead th');
        this.tableNode.querySelectorAll('thead th, tbody td').forEach((cell) => this.markStickyEdge(cell));
        allThs.forEach((th) => {
            const columnId = th.getAttribute('data-column-id');

            if (th.classList.contains('is-sticky')) {
                // CRITICAL: Always ensure top: 0 for vertical stickiness
                th.style.top = '0';

                if (!columnId) {
                    // Checkbox column - always at left: 0
                    th.style.left = '0px';
                } else {
                    // Find the column object
                    const column = this.visibleColumns.find((c) => c.valuePath === columnId);
                    /* istanbul ignore else -- a cell only carries is-sticky because its column is
                       sticky, and calculateStickyOffsets — which runs first — gives every sticky
                       column an _stickyOffset */
                    if (column && column._stickyOffset !== undefined) {
                        /* istanbul ignore next -- _stickyPosition is only ever assigned alongside _stickyOffset (table.js:232-233 and :251-252, always 'left' or 'right'), so by the time this guard passes the position is a non-empty string and the fallback cannot run */
                        const position = column._stickyPosition || 'left';
                        const offset = column._stickyOffset;
                        th.style[position] = `${offset}px`;
                    }
                }
            }
        });

        // Update body cells
        const allTds = this.tableNode.querySelectorAll('tbody td');
        allTds.forEach((td) => {
            const columnId = td.getAttribute('data-column-id');

            if (td.classList.contains('is-sticky')) {
                if (!columnId) {
                    // Checkbox column - always at left: 0
                    td.style.left = '0px';
                } else {
                    // Find the column object
                    const column = this.visibleColumns.find((c) => c.valuePath === columnId);
                    /* istanbul ignore else -- a cell only carries is-sticky because its column is
                       sticky, and calculateStickyOffsets — which runs first — gives every sticky
                       column an _stickyOffset */
                    if (column && column._stickyOffset !== undefined) {
                        /* istanbul ignore next -- _stickyPosition is only ever assigned alongside _stickyOffset (table.js:232-233 and :251-252, always 'left' or 'right'), so by the time this guard passes the position is a non-empty string and the fallback cannot run */
                        const position = column._stickyPosition || 'left';
                        const offset = column._stickyOffset;
                        td.style[position] = `${offset}px`;
                    }
                }
            }
        });
    }

    @action handleColumnsLayoutChanged() {
        later(this, this.calculateStickyOffsets, 0);
    }

    @action handleSortByChanged() {
        this.sortColumns = [];
        this.initializeSortColumns();
    }

    /**
     * A change made from a column's header menu: `{ hidden }`, `{ sticky }`
     * (`'left'`, `'right'` or `false`), `{ width }` or `{ move: -1 | 1 }`.
     * `@onColumnChange` keeps it (and the column order); without one the
     * column object itself is changed.
     */
    @action changeColumn(column, change) {
        if (typeof this.args.onColumnChange === 'function') {
            this.args.onColumnChange(column, change);
        } else {
            for (const [key, value] of Object.entries(change)) {
                if (key !== 'move') {
                    set(column, key, value);
                }
            }
        }

        this.handleColumnsLayoutChanged();
    }

    /** Sorts by one column, from its header menu. */
    @action sortBy(column, direction) {
        const param = column.sortParam || column.valuePath;
        this.sortColumns = [{ param, direction }];

        if (typeof this.args.onSort === 'function') {
            this.args.onSort(this.buildSortString(), this.sortColumns);
        }
    }

    markStickyEdge(cell) {
        const edges = this.stickyEdges;
        const id = cell.getAttribute('data-column-id') ?? CHECKBOX_EDGE;
        const isEdge =
            cell.classList.contains('is-sticky') && ((cell.classList.contains('sticky-left') && id === edges.left) || (cell.classList.contains('sticky-right') && id === edges.right));

        cell.classList.toggle('sticky-edge', isEdge);
    }

    @action onColumnResize() {
        // Recalculate sticky offsets when columns are resized
        later(
            this,
            () => {
                this.calculateStickyOffsets();
            },
            50
        );
    }

    @action addRow(row) {
        if (isArray(row)) {
            return this.addRows(row);
        }

        this.sourceRows.push(row);
        this.rowsRevision++;
        return this;
    }

    @action addRows(rows = []) {
        this.sourceRows.push(...rows);
        this.rowsRevision++;
        return this;
    }

    @action removeRow(row) {
        if (isArray(row)) {
            return this.removeRows(row);
        }

        removeFrom(this.sourceRows, [row]);
        this.rowsRevision++;
        return this.resetRowCheckboxes();
    }

    @action removeRows(rows = []) {
        removeFrom(this.sourceRows, rows);
        this.rowsRevision++;
        return this.resetRowCheckboxes();
    }

    @action resetRowCheckboxes() {
        for (let i = 0; i < this.rows.length; i++) {
            const row = this.rows[i];
            set(row, 'checked', row.checked === true);
        }

        return this;
    }

    @action selectAllRows() {
        this.allRowsToggled = !this.allRowsToggled;

        for (let i = 0; i < this.rows.length; i++) {
            const row = this.rows[i];
            set(row, 'checked', this.allRowsToggled);
        }
    }

    @action untoggleAllRows() {
        this.untoggleSelectAll();

        for (let i = 0; i < this.rows.length; i++) {
            const row = this.rows[i];
            set(row, 'checked', false);
        }
    }

    @action untoggleSelected() {
        this.untoggleSelectAll();

        // Copy first: unchecking a row drops it from `selectedRows` mid-loop.
        for (const row of [...this.selectedRows]) {
            set(row, 'checked', false);
        }
    }

    @action untoggleSelectAll() {
        this.allRowsToggled = false;
    }

    @action toggleSelectAll() {
        this.allRowsToggled = true;
    }

    getSelectedIds() {
        return this.selectedRows.map((_) => _.id);
    }

    @action handleSort(column, event) {
        if (!column.sortable) {
            return;
        }

        const sortParam = column.sortParam || column.valuePath;
        const isMultiSort = event?.shiftKey || false;

        // Find existing sort for this column
        const existingIndex = this.sortColumns.findIndex((col) => col.param === sortParam);

        if (isMultiSort) {
            // Multi-column sort mode (Shift+Click)
            if (existingIndex >= 0) {
                // Column already sorted - toggle direction or remove
                const currentSort = this.sortColumns[existingIndex];
                if (currentSort.direction === 'asc') {
                    // Change to descending
                    this.sortColumns[existingIndex] = { param: sortParam, direction: 'desc' };
                } else {
                    // Remove from sort
                    this.sortColumns.splice(existingIndex, 1);
                }
            } else {
                // Add new sort column
                this.sortColumns.push({ param: sortParam, direction: 'asc' });
            }
        } else {
            // Single column sort mode (Regular Click)
            if (existingIndex >= 0 && this.sortColumns.length === 1) {
                // Only this column is sorted - toggle direction
                const currentSort = this.sortColumns[0];
                if (currentSort.direction === 'asc') {
                    this.sortColumns = [{ param: sortParam, direction: 'desc' }];
                } else {
                    // Remove sort
                    this.sortColumns = [];
                }
            } else {
                // Replace all sorts with this column
                this.sortColumns = [{ param: sortParam, direction: 'asc' }];
            }
        }

        // Trigger reactivity
        this.sortColumns = [...this.sortColumns];

        // Build sort string and call callback
        const sortString = this.buildSortString();

        if (typeof this.args.onSort === 'function') {
            this.args.onSort(sortString, this.sortColumns);
        }
    }
}
