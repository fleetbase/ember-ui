import Component from '@glimmer/component';
import { action, get } from '@ember/object';
import { schedule } from '@ember/runloop';
import { pinOf } from '../../utils/table-state';

/** How far "Wider" and "Narrower" change a column, and how narrow it can get. */
export const RESIZE_STEP = 40;
export const MIN_COLUMN_WIDTH = 60;

/**
 * A column header's menu (F6): sort, pin left or right, unpin, fit, widen or
 * narrow, move and hide. Rendered by `Table::Th` when the table has
 * `@columnMenu`; every change goes through the table (`changeColumn`,
 * `sortBy`), which hands it to `@onColumnChange` to keep.
 *
 * @argument {Object} column
 * @argument {TableComponent} table
 */
export default class TableColumnMenuComponent extends Component {
    triggerNode = null;

    /** Read through `get`, so a pin set on a plain column object updates the menu. */
    get pin() {
        // eslint-disable-next-line ember/no-get
        return pinOf({ sticky: get(this.args.column, 'sticky') });
    }

    get canSort() {
        return Boolean(this.args.column?.sortable);
    }

    get canResize() {
        return this.args.column?.resizable !== false;
    }

    get canMove() {
        return Boolean(this.args.table?.canMoveColumns);
    }

    // Only read when the menu can move columns, which takes a table.
    get position() {
        return this.args.table.visibleColumns.indexOf(this.args.column);
    }

    get isFirst() {
        return this.position <= 0;
    }

    get isLast() {
        return this.position === -1 || this.position === this.args.table.visibleColumns.length - 1;
    }

    /** The column's width now: its own, else the rendered header's. */
    get currentWidth() {
        const { width } = this.args.column;
        if (typeof width === 'number') {
            return width;
        }

        return this.triggerNode?.closest('th')?.offsetWidth ?? 150;
    }

    @action registerTrigger(node) {
        this.triggerNode = node;
    }

    /** Focus the first item when the menu opens, for keyboard users. */
    @action handleOpen(dropdown) {
        schedule('afterRender', () => {
            document.querySelector(`#ember-basic-dropdown-content-${dropdown.uniqueId} [role="menuitem"]:not([disabled])`)?.focus();
        });
    }

    /** Up and down arrows move between the items. */
    @action handleKeydown(event) {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
            return;
        }

        event.preventDefault();
        const items = [...event.currentTarget.querySelectorAll('[role="menuitem"]:not([disabled])')];
        const index = items.indexOf(document.activeElement);
        const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
        items[(next + items.length) % items.length]?.focus();
    }

    @action perform(dropdown, command) {
        const { column, table } = this.args;

        switch (command) {
            case 'sort-asc':
                table.sortBy(column, 'asc');
                break;
            case 'sort-desc':
                table.sortBy(column, 'desc');
                break;
            case 'pin-left':
                table.changeColumn(column, { sticky: 'left' });
                break;
            case 'pin-right':
                table.changeColumn(column, { sticky: 'right' });
                break;
            case 'unpin':
                table.changeColumn(column, { sticky: false });
                break;
            case 'fit':
                table.changeColumn(column, { width: 'auto' });
                break;
            case 'wider':
                table.changeColumn(column, { width: this.currentWidth + RESIZE_STEP });
                break;
            case 'narrower':
                table.changeColumn(column, { width: Math.max(MIN_COLUMN_WIDTH, this.currentWidth - RESIZE_STEP) });
                break;
            case 'move-left':
                table.changeColumn(column, { move: -1 });
                break;
            case 'move-right':
                table.changeColumn(column, { move: 1 });
                break;
            case 'hide':
                table.changeColumn(column, { hidden: true });
                break;
        }

        dropdown.actions.close();
    }
}
