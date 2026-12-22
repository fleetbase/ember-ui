import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, focus, triggerKeyEvent, findAll, waitUntil, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { COLLAPSED_STORAGE_KEY, resetFlyoutCounts } from '@fleetbase/ember-ui/components/layout/dock/flyout';
import { setupShellStubs, stubModulePages, withoutService } from '../../../../helpers/shell-stubs';

function pageTitles() {
    return findAll('.fb-dock-flyout-page-title').map((title) => title.textContent.trim());
}

const COUNTS_URL = 'fleet-ops/page-counts';

module('Integration | Component | layout/dock/flyout', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);

    hooks.beforeEach(function () {
        window.localStorage.removeItem(COLLAPSED_STORAGE_KEY);
        resetFlyoutCounts();
        stubModulePages(this.owner, {
            panels: {
                'fleet-ops': [
                    {
                        title: 'Operations',
                        items: [
                            { title: 'Orders', route: 'console.fleet-ops.operations.orders', icon: 'box' },
                            { title: 'Scheduler', route: 'console.fleet-ops.operations.scheduler' },
                        ],
                    },
                    { title: 'Resources', items: [{ title: 'Drivers', route: 'console.virtual', slug: 'drivers', view: 'list' }] },
                ],
            },
        });
        this.entry = { id: 'fleet-ops', title: 'Fleet-Ops', color: '#3b82f6' };
        this.closes = [];
        this.onClose = () => this.closes.push('close');
    });

    hooks.afterEach(function () {
        window.localStorage.removeItem(COLLAPSED_STORAGE_KEY);
        resetFlyoutCounts();
    });

    test('closed and without a module, it is an empty, hidden flyout that still holds the adapter', async function (assert) {
        await render(hbs`<Layout::Dock::Flyout @open={{false}} />`);

        assert.dom('#fb-dock-flyout').hasAttribute('hidden').hasAttribute('aria-label', 'Module pages');
        assert.dom('.fb-dock-flyout-header').doesNotExist();
        assert.dom('#sidebar-menu-items').exists().hasAttribute('hidden');
    });

    test('it lists the module’s panels as groups with their pages', async function (assert) {
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @showsAdapter={{true}} />`);

        assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden').hasAttribute('aria-label', 'Fleet-Ops pages');
        assert.deepEqual(
            findAll('.fb-dock-flyout-group-title').map((title) => title.textContent.trim()),
            ['Operations', 'Resources']
        );
        assert.deepEqual(pageTitles(), ['Orders', 'Scheduler', 'Drivers']);
        assert.dom('.fb-dock-flyout-group[role="group"]').exists({ count: 2 });
        assert.dom('.fb-dock-flyout-page svg').exists({ count: 1 }, 'only pages with an icon show one');
        assert.dom('#sidebar-menu-items').doesNotHaveAttribute('hidden');
        assert.dom('.fb-dock-flyout-filter-input').hasAttribute('aria-label', 'Jump to a Fleet-Ops page');
    });

    test('the current page is marked, including a virtual page by its slug and view', async function (assert) {
        this.router.currentRouteName = 'console.virtual';
        this.router.currentRoute = { params: { slug: 'drivers' }, queryParams: { view: 'list' } };
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);

        assert.dom('.fb-dock-flyout-page[aria-current="page"]').hasText('Drivers');

        this.router.currentRoute = { params: { slug: 'drivers' }, queryParams: { view: 'map' } };
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
        assert.dom('.fb-dock-flyout-page[aria-current="page"]').doesNotExist('another view of the same route is not current');

        this.router.currentRoute = { params: { slug: 'samsara' }, queryParams: { view: 'list' } };
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
        assert.dom('.fb-dock-flyout-page[aria-current="page"]').doesNotExist('another page on the same virtual route is not current');

        this.router.currentRouteName = 'console.fleet-ops.operations.orders';
        this.router.currentRoute = null;
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
        assert.dom('.fb-dock-flyout-page.is-current').hasText('Orders', 'a page without a view matches on its route');
    });

    test('a header shortcut’s view does not stop it being current on its ordinary route', async function (assert) {
        stubModulePages(this.owner, {
            items: { 'fleet-ops': [{ title: 'Drivers', route: 'console.fleet-ops.management.drivers', view: 'fleet-ops-sc-drivers' }] },
        });
        this.router.currentRouteName = 'console.fleet-ops.management.drivers.index';
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);

        assert.dom('.fb-dock-flyout-page').hasAttribute('aria-current', 'page');
    });

    test('the filter narrows the pages, says when nothing matches and resets for another module', async function (assert) {
        this.set('entry', this.entry);
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);

        await fillIn('.fb-dock-flyout-filter-input', 'sched');
        assert.deepEqual(pageTitles(), ['Scheduler']);
        assert.dom('.fb-dock-flyout-group-title').hasText('Operations');

        await fillIn('.fb-dock-flyout-filter-input', 'nothing like this');
        assert.dom('.fb-dock-flyout-page').doesNotExist();
        assert.dom('.fb-dock-flyout-empty').hasText('No Fleet-Ops page matches “nothing like this”.');

        this.set('entry', { id: 'ledger', title: 'Ledger' });
        assert.dom('.fb-dock-flyout-filter-input').hasValue('', 'the filter belongs to the module it was typed for');
        assert.dom('.fb-dock-flyout-empty').doesNotExist('a module with no pages and no query shows no message');
    });

    test('choosing a page navigates and closes, unless pinned', async function (assert) {
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @onClose={{this.onClose}} />`);
        await click(findAll('.fb-dock-flyout-page')[2]);

        assert.deepEqual(this.router.transitions, [['console.virtual', 'drivers', { queryParams: { view: 'list' } }]]);
        assert.deepEqual(this.closes, ['close']);

        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @pinned={{true}} @onClose={{this.onClose}} />`);
        await click('.fb-dock-flyout-page');
        assert.deepEqual(this.closes, ['close'], 'a pinned rail stays open');
        assert.dom('#fb-dock-flyout').hasClass('is-pinned');
        assert.dom('.fb-dock-flyout-pin').hasAttribute('aria-pressed', 'true');
    });

    test('without handlers, choosing a page, pin, close and Escape are safe', async function (assert) {
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
        await click('.fb-dock-flyout-pin');
        await click('.fb-dock-flyout-close');
        await click('.fb-dock-flyout-page');
        await triggerKeyEvent('#fb-dock-flyout', 'keydown', 'Escape');

        assert.strictEqual(this.router.transitions.length, 1);
        assert.dom('.fb-dock-flyout-pin').hasAttribute('aria-pressed', 'false').hasAttribute('aria-label', 'Pin pages as a rail');
    });

    test('↑ and ↓ move between the filter and the pages; Escape closes', async function (assert) {
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @onClose={{this.onClose}} />`);
        await focus('.fb-dock-flyout-filter-input');

        await triggerKeyEvent('.fb-dock-flyout-filter-input', 'keydown', 'ArrowDown');
        assert.dom('.fb-dock-flyout-page').isFocused();
        await triggerKeyEvent('.fb-dock-flyout-page', 'keydown', 'ArrowUp');
        assert.dom('.fb-dock-flyout-filter-input').isFocused();
        await triggerKeyEvent('.fb-dock-flyout-filter-input', 'keydown', 'ArrowUp');
        assert.strictEqual(document.activeElement.textContent.trim(), 'Drivers', 'it wraps to the last page');

        await triggerKeyEvent('#fb-dock-flyout', 'keydown', 'Enter');
        assert.deepEqual(this.closes, [], 'other keys are left to the page buttons');

        await triggerKeyEvent('#fb-dock-flyout', 'keydown', 'Escape');
        assert.deepEqual(this.closes, ['close']);
    });

    module('sections, counts and where a page opens (C2_Nav)', function (hooks) {
        hooks.beforeEach(function () {
            stubModulePages(this.owner, {
                panels: {
                    'fleet-ops': [
                        { title: 'Operations', items: [{ title: 'Orders', route: 'console.fleet-ops.operations.orders', countsUrl: COUNTS_URL, countModel: 'order' }] },
                        { title: 'Resources', items: [{ title: 'Drivers', route: 'console.fleet-ops.management.drivers', countsUrl: COUNTS_URL, countModel: 'driver' }] },
                        { title: 'Maintenance', items: [{ title: 'Work orders', route: 'console.fleet-ops.maintenance.work-orders' }] },
                        { title: 'Settings', items: [{ title: 'Routing', route: 'console.fleet-ops.settings.routing', count: 3 }] },
                    ],
                },
            });
            const requests = (this.requests = []);
            this.countsResponse = { counts: { order: 57, driver: 0 }, ttl: 60 };
            const context = this;
            this.owner.register(
                'service:fetch',
                class extends Service {
                    get(url) {
                        requests.push(url);
                        return typeof context.countsResponse === 'function' ? context.countsResponse() : Promise.resolve(context.countsResponse);
                    }
                }
            );
        });

        test('every section starts open, and a fold or reopen is remembered', async function (assert) {
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);

            assert.deepEqual(
                findAll('.fb-dock-flyout-group-toggle').map((toggle) => [toggle.textContent.trim(), toggle.getAttribute('aria-expanded')]),
                [
                    ['Operations', 'true'],
                    ['Resources', 'true'],
                    ['Maintenance', 'true'],
                    ['Settings', 'true'],
                ]
            );
            assert.deepEqual(pageTitles(), ['Orders', 'Drivers', 'Work orders', 'Routing'], 'every section shows its pages');

            await click('[data-flyout-group="Maintenance"]');
            await click('[data-flyout-group="Operations"]');
            assert.deepEqual(pageTitles(), ['Drivers', 'Routing'], 'a folded section hides its pages');

            await click('[data-flyout-group="Maintenance"]');
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            assert.deepEqual(pageTitles(), ['Drivers', 'Work orders', 'Routing'], 'remembered for the module');
            assert.deepEqual(JSON.parse(window.localStorage.getItem(COLLAPSED_STORAGE_KEY))['fleet-ops'], { Maintenance: false, Operations: true });
        });

        test('the current page is marked, and a search opens folded sections', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops.settings.routing';
            window.localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify({ 'fleet-ops': { Maintenance: true } }));
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            assert.dom('[data-flyout-group="Settings"]').hasAttribute('aria-expanded', 'true');
            assert.dom('[data-flyout-group="Maintenance"]').hasAttribute('aria-expanded', 'false');
            assert.dom('.fb-dock-flyout-page.is-current').hasText('Routing 3');

            await fillIn('.fb-dock-flyout-filter-input', 'or');
            assert.deepEqual(pageTitles(), ['Orders', 'Work orders'], 'a folded section’s match shows');
        });

        test('a page shows its own count or its model’s, from one request for the whole module', async function (assert) {
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            await waitUntil(() => findAll('[data-flyout-count]').length === 3);
            assert.deepEqual(
                findAll('.fb-dock-flyout-page').map((page) => page.querySelector('[data-flyout-count]')?.textContent.trim() ?? null),
                ['57', '0', null, '3'],
                'zero is a count too, and a page with no count shows none'
            );
            assert.deepEqual(this.requests, [COUNTS_URL], 'one request answers every page');

            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{false}} />`);
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            await click('[data-flyout-group="Maintenance"]');
            await waitUntil(() => findAll('[data-flyout-count]').length === 3);
            assert.deepEqual(this.requests, [COUNTS_URL], 'reopening the menu asks for nothing while the counts are fresh');
        });

        test('the counts are asked for again only once they expire, and a failure is not retried at once', async function (assert) {
            this.countsResponse = { counts: { order: 5 }, ttl: 0.05 };
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            await waitUntil(() => findAll('[data-flyout-count]').length === 2);
            assert.strictEqual(this.requests.length, 1);

            await new Promise((resolve) => setTimeout(resolve, 80));
            this.countsResponse = () => Promise.reject(new Error('offline'));
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            await waitUntil(() => this.requests.length === 2);
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            assert.strictEqual(this.requests.length, 2, 'a failed request waits out the default minute');
            await waitUntil(() => findAll('[data-flyout-count]').length === 2);
            assert.dom('[data-flyout-count]').hasText('5', 'the last counts stay shown');
        });

        test('without a fetch service or a counts URL nothing is asked for', async function (assert) {
            this.owner.unregister('service:fetch');
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            assert.dom('[data-flyout-count]').exists({ count: 1 }, 'no counts for Orders and Drivers');
            assert.dom('[data-flyout-count]').hasText('3', 'only the page that carries its own count');
            assert.deepEqual(this.requests, []);
        });

        test('↗ Tab and ⧉ Split, ⌘/Ctrl or ⇧ with a click or Enter, open the page in the workspace', async function (assert) {
            const opened = [];
            this.owner.register(
                'service:workspace',
                class extends Service {
                    openTab(route, options) {
                        opened.push(['tab', route, options]);
                    }
                    openSplit(url, options) {
                        opened.push(['split', url, options]);
                    }
                }
            );
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @onClose={{this.onClose}} />`);

            assert.dom('.fb-dock-flyout-footer').exists();
            await click('.fb-dock-flyout-row:first-child [data-flyout-open="tab"]');
            await click(findAll('[data-flyout-open="split"]')[1]);
            await click('.fb-dock-flyout-page', { metaKey: true });
            await triggerKeyEvent(findAll('.fb-dock-flyout-page')[1], 'keydown', 'Enter', { shiftKey: true });

            assert.deepEqual(opened, [
                ['tab', 'console.fleet-ops.operations.orders', { models: [], query: {}, title: 'Orders' }],
                ['split', '/fleet-ops/management/drivers', { title: 'Drivers' }],
                ['tab', 'console.fleet-ops.operations.orders', { models: [], query: {}, title: 'Orders' }],
                ['split', '/fleet-ops/management/drivers', { title: 'Drivers' }],
            ]);
            assert.deepEqual(this.router.transitions, [], 'nothing opened here');
            assert.strictEqual(this.closes.length, 4);
        });

        test('without a workspace there is nothing to open beside, so no actions or key hints', async function (assert) {
            withoutService(this.owner, 'workspace');
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            assert.dom('[data-flyout-open]').doesNotExist();
            assert.dom('.fb-dock-flyout-footer').doesNotExist();

            await click('.fb-dock-flyout-page', { metaKey: true });
            assert.deepEqual(this.router.transitions, [['console.fleet-ops.operations.orders', { queryParams: {} }]], 'a modified click opens it here');
        });
    });

    module('context controls, page hooks and edge cases', function () {
        test('a stored fold state that is not an object, or not JSON, is ignored', async function (assert) {
            for (const stored of ['null', '5', '{']) {
                window.localStorage.setItem(COLLAPSED_STORAGE_KEY, stored);
                await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
                assert.strictEqual(findAll('.fb-dock-flyout-page').length, 3, `${stored}: every section open`);
            }
        });

        test('a context control shows in the flyout of the module it names, or of any module when it names none', async function (assert) {
            this.entry = { id: 'fleet-ops', title: 'Fleet-Ops', route: 'console.fleet-ops' };
            this.showsAdapter = true;
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @showsAdapter={{this.showsAdapter}} />`);
            const slot = document.querySelector('#dock-flyout-context');
            assert.true(slot.hasAttribute('hidden'), 'empty: hidden');

            const foreign = document.createElement('div');
            foreign.dataset.dockContextFor = 'console.storefront';
            slot.appendChild(foreign);
            await waitUntil(() => slot.children.length === 1);
            await new Promise((resolve) => setTimeout(resolve, 0));
            await settled();
            assert.true(slot.hasAttribute('hidden'), 'another module’s control stays out');

            const own = document.createElement('div');
            own.dataset.dockContextFor = 'console.fleet-ops';
            slot.appendChild(own);
            await waitUntil(() => !slot.hasAttribute('hidden'));
            assert.dom(slot).doesNotHaveAttribute('hidden', 'its own module’s control shows');

            own.remove();
            foreign.remove();
            // An element outside HTML has no dataset: it names no module.
            slot.appendChild(document.createElementNS('urn:fleetbase:test', 'control'));
            await new Promise((resolve) => setTimeout(resolve, 0));
            await waitUntil(() => !slot.hasAttribute('hidden'));
            assert.dom(slot).doesNotHaveAttribute('hidden', 'a control naming no module shows anywhere');

            this.set('showsAdapter', false);
            assert.true(slot.hasAttribute('hidden'), 'not while the adapter is not shown');
        });

        test('a page can say itself whether it is current, and work out its own count', async function (assert) {
            stubModulePages(this.owner, {
                panels: {
                    'fleet-ops': [
                        {
                            title: 'Operations',
                            items: [
                                { title: 'Live', route: 'console.fleet-ops.operations.orders', activeWhen: () => true, count: () => 4 },
                                { title: 'Not live', route: 'console.fleet-ops.operations.orders', activeWhen: () => 0, count: () => undefined },
                            ],
                        },
                    ],
                },
            });
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);

            assert.dom('.fb-dock-flyout-page.is-current').exists({ count: 1 }).containsText('Live');
            assert.deepEqual(
                findAll('.fb-dock-flyout-page').map((page) => page.querySelector('[data-flyout-count]')?.textContent.trim() ?? null),
                ['4', null]
            );
        });

        test('with the fetch service registered as absent no counts are asked for', async function (assert) {
            stubModulePages(this.owner, {
                panels: { 'fleet-ops': [{ title: 'Operations', items: [{ title: 'Orders', route: 'console.fleet-ops.operations.orders', countsUrl: COUNTS_URL, countModel: 'order' }] }] },
            });
            withoutService(this.owner, 'fetch');
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            assert.dom('[data-flyout-count]').doesNotExist();
        });

        test('counts that arrive after the flyout has gone are kept without touching it', async function (assert) {
            stubModulePages(this.owner, {
                panels: { 'fleet-ops': [{ title: 'Operations', items: [{ title: 'Orders', route: 'console.fleet-ops.operations.orders', countsUrl: COUNTS_URL, countModel: 'order' }] }] },
            });
            let answer;
            this.owner.unregister('service:fetch');
            this.owner.register(
                'service:fetch',
                class extends Service {
                    get() {
                        return new Promise((resolve) => (answer = resolve));
                    }
                }
            );
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            await render(hbs``);
            answer({ counts: { order: 9 } });
            await new Promise((resolve) => setTimeout(resolve, 0));

            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
            assert.dom('[data-flyout-count]').hasText('9', 'the next flyout shows them');
        });

        test('a page that opens on another site opens here even with ⌘; a plain Enter is left to the button', async function (assert) {
            const opened = [];
            const clicked = [];
            this.owner.unregister('service:workspace');
            this.owner.register(
                'service:workspace',
                class extends Service {
                    openTab(...args) {
                        opened.push(args);
                    }
                    openSplit(...args) {
                        opened.push(args);
                    }
                }
            );
            stubModulePages(this.owner, {
                panels: {
                    'fleet-ops': [
                        {
                            title: 'Operations',
                            items: [
                                { title: 'Docs', route: 'console.docs', external: true, onClick: () => clicked.push('docs') },
                                { title: 'Orders', route: 'console.fleet-ops.operations.orders' },
                            ],
                        },
                    ],
                },
            });
            await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);

            await click('.fb-dock-flyout-page', { metaKey: true });
            assert.deepEqual(clicked, ['docs'], 'opened here');
            assert.deepEqual(opened, [], 'not in a tab');

            await triggerKeyEvent(findAll('.fb-dock-flyout-page')[1], 'keydown', 'Enter');
            await triggerKeyEvent(findAll('.fb-dock-flyout-page')[1], 'keydown', 'Tab');
            assert.deepEqual(opened, [], 'a plain Enter opens nothing elsewhere');
            assert.deepEqual(this.router.transitions, [], 'and the keydown alone does not navigate');
        });
    });
    test('a page on the shared virtual route with only a view is current by that view', async function (assert) {
        stubModulePages(this.owner, { items: { 'fleet-ops': [{ title: 'Live map', route: 'console.virtual', view: 'map' }] } });
        this.router.currentRouteName = 'console.virtual';
        this.router.currentRoute = { params: {}, queryParams: { view: 'map' } };
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} />`);
        assert.dom('.fb-dock-flyout-page').hasAttribute('aria-current', 'page');

        this.router.currentRoute = { params: {}, queryParams: { view: 'list' } };
        await settled();
        assert.dom('.fb-dock-flyout-page').doesNotHaveAttribute('aria-current');
    });

    test('a section a module puts in shows below its pages', async function (assert) {
        this.entry = { id: 'fleet-ops', title: 'Fleet-Ops', route: 'console.fleet-ops' };
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @showsAdapter={{true}} />`);
        const slot = document.querySelector('#dock-flyout-section');
        assert.true(slot.hasAttribute('hidden'), 'empty: hidden');

        const own = document.createElement('div');
        own.dataset.dockContextFor = 'console.fleet-ops';
        slot.appendChild(own);
        await waitUntil(() => !slot.hasAttribute('hidden'));
        assert.dom(slot).doesNotHaveAttribute('hidden');
        own.remove();

        // An element outside HTML has no dataset: it names no module, so it shows in any.
        slot.appendChild(document.createElementNS('urn:fleetbase:test', 'section'));
        await new Promise((resolve) => setTimeout(resolve, 0));
        await waitUntil(() => !slot.hasAttribute('hidden'));
        assert.dom(slot).doesNotHaveAttribute('hidden');
    });

    test('collapsed, it stands for the current page’s section, then the last one, then the first', async function (assert) {
        this.router.currentRouteName = 'console.home';
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @collapsed={{true}} />`);
        assert.deepEqual(
            findAll('.fb-dock-flyout-strip .fb-dock-flyout-page').map((page) => page.getAttribute('aria-label')),
            ['Orders', 'Scheduler'],
            'no page is current: the first section'
        );

        this.router.currentRouteName = 'console.virtual';
        this.router.currentRoute = { params: { slug: 'drivers' }, queryParams: { view: 'list' } };
        await settled();
        assert.deepEqual(
            findAll('.fb-dock-flyout-strip .fb-dock-flyout-page').map((page) => page.getAttribute('aria-label')),
            ['Drivers']
        );

        this.router.currentRouteName = 'console.home';
        this.router.currentRoute = { queryParams: {} };
        await settled();
        assert.deepEqual(
            findAll('.fb-dock-flyout-strip .fb-dock-flyout-page').map((page) => page.getAttribute('aria-label')),
            ['Drivers'],
            'left for a page of no section: the last one stays'
        );
        await click('[data-test-dock-flyout-more]');
        assert.dom('[data-test-dock-flyout-more]').hasAttribute('aria-label', 'Show only Resources');
    });

    test('every section shown, a current page in an untitled one offers to show fewer', async function (assert) {
        stubModulePages(this.owner, {
            panels: {
                'fleet-ops': [
                    { items: [{ title: 'Orders', route: 'console.fleet-ops.operations.orders' }] },
                    { title: 'Resources', items: [{ title: 'Drivers', route: 'console.virtual', slug: 'drivers' }] },
                ],
            },
        });
        this.router.currentRouteName = 'console.fleet-ops.operations.orders';
        await render(hbs`<Layout::Dock::Flyout @entry={{this.entry}} @open={{true}} @collapsed={{true}} />`);
        await click('[data-test-dock-flyout-more]');
        assert.dom('[data-test-dock-flyout-more]').hasAttribute('aria-label', 'Show fewer');
    });
});
