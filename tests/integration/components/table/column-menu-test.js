import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, findAll, settled, triggerKeyEvent, focus } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

function columns() {
    return [
        { label: 'Name', valuePath: 'name', sortable: true },
        { label: 'Status', valuePath: 'status', sortParam: 'state', sortable: true, width: 120 },
        { label: 'Notes', valuePath: 'notes', resizable: false },
    ];
}

const ROWS = [
    { name: 'Ada', status: 'active', notes: '' },
    { name: 'Grace', status: 'idle', notes: '' },
];

async function openMenu(label) {
    await click(`[aria-label="Options for the ${label} column"]`);
}

function commands() {
    return findAll('.next-table-column-menu [role="menuitem"]').map((item) => item.dataset.command);
}

module('Integration | Component | table/column-menu', function (hooks) {
    setupRenderingTest(hooks);

    let table;
    let changes;
    let sorts;

    hooks.beforeEach(function () {
        table = null;
        changes = [];
        sorts = [];
        this.set('columns', columns());
        this.set('rows', ROWS);
        this.set('onSetup', (instance) => (table = instance));
        this.set('onSort', (sortString) => sorts.push(sortString));
        this.set('onColumnChange', (column, change) => changes.push([column.valuePath, change]));
    });

    const WITH_HANDLER = hbs`
        <Table @columns={{this.columns}} @rows={{this.rows}} @columnMenu={{true}} @onSetup={{this.onSetup}} @onSort={{this.onSort}} @onColumnChange={{this.onColumnChange}} />
    `;
    const WITHOUT_HANDLER = hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @columnMenu={{true}} @onSetup={{this.onSetup}} @onSort={{this.onSort}} />`;

    test('the header has no menu unless the table asks for one', async function (assert) {
        await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} />`);
        assert.dom('.next-table-column-menu-trigger').doesNotExist();

        await render(WITH_HANDLER);
        assert.strictEqual(findAll('.next-table-column-menu-trigger').length, 3, 'one per column');
        assert.dom('.next-table-wrapper').hasClass('has-column-menu');
    });

    test('a sortable, unpinned, resizable column offers everything', async function (assert) {
        await render(WITH_HANDLER);
        await openMenu('Name');

        assert.dom('.next-table-column-menu [role="menu"]').hasAttribute('aria-label', 'Name column');
        assert.deepEqual(commands(), ['sort-asc', 'sort-desc', 'pin-left', 'pin-right', 'fit', 'wider', 'narrower', 'move-left', 'move-right', 'hide']);
        assert.dom('[data-command="move-left"]').isDisabled('the first column cannot move left');
        assert.dom('[data-command="move-right"]').isNotDisabled();
    });

    test('an unsortable, unresizable last column offers less', async function (assert) {
        this.set('columns', [{ label: 'Notes', valuePath: 'notes', resizable: false, sticky: 'right' }]);
        await render(WITHOUT_HANDLER);
        await openMenu('Notes');

        assert.deepEqual(commands(), ['pin-left', 'unpin', 'hide'], 'no sort, no resize, and no move without a handler to keep the order');
    });

    test('a column pinned left offers right and unpin', async function (assert) {
        this.set('columns', [{ label: 'Name', valuePath: 'name', sticky: true }]);
        await render(WITH_HANDLER);
        await openMenu('Name');

        assert.deepEqual(commands().slice(0, 2), ['pin-right', 'unpin']);
    });

    test('sorting from the menu sorts by that column only', async function (assert) {
        await render(WITH_HANDLER);

        await openMenu('Status');
        await click('[data-command="sort-desc"]');
        assert.deepEqual(sorts, ['-state']);
        assert.deepEqual(table.sortColumns, [{ param: 'state', direction: 'desc' }]);
        assert.dom('.next-table-column-menu').doesNotExist('the menu closes');

        await openMenu('Name');
        await click('[data-command="sort-asc"]');
        assert.deepEqual(sorts, ['-state', 'name']);
    });

    test('every change goes to @onColumnChange', async function (assert) {
        await render(WITH_HANDLER);

        for (const command of ['pin-left', 'pin-right', 'fit', 'wider', 'narrower', 'move-right', 'hide']) {
            await openMenu('Status');
            await click(`[data-command="${command}"]`);
        }

        assert.deepEqual(changes, [
            ['status', { sticky: 'left' }],
            ['status', { sticky: 'right' }],
            ['status', { width: 'auto' }],
            ['status', { width: 160 }],
            ['status', { width: 80 }],
            ['status', { move: 1 }],
            ['status', { hidden: true }],
        ]);

        await openMenu('Status');
        await click('[data-command="move-left"]');
        assert.deepEqual(changes.at(-1), ['status', { move: -1 }]);
    });

    test('narrowing stops at the minimum width, and a column without a width is measured', async function (assert) {
        this.set('columns', [
            { label: 'Thin', valuePath: 'name', width: 70 },
            { label: 'Free', valuePath: 'status' },
        ]);
        await render(WITH_HANDLER);

        await openMenu('Thin');
        await click('[data-command="narrower"]');
        assert.deepEqual(changes.at(-1), ['name', { width: 60 }]);

        const measured = find('th[data-column-id], thead th:nth-child(2)').offsetWidth;
        await openMenu('Free');
        await click('[data-command="wider"]');
        assert.deepEqual(changes.at(-1), ['status', { width: measured + 40 }]);
    });

    test('without @onColumnChange the column object itself changes', async function (assert) {
        await render(WITHOUT_HANDLER);
        const status = table.visibleColumns[1];

        await openMenu('Status');
        await click('[data-command="pin-left"]');

        assert.strictEqual(status.sticky, 'left');
        assert.dom('thead th:nth-child(2)').hasClass('sticky-left');
        assert.dom('tbody tr:first-child td:nth-child(2)').hasClass('is-sticky');

        await openMenu('Status');
        await click('[data-command="unpin"]');

        assert.false(status.sticky);
        assert.dom('thead th:nth-child(2)').doesNotHaveClass('is-sticky', 'unpinning undoes the pin on the cells');
        assert.dom('tbody tr:first-child td:nth-child(2)').doesNotHaveClass('is-sticky');

        await openMenu('Status');
        await click('[data-command="hide"]');
        assert.strictEqual(findAll('thead th').length, 2, 'the hidden column leaves the table');
    });

    test('arrow keys move between the items, and opening focuses the first', async function (assert) {
        await render(WITH_HANDLER);
        await openMenu('Status');
        await settled();

        const items = findAll('.next-table-column-menu [role="menuitem"]:not([disabled])');
        assert.strictEqual(document.activeElement, items[0], 'the first item has focus');

        const menu = find('.next-table-column-menu [role="menu"]');
        await triggerKeyEvent(menu, 'keydown', 'ArrowDown');
        assert.strictEqual(document.activeElement, items[1]);

        await triggerKeyEvent(menu, 'keydown', 'ArrowUp');
        await triggerKeyEvent(menu, 'keydown', 'ArrowUp');
        assert.strictEqual(document.activeElement, items.at(-1), 'it wraps around');

        await triggerKeyEvent(menu, 'keydown', 'Enter');
        assert.strictEqual(document.activeElement, items.at(-1), 'other keys do nothing');

        await focus(menu);
        await triggerKeyEvent(menu, 'keydown', 'ArrowDown');
        assert.strictEqual(document.activeElement, items[0], 'from outside the items, down goes to the first');
    });

    test('a column that is not visible is neither first nor last, and is measured as 150 wide', async function (assert) {
        this.set('gone', { label: 'Gone', valuePath: 'gone' });
        this.set('onSetup', (instance) => this.set('table', instance));

        await render(hbs`
            <Table @columns={{this.columns}} @rows={{this.rows}} @onSetup={{this.onSetup}} @onColumnChange={{this.onColumnChange}} />
            <Table::ColumnMenu @column={{this.gone}} @table={{this.table}} />
        `);

        await openMenu('Gone');
        assert.dom('[data-command="move-left"]').isDisabled();
        assert.dom('[data-command="move-right"]').isDisabled();

        await click('[data-command="wider"]');
        assert.deepEqual(changes.at(-1), ['gone', { width: 190 }], 'with no header to measure, it assumes 150');
    });

    test('without a table there is nothing to move', async function (assert) {
        this.set('orphan', { label: 'Orphan', valuePath: 'orphan' });
        await render(hbs`<Table::ColumnMenu @column={{this.orphan}} />`);
        await openMenu('Orphan');

        assert.dom('[data-command="move-left"]').doesNotExist();
    });
});
