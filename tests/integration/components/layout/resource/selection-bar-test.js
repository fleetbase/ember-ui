import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, findAll, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { MAX_TABS } from '@fleetbase/ember-ui/components/layout/resource/selection-bar';

const TEMPLATE = hbs`<Layout::Resource::SelectionBar @table={{this.table}} @actions={{this.actions}} @columns={{this.columns}} />`;

const actionLabels = () => findAll('[data-test-selection-action]').map((button) => button.textContent.trim());
// The More menu is detached: its panel renders on <body>, outside the test container.
const menuItems = () => [...document.querySelectorAll('.fb-chrome-menu-panel.is-detached .fb-chrome-menu-item')];
const menuLabels = () => menuItems().map((item) => item.textContent.trim());

function rows(count) {
    return Array.from({ length: count }, (_, i) => ({ id: `order_${i + 1}`, public_id: `ORD-${i + 1}` }));
}

module('Integration | Component | layout/resource/selection-bar', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.ran = [];
        this.cleared = 0;
        this.table = {
            selectedRows: rows(3),
            untoggleSelected: () => this.cleared++,
        };
        this.actions = [
            { text: 'Cancel', fn: () => this.ran.push('cancel') },
            { text: 'Delete', fn: () => this.ran.push('delete') },
            { separator: true },
            { label: 'Dispatch', fn: () => this.ran.push('dispatch') },
            { text: 'Assign driver', fn: () => this.ran.push('assign') },
        ];
    });

    test('nothing renders until rows are selected', async function (assert) {
        this.set('table', undefined);
        await render(TEMPLATE);
        assert.dom('[data-test-selection-bar]').doesNotExist('no table, no bar');

        this.set('table', { selectedRows: [] });
        await settled();
        assert.dom('[data-test-selection-bar]').doesNotExist('an empty selection, no bar');
    });

    test('the bar counts the selection; the first two actions are buttons and the rest sit under More', async function (assert) {
        await render(TEMPLATE);

        assert.dom('[data-test-selection-bar]').hasAttribute('role', 'status');
        assert.dom('.fb-selection-count').hasText('3 selected');
        assert.deepEqual(actionLabels(), ['Cancel', 'Delete']);

        await click('[data-test-selection-action]:nth-of-type(1)');
        assert.deepEqual(this.ran, ['cancel']);

        await click('.fb-selection-more .fb-chrome-menu-trigger');
        assert.deepEqual(menuLabels(), ['Dispatch', 'Assign driver'], 'separators are dropped');
        await click(menuItems()[1]);
        assert.deepEqual(this.ran, ['cancel', 'assign']);
    });

    test('actions marked inline are the buttons, in their own order', async function (assert) {
        this.actions[3].inline = true;
        this.actions[4].inline = true;
        await render(TEMPLATE);

        assert.deepEqual(actionLabels(), ['Dispatch', 'Assign driver']);
        await click('.fb-selection-more .fb-chrome-menu-trigger');
        assert.deepEqual(menuLabels(), ['Cancel', 'Delete']);
    });

    test('with no more than the inline actions there is no More menu; an action without fn does nothing', async function (assert) {
        this.set('actions', [null, { text: 'Noop' }]);
        await render(TEMPLATE);

        assert.deepEqual(actionLabels(), ['Noop']);
        assert.dom('.fb-selection-more').doesNotExist();
        await click('[data-test-selection-action]');
        assert.dom('[data-test-selection-bar]').exists('nothing broke');

        this.set('actions', undefined);
        await settled();
        assert.deepEqual(actionLabels(), [], 'no actions, just the count and ×');
        assert.dom('.fb-selection-clear').exists();
    });

    test('an action the user may not run is disabled', async function (assert) {
        this.owner.register(
            'service:abilities',
            class extends Service {
                can(permission) {
                    return permission !== 'fleet-ops delete order';
                }
            }
        );
        this.actions[0].permission = 'fleet-ops cancel order';
        this.actions[1].permission = 'fleet-ops delete order';
        this.actions[3].permission = 'fleet-ops delete order';
        await render(TEMPLATE);

        const [cancel, remove] = findAll('[data-test-selection-action]');
        assert.dom(cancel).isNotDisabled();
        assert.dom(remove).isDisabled();
        await click('.fb-selection-more .fb-chrome-menu-trigger');
        assert.dom(menuItems()[0]).isDisabled();
    });

    test('a permission is allowed when no abilities service is registered', async function (assert) {
        this.owner.unregister('service:abilities');
        this.owner.register('service:abilities', null, { instantiate: false });
        this.actions[0].permission = 'fleet-ops cancel order';
        await render(TEMPLATE);

        assert.dom('[data-test-selection-action]').isNotDisabled();
    });

    module('open as tabs', function (hooks) {
        hooks.beforeEach(function () {
            const opened = (this.opened = []);
            this.owner.register(
                'service:workspace',
                class extends Service {
                    openTab(route, options) {
                        opened.push({ route, ...options });
                    }
                }
            );
            this.columns = [
                { label: 'Name', valuePath: 'name' },
                { label: 'ID', valuePath: 'public_id', route: 'operations.orders.index.details' },
            ];
        });

        test('each selected record opens in a background tab through the first linked column', async function (assert) {
            await render(TEMPLATE);

            assert.dom('[data-test-selection-open-tabs]').hasText('Open as 3 tabs');
            await click('[data-test-selection-open-tabs]');

            assert.deepEqual(
                this.opened.map(({ route, title, background, models }) => [route, title, background, models[0].id]),
                [
                    ['operations.orders.index.details', 'ORD-1', true, 'order_1'],
                    ['operations.orders.index.details', 'ORD-2', true, 'order_2'],
                    ['operations.orders.index.details', 'ORD-3', true, 'order_3'],
                ]
            );
        });

        test('one record says tab; a linked column without a value path opens untitled', async function (assert) {
            this.table.selectedRows = rows(1);
            this.columns = [{ label: 'Open', route: 'operations.orders.index.details' }];
            await render(TEMPLATE);

            assert.dom('[data-test-selection-open-tabs]').hasText('Open as 1 tab');
            await click('[data-test-selection-open-tabs]');
            assert.strictEqual(this.opened.length, 1);
            assert.strictEqual(this.opened[0].title, undefined);
        });

        test('too many records, no linked column, or no columns at all hide the button', async function (assert) {
            this.table.selectedRows = rows(MAX_TABS + 1);
            await render(TEMPLATE);
            assert.dom('.fb-selection-count').hasText(`${MAX_TABS + 1} selected`);
            assert.dom('[data-test-selection-open-tabs]').doesNotExist('over the cap');

            this.set('table', { selectedRows: rows(2) });
            this.set('columns', [{ label: 'Name', valuePath: 'name', route: '' }]);
            await settled();
            assert.dom('[data-test-selection-open-tabs]').doesNotExist('no column links anywhere');

            this.set('columns', undefined);
            await settled();
            assert.dom('[data-test-selection-open-tabs]').doesNotExist('no columns');
        });
    });

    test('without a workspace that can open tabs, there is no Open button', async function (assert) {
        this.owner.register('service:workspace', null, { instantiate: false });
        this.columns = [{ label: 'ID', valuePath: 'public_id', route: 'operations.orders.index.details' }];
        await render(TEMPLATE);
        assert.dom('[data-test-selection-open-tabs]').doesNotExist('no workspace service');

        this.owner.unregister('service:workspace');
        this.owner.register('service:workspace', class extends Service {});
        this.set('table', { selectedRows: rows(2) });
        await settled();
        assert.dom('[data-test-selection-open-tabs]').doesNotExist('a workspace without openTab');
    });

    test('× clears the selection, and does no harm on a table that cannot', async function (assert) {
        await render(TEMPLATE);

        assert.dom('.fb-selection-clear').hasAttribute('aria-label', 'Clear selection');
        await click('.fb-selection-clear');
        assert.strictEqual(this.cleared, 1);

        this.set('table', { selectedRows: rows(1) });
        await settled();
        await click('.fb-selection-clear');
        assert.dom('[data-test-selection-bar]').exists('nothing to clear with, nothing broke');
    });
});
