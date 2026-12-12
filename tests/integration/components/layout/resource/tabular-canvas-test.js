import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, findAll, settled, fillIn, triggerEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import window from 'ember-window-mock';
import { setupWindowMock } from 'ember-window-mock/test-support';
import { TABLE_STATE_OPTION } from '@fleetbase/ember-ui/utils/table-views';

function paginated(rows, total = rows.length) {
    const data = [...rows];
    data.meta = { current_page: 1, last_page: 1, from: 1, to: rows.length, total };
    return data;
}

function columns() {
    return [
        { label: 'Name', valuePath: 'name', filterable: true },
        { label: 'Status', valuePath: 'status', filterable: true, filterOperators: ['not'] },
        { label: 'Notes', valuePath: 'notes' },
    ];
}

const headers = () =>
    findAll('thead th')
        .map((th) => th.textContent.trim().toLowerCase())
        .filter(Boolean);

const chipText = () => findAll('.fb-filter-bar > .fb-filter-chip').map((chip) => chip.textContent.replace(/\s+/g, ' ').trim());

module('Integration | Component | layout/resource/tabular (canvas)', function (hooks) {
    setupRenderingTest(hooks);
    setupWindowMock(hooks);

    hooks.beforeEach(function () {
        this.currentUser = this.owner.lookup('service:current-user');
        this.currentUser.options = {};
        this.set('columns', columns());
        this.set('rows', paginated([{ name: 'Ada', status: 'active', notes: '' }]));
        this.set('controller', { queryParams: ['page', 'sort', 'name', 'status', 'status_not'], page: 3, sort: null, name: null, status: null, status_not: null });
    });

    const CANVAS = hbs`
        <Layout::Resource::Tabular
            @layout="canvas"
            @title="Orders"
            @registry={{this.registry}}
            @persistKey={{this.persistKey}}
            @viewsAdapter={{this.viewsAdapter}}
            @controller={{this.controller}}
            @data={{this.rows}}
            @columns={{this.columns}}
            @recordName={{this.recordName}}
            @recordsName={{this.recordsName}}
            @filterTreeParam={{this.treeParam}}
            @isLoading={{this.isLoading}}
            @error={{this.error}}
        />
    `;

    test('the classic header has the filter picker; canvas shows the filter bar and density', async function (assert) {
        await render(hbs`<Layout::Resource::Tabular @layout="classic" @title="Orders" @data={{this.rows}} @columns={{this.columns}} />`);
        assert.dom('.fb-filter-bar').doesNotExist();
        assert.dom('.next-table-column-menu-trigger').doesNotExist();

        await render(CANVAS);
        assert.dom('.fb-filter-bar').exists('the bar is always there on the canvas (F5)');
        assert.dom('.fb-filter-bar .fb-filter-chip').doesNotExist();
        assert.dom('.fb-density-toggle').hasAttribute('aria-label', 'Row density: comfortable');
        assert.dom('.fb-table-views').doesNotExist('no views without a key');
        assert.dom('.next-table-column-menu-trigger').exists();
        assert.dom('.next-table-wrapper').hasClass('fb-table-density-comfortable');
    });

    test('checking rows shows the selection bar in the canvas header instead of the bulk menu', async function (assert) {
        const ran = [];
        this.set('bulkActions', [{ text: 'Dispatch', fn: () => ran.push('dispatch') }]);
        await render(hbs`<Layout::Resource::Tabular @layout="canvas" @title="Orders" @data={{this.rows}} @columns={{this.columns}} @bulkActions={{this.bulkActions}} />`);

        assert.dom('[data-test-selection-bar]').doesNotExist();
        await click('tbody input[type="checkbox"]');

        assert.dom('[data-test-selection-bar] .fb-selection-count').hasText('1 selected');
        assert.dom('#next-view-section-subheader [data-test-selection-bar]').exists('it sits in the header');
        await click('[data-test-selection-action]');
        assert.deepEqual(ran, ['dispatch']);

        await click('.fb-selection-clear');
        assert.dom('[data-test-selection-bar]').doesNotExist('clearing unchecks the rows');
        assert.dom('tbody input[type="checkbox"]').isNotChecked();
    });

    test('filters write to the controller and go back to page one', async function (assert) {
        const events = this.owner.lookup('service:events');
        await render(CANVAS);

        assert.dom('.fb-filter-bar [role="status"]').hasText('1 record');

        await click('.fb-filter-add');
        await click(findAll('.fb-filter-popover [role="option"]')[1]);
        await fillIn('.fb-filter-popover .fb-filter-editor-control input', 'late');
        await click('.fb-filter-popover .fb-filter-editor-apply');

        assert.strictEqual(this.controller.status, 'late');
        assert.strictEqual(this.controller.page, 1);
        assert.strictEqual(events.calls.at(-1).args[0], 'ui.filter.applied');
        assert.deepEqual(chipText(), ['Status is late']);

        await click('.fb-filter-clear');
        assert.strictEqual(this.controller.status, null);
        assert.deepEqual(chipText(), [], 'with none left the bar stays, empty');
    });

    test('only declared params are written, and page only when declared', async function (assert) {
        this.owner.unregister('service:events');
        this.set('controller', { queryParams: ['name'], name: 'Ada' });
        this.set('columns', [
            { label: 'Name', valuePath: 'name', filterable: true },
            { label: 'Status', valuePath: 'status', filterable: true },
        ]);
        await render(CANVAS);

        assert.deepEqual(chipText(), ['Name is Ada'], 'the bar opens for filters already set');
        await click('.fb-filter-clear');
        assert.strictEqual(this.controller.name, null);
        assert.false('status' in this.controller, 'an undeclared param is not written');
        assert.false('page' in this.controller);
    });

    test('the record count reads the meta total and names', async function (assert) {
        this.set('controller', { ...this.controller, status: 'x' });
        this.set('rows', paginated([], 14));
        this.set('recordsName', 'orders');
        this.set('recordName', 'order');
        await render(CANVAS);
        assert.dom('.fb-filter-bar [role="status"]').hasText('14 orders');

        this.set('rows', paginated([], 1));
        assert.dom('.fb-filter-bar [role="status"]').hasText('1 order');

        this.set('rows', paginated([], 2));
        this.set('recordsName', undefined);
        assert.dom('.fb-filter-bar [role="status"]').hasText('2 records');

        this.set('rows', []);
        assert.dom('.fb-filter-bar [role="status"]').doesNotExist();
    });

    test('no results names the filters and can clear them (K10)', async function (assert) {
        this.set('controller', { ...this.controller, status: 'gone', name: 'Zed' });
        this.set('rows', paginated([]));
        await render(CANVAS);

        assert.dom('.next-table-no-results').exists();
        await click('.next-table-no-results-remove');
        assert.strictEqual(this.controller.status, null, 'the suggestion removes the last filter');
        assert.strictEqual(this.controller.name, 'Zed');

        await click('.next-table-no-results-clear');
        assert.strictEqual(this.controller.status, null);
        assert.strictEqual(this.controller.name, null);
    });

    test('the no-results title names the records', async function (assert) {
        this.set('controller', { ...this.controller, status: 'gone' });
        this.set('rows', paginated([]));
        await render(CANVAS);
        assert.dom('.next-table-no-results .next-table-empty-state-title').hasText('No orders match these filters', 'from the title');

        this.set('recordsName', 'jobs');
        assert.dom('.next-table-no-results .next-table-empty-state-title').hasText('No jobs match these filters', 'from @recordsName');

        await render(hbs`<Layout::Resource::Tabular @layout="canvas" @controller={{this.controller}} @data={{this.rows}} @columns={{this.columns}} @noResultsTitle="Nothing to see" />`);
        assert.dom('.next-table-no-results .next-table-empty-state-title').hasText('Nothing to see', '@noResultsTitle wins');

        await render(hbs`<Layout::Resource::Tabular @layout="canvas" @controller={{this.controller}} @data={{this.rows}} @columns={{this.columns}} />`);
        assert.dom('.next-table-no-results .next-table-empty-state-title').hasText('No records match these filters', 'the table’s default without either');
    });

    test('removing a filter from the no-results chips removes that one', async function (assert) {
        this.set('controller', { ...this.controller, status: 'gone', name: 'Zed' });
        this.set('rows', paginated([]));
        await render(CANVAS);

        await click('.next-table-no-results [aria-label="Remove Name filter"]');
        assert.strictEqual(this.controller.name, null);
        assert.strictEqual(this.controller.status, 'gone');
    });

    test('loading and error states reach the table', async function (assert) {
        this.set('isLoading', true);
        await render(CANVAS);
        assert.dom('.next-table-loading-row').exists();

        this.set('isLoading', false);
        this.set('error', 'Down');
        assert.dom('.next-table-error-state').exists();
    });

    module('without a controller', function () {
        test('filters are read from the URL and written by a transition', async function (assert) {
            const router = this.owner.lookup('service:hostRouter');
            window.location.href = 'https://example.test/orders?status=late';
            this.set('controller', undefined);
            await render(CANVAS);

            assert.deepEqual(chipText(), ['Status is late']);

            await click('.fb-filter-bar [aria-label="Remove Status filter"]');
            const transition = router.calls.filter((call) => call.method === 'transitionTo').at(-1);
            assert.strictEqual(transition.args[0].queryParams.status, null);

            window.location.href = 'https://example.test/orders';
            router.trigger('routeDidChange');
            await settled();
            assert.deepEqual(chipText(), [], 'a route change reads the URL again');
        });

        test('outside an engine it uses the router, and works without the events service', async function (assert) {
            const router = this.owner.lookup('service:router');
            const lookup = this.owner.lookup.bind(this.owner);
            this.owner.lookup = (name, options) => (name === 'service:hostRouter' || name === 'service:events' ? undefined : lookup(name, options));
            const transitions = [];
            const transitionTo = router.transitionTo;
            router.transitionTo = (...args) => {
                transitions.push(args);
                return Promise.resolve();
            };
            this.set('controller', undefined);

            try {
                await render(CANVAS);
                await click('.fb-filter-add');
                await click(findAll('.fb-filter-popover [role="option"]')[0]);
                await fillIn('.fb-filter-popover .fb-filter-editor-control input', 'x');
                await click('.fb-filter-popover .fb-filter-editor-apply');
                assert.strictEqual(transitions.at(-1)[0].queryParams.name, 'x');
            } finally {
                router.transitionTo = transitionTo;
                this.owner.lookup = lookup;
            }
        });

        test('an aborted transition is quiet; any other failure is not', async function (assert) {
            const router = this.owner.lookup('service:hostRouter');
            const handlers = [];
            router.transitionTo = () => ({ catch: (handler) => handlers.push(handler) });
            this.set('controller', undefined);
            await render(CANVAS);

            await click('.fb-filter-add');
            await click(findAll('.fb-filter-popover [role="option"]')[0]);
            await fillIn('.fb-filter-popover .fb-filter-editor-control input', 'x');
            await click('.fb-filter-popover .fb-filter-editor-apply');

            const [handler] = handlers;
            assert.strictEqual(handler(Object.assign(new Error('aborted'), { name: 'TransitionAborted' })), undefined, 'an aborted transition is swallowed');
            assert.throws(() => handler(new Error('boom')), /boom/, 'anything else is rethrown');
            let thrown = 'nothing';
            try {
                handler(null);
            } catch (error) {
                thrown = error;
            }
            assert.strictEqual(thrown, null, 'even a failure without a name');
        });
    });

    module('column state', function () {
        test('density and column changes are kept per table and come back', async function (assert) {
            this.set('registry', 'orders');
            await render(CANVAS);

            await click('.fb-density-toggle');
            assert.dom('.next-table-wrapper').hasClass('fb-table-density-compact');
            assert.dom('.fb-density-toggle').hasAttribute('aria-pressed', 'true');
            assert.strictEqual(this.currentUser.options[TABLE_STATE_OPTION].orders.density, 'compact');

            await click('[aria-label="Options for the Status column"]');
            await click('[data-command="pin-left"]');
            assert.dom(findAll('thead th').find((th) => th.textContent.trim() === 'Status')).hasClass('sticky-left');

            await click('[aria-label="Options for the Notes column"]');
            await click('[data-command="move-left"]');
            assert.deepEqual(headers(), ['name', 'notes', 'status']);

            await click('[aria-label="Options for the Name column"]');
            await click('[data-command="hide"]');

            assert.deepEqual(this.currentUser.options[TABLE_STATE_OPTION].orders, {
                columns: { status: { sticky: 'left' }, name: { hidden: true } },
                order: ['name', 'notes', 'status'],
                density: 'compact',
            });

            this.set('columns', columns());
            await render(CANVAS);
            assert.dom('.next-table-wrapper').hasClass('fb-table-density-compact', 'density came back');
            assert.deepEqual(headers(), ['notes', 'status'], 'order and hidden came back');

            await click('.fb-density-toggle');
            assert.dom('.next-table-wrapper').hasClass('fb-table-density-comfortable');
        });

        test('chips beside the title say what is pinned and hidden (F6)', async function (assert) {
            this.set('registry', 'orders');
            await render(CANVAS);
            assert.dom('[data-test-column-summary]').doesNotExist('nothing pinned or hidden');

            await click('[aria-label="Options for the Status column"]');
            await click('[data-command="pin-right"]');
            assert.dom('[data-test-column-summary="pinned"]').hasText('1 pinned right');
            assert.dom('[data-test-column-summary="columns"]').doesNotExist();

            await click('[aria-label="Options for the Name column"]');
            await click('[data-command="pin-left"]');
            assert.dom('[data-test-column-summary="pinned"]').hasText('1 pinned left · 1 pinned right');

            await click('[aria-label="Options for the Notes column"]');
            await click('[data-command="hide"]');
            assert.dom('[data-test-column-summary="columns"]').hasText('3 columns · 1 hidden');

            this.set('columns', [{ label: 'Name', valuePath: 'name', sticky: true }, { valuePath: 'raw' }]);
            this.set('registry', 'other');
            await render(CANVAS);
            assert.dom('[data-test-column-summary="pinned"]').hasText('1 pinned left', 'sticky: true pins left; unlabelled columns are not counted');

            await render(hbs`<Layout::Resource::Tabular @layout="classic" @title="Orders" @data={{this.rows}} @columns={{this.columns}} />`);
            assert.dom('[data-test-column-summary]').doesNotExist('only on the canvas');
        });

        test('a view of its own in the body (a card grid) has no column chips or density', async function (assert) {
            this.set('columns', [{ label: 'Name', valuePath: 'name', sticky: true }]);
            await render(hbs`
                <Layout::Resource::Tabular @layout="canvas" @title="Drivers" @data={{this.rows}} @columns={{this.columns}} as |data|>
                    {{#each data as |row|}}<p class="custom">{{row.name}}</p>{{/each}}
                </Layout::Resource::Tabular>
            `);

            assert.dom('p.custom').hasText('Ada');
            assert.dom('.fb-filter-bar').exists('filters still apply to it');
            assert.dom('[data-test-column-summary]').doesNotExist();
            assert.dom('.fb-density-toggle').doesNotExist();

            await render(CANVAS);
            assert.dom('[data-test-column-summary="pinned"]').hasText('1 pinned left', 'the table keeps them');
            assert.dom('.fb-density-toggle').exists();
        });

        test('the column picker sets hidden in the state', async function (assert) {
            this.set('persistKey', 'orders-list');
            await render(CANVAS);

            await click(findAll('button').find((button) => button.querySelector('svg.fa-sliders')));
            await click(findAll('.customize-columns-dropdown-body input[type="checkbox"]')[2]);

            assert.deepEqual(headers(), ['name', 'status']);
            assert.deepEqual(this.currentUser.options[TABLE_STATE_OPTION]['orders-list'].columns, { name: { hidden: false }, status: { hidden: false }, notes: { hidden: true } });
        });

        test('without a key or adapter nothing is saved, but changes still apply', async function (assert) {
            this.owner.unregister('service:current-user');
            await render(CANVAS);

            await click('.fb-density-toggle');
            assert.dom('.next-table-wrapper').hasClass('fb-table-density-compact');
            assert.dom('.fb-table-views').doesNotExist();
        });
    });

    module('saved views', function () {
        test('a default view is applied on load; picking "All records" clears the filters', async function (assert) {
            this.set('registry', 'orders');
            this.currentUser.options['table-views'] = {
                orders: {
                    views: [{ id: 'v1', name: 'Late', filters: { status: 'late' }, table: { density: 'compact', columns: { notes: { hidden: true } } }, sort: '-name' }],
                    defaultViewId: 'v1',
                },
            };
            await render(CANVAS);

            assert.dom('.fb-table-views-trigger').hasText('Late');
            assert.strictEqual(this.controller.status, 'late');
            assert.strictEqual(this.controller.sort, '-name');
            assert.dom('.next-table-wrapper').hasClass('fb-table-density-compact');
            assert.notOk(headers().includes('notes'));
            assert.strictEqual(this.currentUser.options[TABLE_STATE_OPTION].orders.density, 'compact');

            await click('.fb-table-views-trigger');
            await click('.fb-table-view-all');
            assert.strictEqual(this.controller.status, null);
        });

        test('saving a view captures filters, columns and sort', async function (assert) {
            this.set('registry', 'orders');
            this.set('controller', { ...this.controller, status: 'late', sort: 'name' });
            await render(CANVAS);

            await click('.fb-table-views-save-new');
            await fillIn('form[aria-label="New view"] input', 'Late');
            await triggerEvent('form[aria-label="New view"]', 'submit');

            const [view] = this.currentUser.options['table-views'].orders.views;
            assert.deepEqual(view.filters, { status: 'late' });
            assert.strictEqual(view.sort, 'name');
            assert.strictEqual(view.table.density, 'comfortable');
        });

        test('a view without a sort clears the sort', async function (assert) {
            this.set('persistKey', 'orders');
            this.set('controller', { queryParams: ['status', 'sort'], status: null, sort: 'name' });
            this.set('viewsAdapter', {
                loadState: () => null,
                saveState: () => {},
                loadViews: async () => ({ views: [{ id: 'v', name: 'V', filters: { status: 'x' } }], defaultViewId: 'v' }),
            });
            await render(CANVAS);

            assert.strictEqual(this.controller.sort, null);
            assert.dom('.fb-density-toggle').hasAttribute('aria-label', 'Row density: comfortable', 'an empty loaded state is normalized');
        });

        test('a view applied without a sort param or a key leaves those alone', async function (assert) {
            const saved = [];
            this.set('persistKey', 'orders');
            this.set('controller', { queryParams: ['status'], status: null });
            this.set('viewsAdapter', {
                loadState: () => ({ columns: {}, order: [], density: 'comfortable' }),
                saveState: (key, state) => saved.push([key, state.density]),
                loadViews: async () => ({ views: [{ id: 'v', name: 'V', filters: { status: 'x' }, sort: 'name' }], defaultViewId: 'v' }),
            });
            await render(CANVAS);

            assert.strictEqual(this.controller.status, 'x');
            assert.false('sort' in this.controller);
            assert.deepEqual(saved, [['orders', 'comfortable']]);
        });
    });
});
