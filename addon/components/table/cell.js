import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { pinOf } from '../../utils/table-state';

export default class TableCellComponent extends Component {
    @service tableContext;
    @tracked tableCellNode;

    get sortColumn() {
        const column = this.args.column ?? {};
        const sortParam = column.sortParam || column.valuePath;
        const sortColumns = this.tableContext.table?.sortColumns ?? [];
        return sortColumns.find((c) => c.param === sortParam);
    }

    // `Th` resolves the direction through `table.getSortColumn(param)` and passes it down; it
    // always sends a boolean, so honour a truthy one and otherwise fall back to the local
    // `sortColumns` computation. That covers a table implementing only `getSortColumn`, a table
    // populating only `sortColumns`, and body cells, which get no argument at all.
    get isAscending() {
        return this.args.isAscending || this.sortColumn?.direction === 'asc';
    }

    get isDescending() {
        return this.args.isDescending || this.sortColumn?.direction === 'desc';
    }

    @action setupComponent(tableCellNode) {
        this.tableCellNode = tableCellNode;
    }

    /**
     * Re-applies the cell's pin and width after the column changed (pinned,
     * unpinned, moved to the other side, resized). Subclasses apply them in
     * `setupTableCellNode`; this undoes the last application first.
     */
    @action refreshTableCellNode(tableCellNode) {
        const { column } = this.args;
        const pin = pinOf(column);

        // An offset worked out for the other side, or for a column no longer pinned, is stale.
        if (column && column._stickyPosition && column._stickyPosition !== pin) {
            delete column._stickyPosition;
            delete column._stickyOffset;
        }

        tableCellNode.classList.remove('is-sticky', 'sticky-left', 'sticky-right', 'sticky-edge', 'at-natural-position');
        tableCellNode.style.removeProperty('left');
        tableCellNode.style.removeProperty('right');
        tableCellNode.style.removeProperty('z-index');

        // A resizable header keeps the `position: sticky` its resizer gave it.
        if (!tableCellNode.querySelector(':scope > .resizer')) {
            tableCellNode.style.removeProperty('position');
            tableCellNode.style.removeProperty('top');
        }

        this.setupTableCellNode(tableCellNode);
    }

    @action triggerSort(event) {
        const { column } = this.args;
        if (column && column.sortable) {
            this.tableContext.table.handleSort(column, event);
        }
    }
}
