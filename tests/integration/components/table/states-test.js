import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, findAll, settled, triggerEvent } from '@ember/test-helpers';
import { set } from '@ember/object';
import { hbs } from 'ember-cli-htmlbars';
import { eachShellTheme, setupShellTheme, setShellTheme } from '@fleetbase/ember-ui/test-support';

function columns() {
    return [
        { label: 'Name', valuePath: 'name', sticky: true },
        { label: 'Status', valuePath: 'status', sticky: 'left' },
        { label: 'Notes', valuePath: 'notes' },
        { label: 'Actions', valuePath: 'actions', sticky: 'right' },
    ];
}

const ROWS = [{ name: 'Ada', status: 'active', notes: '', actions: '' }];

module('Integration | Component | table (states and tools)', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

    let table;

    hooks.beforeEach(function () {
        table = null;
        this.set('columns', columns());
        this.set('rows', ROWS);
        this.set('onSetup', (instance) => (table = instance));
    });

    module('loading and errors', function () {
        test('while loading, placeholder rows stand in for the rows', async function (assert) {
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @selectable={{true}} @isLoading={{true}} />`);

            assert.dom('table').hasAttribute('aria-busy', 'true');
            assert.strictEqual(findAll('.next-table-loading-row').length, 6);
            assert.dom('.next-table-loading-row td').hasAttribute('colspan', '5', 'a placeholder spans the columns and the checkbox');
            assert.dom('tbody tr:not(.next-table-loading-row)').doesNotExist('no rows while loading');

            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @isLoading={{true}} @loadingRows={{2}} />`);
            assert.strictEqual(findAll('.next-table-loading-row').length, 2);

            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @isLoading={{true}} @loadingRows="nope" />`);
            assert.strictEqual(findAll('.next-table-loading-row').length, 6, 'an unusable count falls back');
        });

        test('an error replaces the rows, says what happened and offers a retry', async function (assert) {
            let retries = 0;
            this.set('retry', () => retries++);
            this.set('error', new Error('Gateway timeout'));

            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @error={{this.error}} @onRetry={{this.retry}} />`);

            assert.dom('[role="alert"].next-table-error-state').exists();
            assert.dom('.next-table-error-state .next-table-empty-state-title').hasText("Couldn't load these records");
            assert.dom('.next-table-error-state .next-table-empty-state-description').hasText('Gateway timeout');
            await click('.next-table-error-state .next-table-empty-state-action');
            assert.strictEqual(retries, 1);
        });

        test('a string error is its own message; without a message or retry there is less to show', async function (assert) {
            this.set('error', 'Offline');
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @error={{this.error}} @errorTitle="No connection" />`);
            assert.dom('.next-table-empty-state-title').hasText('No connection');
            assert.dom('.next-table-empty-state-description').hasText('Offline');
            assert.dom('.next-table-empty-state-action').doesNotExist();

            this.set('error', {});
            assert.dom('.next-table-empty-state-description').doesNotExist();

            this.set('error', true);
            assert.dom('.next-table-empty-state-description').doesNotExist();
        });
    });

    module('no results (K10)', function (hooks) {
        hooks.beforeEach(function () {
            this.set('removed', []);
            this.set('cleared', 0);
            this.set('filters', {
                items: [
                    { id: 'status', label: 'Status', operatorLabel: 'is', summary: 'Failed' },
                    { id: 'created_at', label: 'Created', operatorLabel: 'is within', summary: 'Today' },
                ],
                onRemove: (id) => this.removed.push(id),
                onClear: () => this.set('cleared', this.cleared + 1),
            });
        });

        test('it names the filters and offers to remove the last one or clear them all', async function (assert) {
            await render(hbs`<Table @columns={{this.columns}} @rows={{(array)}} @filters={{this.filters}} @emptyStateComponent="does-not-matter" />`);

            assert.dom('.next-table-no-results .next-table-empty-state-title').hasText('No records match these filters');
            assert.deepEqual(
                findAll('.next-table-no-results .fb-filter-chip').map((chip) => chip.textContent.replace(/\s+/g, ' ').trim()),
                ['Status is Failed', 'Created is within Today']
            );
            assert.dom('.next-table-no-results .next-table-empty-state-description').includesText('Removing Created');

            await click('.next-table-no-results-remove');
            await click('.next-table-no-results [aria-label="Remove Status filter"]');
            assert.deepEqual(this.removed, ['created_at', 'status']);

            await click('.next-table-no-results-clear');
            assert.strictEqual(this.cleared, 1);
        });

        test('the table context says it is filtered', async function (assert) {
            await render(hbs`
                <Table @columns={{this.columns}} @rows={{(array)}} @filters={{this.filters}}>
                    <:emptyState as |context|>
                        <p class="custom">{{if context.isFiltered "filtered" "plain"}} {{context.filters.items.length}}</p>
                    </:emptyState>
                </Table>
            `);
            assert.dom('.custom').hasText('filtered 2', 'a named block still wins and gets the filters');
        });

        test('with no filters set, the usual empty state shows', async function (assert) {
            this.set('filters', { items: [] });
            await render(hbs`<Table @columns={{this.columns}} @rows={{(array)}} @filters={{this.filters}} @noResultsTitle="x" />`);
            assert.dom('.next-table-no-results').doesNotExist();
            assert.dom('.next-table-empty-state-title').hasText('No records found');
        });

        test('without handlers its buttons do nothing', async function (assert) {
            this.set('filters', { items: [{ id: 'a', label: 'A', operatorLabel: 'is', summary: '1' }] });
            await render(hbs`<Table @columns={{this.columns}} @rows={{(array)}} @filters={{this.filters}} @noResultsTitle="Nothing here" />`);

            assert.dom('.next-table-no-results .next-table-empty-state-title').hasText('Nothing here');
            await click('.next-table-no-results-remove');
            await click('.next-table-no-results [aria-label="Remove A filter"]');
            assert.dom('.next-table-no-results').exists('nothing broke');
        });
    });

    module('density', function () {
        test('the wrapper carries the density', async function (assert) {
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} />`);
            assert.false(find('.next-table-wrapper').className.includes('fb-table-density'), 'no density class unless asked');

            this.set('density', 'compact');
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @density={{this.density}} />`);
            assert.dom('.next-table-wrapper').hasClass('fb-table-density-compact');
            assert.strictEqual(find('tbody td').offsetHeight, 30, 'compact rows are 30px');

            this.set('density', 'comfortable');
            assert.dom('.next-table-wrapper').hasClass('fb-table-density-comfortable');
            assert.strictEqual(find('tbody td').offsetHeight, 40, 'comfortable rows are 40px');
        });
    });

    module('pinned columns (F6)', function () {
        test('only the edge of each pinned block casts a shadow', async function (assert) {
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @onSetup={{this.onSetup}} />`);

            const edges = findAll('.sticky-edge').map((cell) => `${cell.tagName}:${cell.dataset.columnId}`);
            assert.deepEqual(edges.sort(), ['TD:actions', 'TD:status', 'TH:actions', 'TH:status']);
        });

        test('a sticky checkbox column is the left edge when no column is pinned left', async function (assert) {
            this.set('columns', [
                { label: 'Name', valuePath: 'name' },
                { label: 'Notes', valuePath: 'notes' },
            ]);
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @selectable={{true}} @canSelectAll={{true}} @checkboxSticky={{true}} @onSetup={{this.onSetup}} />`);

            assert.dom('thead th:first-child').hasClass('sticky-edge');
            assert.dom('tbody td:first-child').hasClass('sticky-edge');
        });

        eachShellTheme((theme) => {
            test(`the edge shadow comes from the ${theme} token`, async function (assert) {
                setShellTheme(theme);
                await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @onSetup={{this.onSetup}} />`);

                const wrapper = find('.next-table-wrapper');
                wrapper.style.width = '200px';
                wrapper.scrollLeft = 20;
                table.updateStickyShadows(wrapper);

                const expected = getComputedStyle(document.body).getPropertyValue('--fb-sticky-shadow-left').trim();
                assert.ok(expected, 'the token is set');
                assert.notStrictEqual(getComputedStyle(find('td[data-column-id="status"]')).boxShadow, 'none', 'the left edge has a shadow');
                assert.strictEqual(getComputedStyle(find('td[data-column-id="name"]')).boxShadow, 'none', 'a pinned column inside the block does not');
                assert.strictEqual(getComputedStyle(document.body).getPropertyValue('--fb-sticky-shadow-left').trim(), expected);
                assert.true(expected.includes(theme === 'dark' ? '0.6' : '0.18'));
            });
        });

        test('pinning, unpinning and moving to the other side re-lay the pinned cells', async function (assert) {
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @onSetup={{this.onSetup}} />`);

            const [name, status, notes] = table.visibleColumns;

            set(notes, 'sticky', 'left');
            await settled();
            assert.dom('td[data-column-id="notes"]').hasClass('sticky-left');
            assert.dom('td[data-column-id="notes"]').hasClass('sticky-edge', 'it is the new left edge');
            assert.dom('td[data-column-id="status"]').doesNotHaveClass('sticky-edge');

            set(status, 'sticky', 'right');
            await settled();
            assert.dom('td[data-column-id="status"]').hasClass('sticky-right', 'it moved to the other side');
            assert.dom('td[data-column-id="status"]').doesNotHaveClass('sticky-left');
            assert.strictEqual(status._stickyPosition, 'right');

            set(name, 'sticky', false);
            await settled();
            const cell = findAll('tbody td')[0];
            assert.dom(cell).doesNotHaveClass('is-sticky');
            assert.strictEqual(cell.style.position, '', 'its sticky position is gone');
            assert.strictEqual(name._stickyOffset, undefined, 'and so is its offset');

            set(notes, 'width', 220);
            await settled();
            assert.strictEqual(find('th[data-column-id="notes"]').style.width, '220px', 'a new width is applied');
        });

        test('a resizable header keeps the sticky position its resizer gave it when unpinned', async function (assert) {
            this.set('columns', [
                { label: 'Name', valuePath: 'name', sticky: true, resizable: true },
                { label: 'Notes', valuePath: 'notes' },
            ]);
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @onSetup={{this.onSetup}} />`);

            set(table.visibleColumns[0], 'sticky', false);
            await settled();
            const th = find('thead th');
            assert.dom(th).doesNotHaveClass('is-sticky');
            assert.strictEqual(th.style.position, 'sticky');
        });
    });

    module('column changes', function () {
        test('without @onColumnChange a move is left to whoever keeps the order', async function (assert) {
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @onSetup={{this.onSetup}} />`);

            const notes = table.visibleColumns[2];

            table.changeColumn(notes, { move: -1, width: 180 });
            await settled();
            assert.false('move' in notes, 'move is not a column property');
            assert.strictEqual(notes.width, 180);
        });

        test('dragging a resize handle reports the width through the column menu', async function (assert) {
            const changes = [];
            this.set('columns', [
                { label: 'Name', valuePath: 'name', resizable: true, width: 120 },
                { label: 'Notes', valuePath: 'notes' },
            ]);
            this.set('onColumnChange', (column, change) => changes.push([column.valuePath, change]));
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @columnMenu={{true}} @onColumnChange={{this.onColumnChange}} />`);

            const start = find('thead th').offsetWidth;
            await triggerEvent('thead th .resizer', 'mousedown', { clientX: 100 });
            await triggerEvent(document, 'mousemove', { clientX: 160 });
            await triggerEvent(document, 'mouseup');
            assert.strictEqual(changes.length, 1);
            assert.strictEqual(changes[0][0], 'name');
            assert.true(Number.isInteger(changes[0][1].width), 'a width in px');
            assert.true(changes[0][1].width > start, 'wider than it was');
        });

        test('without a column menu a resize changes only the header', async function (assert) {
            this.set('columns', [{ label: 'Name', valuePath: 'name', resizable: true, width: 120 }]);
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @onSetup={{this.onSetup}} />`);

            await triggerEvent('thead th .resizer', 'mousedown', { clientX: 100 });
            await triggerEvent(document, 'mousemove', { clientX: 130 });
            await triggerEvent(document, 'mouseup');
            assert.strictEqual(table.visibleColumns[0].width, 120, 'the column is not changed');
        });
    });

    module('sorting from outside', function () {
        test('a new @sortBy re-seeds the sort', async function (assert) {
            this.set('sortBy', 'name');
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @sortBy={{this.sortBy}} @onSetup={{this.onSetup}} />`);

            assert.deepEqual(table.sortColumns, [{ param: 'name', direction: 'asc' }]);

            this.set('sortBy', '-status,notes');
            assert.deepEqual(table.sortColumns, [
                { param: 'status', direction: 'desc' },
                { param: 'notes', direction: 'asc' },
            ]);

            this.set('sortBy', null);
            assert.deepEqual(table.sortColumns, []);
        });

        test('sortBy works without an onSort handler', async function (assert) {
            await render(hbs`<Table @columns={{this.columns}} @rows={{this.rows}} @onSetup={{this.onSetup}} />`);

            table.sortBy(table.visibleColumns[0], 'desc');
            assert.deepEqual(table.sortColumns, [{ param: 'name', direction: 'desc' }]);
        });
    });
});
