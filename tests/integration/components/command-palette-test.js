import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, focus, triggerEvent, triggerKeyEvent, findAll, find, settled, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellStubs, stubHeaderMenuItems, stubModulePages, withoutService } from '../../helpers/shell-stubs';
import { navigationProvider, PILL_GAP } from '@fleetbase/ember-ui/components/command-palette';
import { WorkspaceStub } from '../../helpers/workspace-stub';

const INPUT = '.fb-command-palette-input';

function optionTitles() {
    return findAll('[role="option"] .fb-command-palette-option-title').map((title) => title.textContent.trim());
}

function groupTitles() {
    return findAll('.fb-command-palette-group-title').map((title) => title.textContent.trim());
}

async function openPalette() {
    await triggerKeyEvent(document, 'keydown', 'K', { metaKey: true });
}

async function search(query) {
    await fillIn(INPUT, query);
    await waitUntil(() => !find('.fb-command-palette-empty') || find('.fb-command-palette-empty').textContent.includes('Nothing'), { timeout: 2000 });
    await settled();
}

module('Integration | Component | command-palette', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);

    hooks.beforeEach(function () {
        this.palette = this.owner.lookup('service:command-palette');
        this.palette.close();
        this.palette.scope = null;
        this.actions = [];

        this.drivers = {
            id: 'drivers',
            label: 'Drivers',
            icon: 'user',
            search: (query) =>
                Promise.resolve([
                    { id: 'kenji', title: `Kenji Tan (${query})`, subtitle: 'Driver · online', group: 'Top hit', route: 'console.fleet-ops.drivers.view', models: ['kenji'] },
                    { id: 'mira', title: 'Mira Rahman', subtitle: 'Driver', group: 'Top hit', route: 'console.fleet-ops.drivers.view', models: ['mira'] },
                ]),
        };
        this.actionsProvider = {
            id: 'actions',
            label: 'Actions',
            search: () => [{ id: 'assign', title: 'Assign an order…', action: (result) => this.actions.push(result.id) }],
        };
        this.broken = { id: 'broken', label: 'Broken', search: () => Promise.reject(new Error('offline')) };
        this.throws = {
            id: 'throws',
            label: 'Throws',
            search() {
                throw new Error('bad');
            },
        };
        this.notAList = { id: 'odd', label: 'Odd', search: () => Promise.resolve({ not: 'a list' }) };
        this.providers = [this.drivers, this.actionsProvider, this.broken, this.throws, this.notAList];
    });

    test('closed, it renders nothing and registers as the ⌘K host', async function (assert) {
        await render(hbs`<CommandPalette />`);

        assert.dom('[role="dialog"]').doesNotExist();
        assert.true(this.palette.hasHost);
    });

    test('it owns ⌘K: a navigator with its own command-palette service never sees the shortcut', async function (assert) {
        const seen = [];
        const listener = (event) => seen.push(event.key);
        document.addEventListener('keydown', listener);
        try {
            // An engine's navigator resolves the engine's own command-palette service, which no palette registered with.
            const PaletteService = this.palette.constructor;
            this.items = [{ id: 'orders', label: 'Orders', route: 'console.fleet-ops.orders' }];
            await render(hbs`<CommandPalette @providers={{this.providers}} /><Layout::Sidebar::Navigator @items={{this.items}} />`);
            this.owner.unregister('service:command-palette');
            this.owner.register('service:command-palette', class extends PaletteService {});
            assert.false(this.owner.lookup('service:command-palette').hasHost, 'the navigator’s service knows of no palette');

            await openPalette();
            assert.dom('.fb-command-palette').exists('the palette opens');
            assert.dom('.next-sidebar-navigator-search-popover').doesNotExist('the navigator’s search stays closed');
            assert.deepEqual(seen, [], 'no document listener sees ⌘K');

            await triggerKeyEvent(document, 'keydown', 'J', { metaKey: true });
            assert.deepEqual(seen, ['J'], 'other shortcuts pass through');
        } finally {
            document.removeEventListener('keydown', listener);
        }
    });

    test('opened with a top bar on screen, it opens over the bar from its top right corner', async function (assert) {
        await render(
            hbs`<div class="fb-top-bar" style="position: fixed; top: 12px; right: 12px; width: 300px; height: 44px;"><button type="button" class="fb-top-bar-search">Search</button></div><CommandPalette @providers={{this.providers}} />`
        );
        const bar = find('.fb-top-bar').getBoundingClientRect();
        await openPalette();

        const palette = find('.fb-command-palette');
        assert.dom(palette).hasClass('is-anchored');
        assert.strictEqual(palette.style.getPropertyValue('--fb-palette-top'), `${bar.top}px`);
        assert.strictEqual(palette.style.getPropertyValue('--fb-palette-right'), `${Math.max(window.innerWidth - bar.right, 0)}px`);
        assert.strictEqual(getComputedStyle(palette).top, `${bar.top}px`, 'it covers the bar');
    });

    test('a search pill outside a top bar anchors it just under the pill', async function (assert) {
        await render(hbs`<button type="button" class="fb-top-bar-search" data-test-pill>Search</button><CommandPalette @providers={{this.providers}} />`);
        const pill = find('.fb-top-bar-search').getBoundingClientRect();
        await openPalette();

        const palette = find('.fb-command-palette');
        assert.dom(palette).hasClass('is-anchored');
        assert.strictEqual(palette.style.getPropertyValue('--fb-palette-top'), `${pill.bottom + PILL_GAP}px`);
        assert.strictEqual(palette.style.getPropertyValue('--fb-palette-right'), `${Math.max(window.innerWidth - pill.right, 0)}px`);
        assert.strictEqual(getComputedStyle(palette).top, `${pill.bottom + PILL_GAP}px`, 'it sits right under the pill');
        assert.strictEqual(getComputedStyle(palette).transform, 'none');
    });

    test('without a top bar it opens centred', async function (assert) {
        await render(hbs`<CommandPalette @providers={{this.providers}} />`);
        await openPalette();

        assert.dom('.fb-command-palette').doesNotHaveClass('is-anchored');
    });

    test('⌘K and Ctrl+K open it focused on the search field; ⌘K again closes it and restores focus', async function (assert) {
        await render(hbs`<button type="button" class="before">before</button><CommandPalette @providers={{this.providers}} />`);
        await focus('.before');

        await openPalette();
        assert.dom('[role="dialog"]').hasAttribute('aria-modal', 'true').hasAttribute('aria-label', 'Search Fleetbase');
        assert.dom(INPUT).isFocused().hasAttribute('aria-expanded', 'false');

        await openPalette();
        assert.dom('[role="dialog"]').doesNotExist();
        assert.dom('.before').isFocused('focus goes back where it was');

        await triggerKeyEvent(document, 'keydown', 'K', { ctrlKey: true });
        assert.dom('[role="dialog"]').exists();

        await triggerKeyEvent(document, 'keydown', 'K');
        await triggerKeyEvent(document, 'keydown', 'J', { metaKey: true });
        assert.dom('[role="dialog"]').exists('other keys do not toggle it');
    });

    test('results from every provider, grouped, skipping providers that fail', async function (assert) {
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        await openPalette();
        await search('kenji');

        assert.deepEqual(groupTitles(), ['Top hit', 'Actions'], 'results share a group; one without a group goes under its provider');
        assert.deepEqual(optionTitles(), ['Kenji Tan (kenji)', 'Mira Rahman', 'Assign an order…']);
        assert.dom(findAll('[role="option"]')[0].querySelector('.fb-command-palette-option-subtitle')).hasText('Driver · online');
        assert.dom('[role="listbox"]').hasAttribute('aria-label', 'Results');
        assert.dom(INPUT).hasAttribute('aria-expanded', 'true').hasAttribute('aria-activedescendant', find('[role="option"]').id);
        assert.dom('[role="option"][aria-selected="true"]').hasAttribute('aria-label', 'Kenji Tan (kenji), Driver · online');
        assert.dom('[role="option"][aria-label="Assign an order…"]').exists('a result without a subtitle is named by its title');
    });

    test('↑ and ↓ move through the results and wrap; Enter opens the highlighted one', async function (assert) {
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        await openPalette();
        await search('k');

        await triggerKeyEvent(INPUT, 'keydown', 'ArrowDown');
        assert.dom('[role="option"].is-active').containsText('Mira Rahman');
        await triggerKeyEvent(INPUT, 'keydown', 'ArrowUp');
        await triggerKeyEvent(INPUT, 'keydown', 'ArrowUp');
        assert.dom('[role="option"].is-active').containsText('Assign an order…', 'wraps to the last');
        await triggerKeyEvent(INPUT, 'keydown', 'ArrowDown');
        await triggerKeyEvent(INPUT, 'keydown', 'ArrowDown');
        assert.dom('[role="option"].is-active').containsText('Mira Rahman');

        await triggerKeyEvent(INPUT, 'keydown', 'Enter');
        assert.deepEqual(this.router.transitions, [['console.fleet-ops.drivers.view', 'mira', { queryParams: {} }]]);
        assert.dom('[role="dialog"]').doesNotExist('opening a result closes the palette');
    });

    test('a result’s action runs instead of navigating; clicking and pointing work too', async function (assert) {
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        await openPalette();
        await search('assign');

        const options = findAll('[role="option"]');
        await triggerEvent(options[2], 'mousemove');
        assert.dom(findAll('[role="option"]')[2]).hasClass('is-active');
        await click(findAll('[role="option"]')[2]);

        assert.deepEqual(this.actions, ['assign']);
        assert.deepEqual(this.router.transitions, []);
    });

    test('Tab and Shift+Tab move between scope chips; a scope searches only its provider', async function (assert) {
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        await openPalette();

        assert.deepEqual(
            findAll('[role="radiogroup"][aria-label="Scope"] [role="radio"]').map((chip) => chip.textContent.trim()),
            ['All', 'Drivers', 'Actions', 'Broken', 'Throws', 'Odd']
        );
        assert.dom('[data-scope="all"]').hasAttribute('aria-checked', 'true');

        await search('k');
        await triggerKeyEvent(INPUT, 'keydown', 'Tab');
        await waitUntil(() => optionTitles().length === 2);
        assert.dom('[data-scope="drivers"]').hasAttribute('aria-checked', 'true');
        assert.deepEqual(optionTitles(), ['Kenji Tan (k)', 'Mira Rahman']);

        await triggerKeyEvent(INPUT, 'keydown', 'Tab', { shiftKey: true });
        await triggerKeyEvent(INPUT, 'keydown', 'Tab', { shiftKey: true });
        assert.dom('[data-scope="odd"]').hasAttribute('aria-checked', 'true', 'Shift+Tab wraps backwards');

        await click('[data-scope="actions"]');
        await waitUntil(() => optionTitles().length === 1);
        assert.deepEqual(optionTitles(), ['Assign an order…']);
    });

    test('open(scope) opens scoped to a provider', async function (assert) {
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        this.palette.open('actions');
        await settled();

        assert.dom('[data-scope="actions"]').hasAttribute('aria-checked', 'true');
        assert.dom('[data-scope="all"]').hasAttribute('aria-checked', 'false');
    });

    test('an empty query clears the results, and a query with no match says so', async function (assert) {
        this.providers = [{ id: 'none', label: 'None', search: () => [] }];
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        await openPalette();

        await search('zzz');
        assert.dom('.fb-command-palette-empty[role="status"]').hasText('Nothing matches “zzz”.');

        await fillIn(INPUT, '   ');
        assert.dom('.fb-command-palette-empty').doesNotExist();
        assert.dom('[role="option"]').doesNotExist();
        assert.dom(INPUT).doesNotHaveAttribute('aria-activedescendant');

        await triggerKeyEvent(INPUT, 'keydown', 'ArrowDown');
        await triggerKeyEvent(INPUT, 'keydown', 'Enter');
        assert.deepEqual(this.router.transitions, [], 'arrows and Enter with no results do nothing');
    });

    test('a slow, older search never replaces a newer one', async function (assert) {
        let releaseSlow;
        this.providers = [
            {
                id: 'slow',
                label: 'Slow',
                search: (query) =>
                    query === 'a'
                        ? new Promise((resolve) => {
                              releaseSlow = () => resolve([{ id: 'old', title: 'Old result' }]);
                          })
                        : [{ id: 'new', title: 'New result' }],
            },
        ];
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        await openPalette();

        fillIn(INPUT, 'a');
        await waitUntil(() => find('.fb-command-palette-empty') && find('.fb-command-palette-empty').textContent.includes('Searching'));
        await fillIn(INPUT, 'ab');
        await waitUntil(() => optionTitles().length === 1);
        releaseSlow();
        await settled();
        await new Promise((resolve) => setTimeout(resolve, 10));

        assert.deepEqual(optionTitles(), ['New result']);
    });

    test('Escape and the backdrop close it; other keys are left alone', async function (assert) {
        await render(hbs`<CommandPalette @providers={{this.providers}} />`);
        await openPalette();
        await triggerKeyEvent(INPUT, 'keydown', 'A');
        assert.dom('[role="dialog"]').exists();

        await triggerKeyEvent(INPUT, 'keydown', 'Escape');
        assert.dom('[role="dialog"]').doesNotExist();

        this.palette.open();
        await settled();
        await click('.fb-command-palette-backdrop');
        assert.dom('[role="dialog"]').doesNotExist();
    });

    test('it opens empty each time', async function (assert) {
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        await openPalette();
        await search('kenji');
        await triggerKeyEvent(INPUT, 'keydown', 'Escape');
        await openPalette();

        assert.dom(INPUT).hasValue('');
        assert.dom('[role="option"]').doesNotExist();
    });

    test('focus is not restored to an element that has gone', async function (assert) {
        this.set('showButton', true);
        await render(hbs`{{#if this.showButton}}<button type="button" class="before">before</button>{{/if}}<CommandPalette />`);
        await focus('.before');
        await openPalette();
        this.set('showButton', false);
        await triggerKeyEvent(INPUT, 'keydown', 'Escape');

        assert.dom('[role="dialog"]').doesNotExist();
    });

    module('providers', function () {
        test('the registered providers come from universe.getSearchProviders', async function (assert) {
            const universe = this.owner.lookup('service:universe');
            universe.getSearchProviders = () => [this.actionsProvider];
            try {
                await render(hbs`<CommandPalette @includeNavigation={{false}} />`);
                await openPalette();
                assert.dom('[data-scope="actions"]').exists();
            } finally {
                delete universe.getSearchProviders;
            }
        });

        test('a universe that returns nothing, or has no getSearchProviders, leaves the built-in provider', async function (assert) {
            const universe = this.owner.lookup('service:universe');
            universe.getSearchProviders = () => null;
            try {
                await render(hbs`<CommandPalette />`);
                await openPalette();
                assert.deepEqual(
                    findAll('[role="radio"]').map((chip) => chip.textContent.trim()),
                    ['All', 'Pages']
                );
            } finally {
                delete universe.getSearchProviders;
            }

            await render(hbs`<CommandPalette />`);
            assert.dom('[data-scope="navigation"]').exists();
        });

        test('the built-in provider finds modules and their pages', async function (assert) {
            stubHeaderMenuItems(this.owner, [
                { id: 'fleet-ops', title: 'Fleet-Ops', route: 'console.fleet-ops' },
                { id: 'fleet-ops-sc-orders', title: 'Fleet orders', _isShortcut: true },
                { id: 'ledger', title: 'Ledger', route: 'console.ledger' },
            ]);
            stubModulePages(this.owner, {
                panels: { 'fleet-ops': [{ title: 'Operations', items: [{ title: 'Fleets', route: 'console.fleet-ops.fleets' }, { title: 'Orders' }] }] },
            });
            await render(hbs`<CommandPalette />`);
            await openPalette();
            await search('flee');

            assert.deepEqual(groupTitles(), ['Modules', 'Pages']);
            assert.deepEqual(optionTitles(), ['Fleet-Ops', 'Fleets']);
            assert.dom(findAll('[role="option"]')[1].querySelector('.fb-command-palette-option-subtitle')).hasText('Fleet-Ops', 'a page is labelled with its module');

            await triggerKeyEvent(INPUT, 'keydown', 'ArrowDown');
            await triggerKeyEvent(INPUT, 'keydown', 'Enter');
            assert.deepEqual(this.router.transitions, [['console.fleet-ops.fleets', { queryParams: {} }]]);
        });

        test('navigationProvider on its own', function (assert) {
            const universe = { headerMenuItems: [{ id: 'iam', title: 'IAM', route: 'console.iam' }] };
            const provider = navigationProvider(universe);

            assert.deepEqual([provider.id, provider.label, provider.icon], ['navigation', 'Pages', 'compass']);
            assert.deepEqual(
                provider.search('ia').map((result) => [result.id, result.title, result.subtitle, result.group]),
                [['module:iam', 'IAM', 'Module', 'Modules']]
            );
            assert.deepEqual(provider.search('zzz'), []);
            assert.deepEqual(provider.search('ia')[0].tile, { color: 'var(--fb-mod-iam)', label: 'I' }, 'the module colour and initials');
        });
    });

    test('each result leads with a tile: the provider’s colour and label, else the title’s initials', async function (assert) {
        this.providers = [
            {
                id: 'people',
                label: 'People',
                search: () => [
                    { id: 'kenji', title: 'Kenji Tan', tile: { color: '#334155', label: 'KT' } },
                    { id: 'grace', title: 'Grace Lee' },
                ],
            },
        ];
        await render(hbs`<CommandPalette @providers={{this.providers}} @includeNavigation={{false}} />`);
        await openPalette();
        await search('e');

        const tiles = findAll('.fb-command-palette-tile');
        assert.deepEqual(
            tiles.map((tile) => tile.textContent.trim()),
            ['KT', 'GL']
        );
        assert.dom(tiles[0]).hasClass('has-color');
        assert.strictEqual(tiles[0].style.getPropertyValue('--fb-tile-color'), '#334155');
        assert.dom(tiles[1]).doesNotHaveClass('has-color', 'a result without a tile gets a neutral one');
    });

    test('it unregisters as the ⌘K host when destroyed', async function (assert) {
        this.set('show', true);
        await render(hbs`{{#if this.show}}<CommandPalette />{{/if}}`);
        this.set('show', false);
        await settled();

        assert.false(this.palette.hasHost);
        await openPalette();
        assert.false(this.palette.isOpen, 'its ⌘K listener is gone');
    });

    module('new-tab mode (the taskbar’s +)', function (hooks) {
        hooks.beforeEach(function () {
            this.owner.register('service:workspace', WorkspaceStub);
            this.workspace = this.owner.lookup('service:workspace');
            this.clicks = [];
            this.newTabProvider = {
                id: 'mixed',
                label: 'Mixed',
                search: () => [
                    { id: 'orders', title: 'Orders', route: 'console.fleet-ops.orders', query: { view: 'table' }, color: '#3b82f6', module: 'fleet-ops' },
                    { id: 'assign', title: 'Assign', route: 'console.fleet-ops.orders', action: (result) => this.actions.push(result.id) },
                    { id: 'clicky', title: 'Clicky', route: 'console.fleet-ops.orders', onClick: (result) => this.clicks.push(result.id) },
                    { id: 'routeless', title: 'Routeless' },
                ],
            };
        });

        test('openInNewTab labels the dialog and a chosen route opens as a workspace tab', async function (assert) {
            await render(hbs`<CommandPalette @providers={{array this.newTabProvider}} @includeNavigation={{false}} />`);
            this.palette.openInNewTab();
            await settled();

            assert.dom('[role="dialog"]').hasAttribute('aria-label', 'Open in a new tab');
            assert.dom(INPUT).hasAttribute('placeholder', 'Open in a new tab…');
            await search('o');
            await click(findAll('[role="option"]')[0]);

            assert.deepEqual(this.workspace.calls, [['openTab', 'console.fleet-ops.orders', { models: [], query: { view: 'table' }, title: 'Orders' }]]);
            assert.deepEqual(this.router.transitions, [], 'the current tab stays where it is');
            assert.strictEqual(this.palette.mode, null, 'closing leaves new-tab mode');

            this.palette.open();
            await settled();
            assert.dom('[role="dialog"]').hasAttribute('aria-label', 'Search Fleetbase');
        });

        test('results with an action or onClick, or without a route, run as usual', async function (assert) {
            await render(hbs`<CommandPalette @providers={{array this.newTabProvider}} @includeNavigation={{false}} />`);
            for (const index of [1, 2, 3]) {
                this.palette.openInNewTab();
                await settled();
                await search('a');
                await click(findAll('[role="option"]')[index]);
            }

            assert.deepEqual(this.actions, ['assign']);
            assert.deepEqual(this.clicks, ['clicky']);
            assert.deepEqual(this.workspace.calls, []);
        });

        test('without the workspace service it navigates the current tab', async function (assert) {
            withoutService(this.owner, 'workspace');
            await render(hbs`<CommandPalette @providers={{array this.newTabProvider}} @includeNavigation={{false}} />`);
            this.palette.openInNewTab('mixed');
            await settled();
            assert.strictEqual(this.palette.scope, 'mixed');
            await search('o');
            await click(findAll('[role="option"]')[0]);

            assert.deepEqual(this.router.transitions, [['console.fleet-ops.orders', { queryParams: { view: 'table' } }]]);
        });
    });

    module('split mode (C2)', function (hooks) {
        hooks.beforeEach(function () {
            this.owner.register('service:workspace', WorkspaceStub);
            this.workspace = this.owner.lookup('service:workspace');
            this.splitProvider = {
                id: 'pages',
                label: 'Pages',
                search: () => [
                    { id: 'scheduler', title: 'Scheduler', route: 'console.fleet-ops.scheduler', query: { view: 'week' } },
                    { id: 'driver', title: 'Amara', route: 'console.fleet-ops.drivers', models: [{ id: 'd1' }] },
                    { id: 'broken', title: 'Broken', route: 'console.broken' },
                    { id: 'run', title: 'Run', action: () => this.actions.push('run') },
                ],
            };
        });

        test('openInSplit labels the dialog and a chosen page opens beside the current one', async function (assert) {
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            this.palette.openInSplit();
            await settled();

            assert.true(this.palette.isSplitMode);
            assert.dom('[role="dialog"]').hasAttribute('aria-label', 'Open beside this page');
            assert.dom(INPUT).hasAttribute('placeholder', 'Open beside this page…');
            assert.dom('[data-test-palette-beside-hint]').doesNotExist('split mode needs no Shift+Enter hint');
            await search('s');
            await click(findAll('[role="option"]')[0]);

            assert.deepEqual(this.workspace.calls, [['openSplit', '/fleet-ops/scheduler?view=week', { title: 'Scheduler' }]]);
            assert.deepEqual(this.router.transitions, [], 'the current page stays');
            assert.false(this.palette.isSplitMode, 'closing leaves split mode');
        });

        test('Shift+Enter opens the highlighted page beside the current one', async function (assert) {
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            this.palette.open();
            await settled();
            assert.dom('[data-test-palette-beside-hint]').hasText('⇧⏎ open beside');
            await search('a');
            await triggerKeyEvent(INPUT, 'keydown', 'ArrowDown');
            await triggerKeyEvent(INPUT, 'keydown', 'Enter', { shiftKey: true });

            assert.deepEqual(this.workspace.calls, [['openSplit', '/fleet-ops/drivers/d1', { title: 'Amara' }]]);
        });

        test('a page the router cannot name, and an action, run as usual', async function (assert) {
            this.actions = [];
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            for (const index of [2, 3]) {
                this.palette.openInSplit();
                await settled();
                await search('r');
                await click(findAll('[role="option"]')[index]);
            }

            assert.deepEqual(this.workspace.calls, []);
            assert.deepEqual(this.router.transitions, [['console.broken', { queryParams: {} }]]);
            assert.deepEqual(this.actions, ['run']);
        });

        test('without a workspace that splits, Shift+Enter just opens', async function (assert) {
            withoutService(this.owner, 'workspace');
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            this.palette.open();
            await settled();
            assert.dom('[data-test-palette-beside-hint]').doesNotExist();
            await search('s');
            await triggerKeyEvent(INPUT, 'keydown', 'Enter', { shiftKey: true });

            assert.deepEqual(this.router.transitions, [['console.fleet-ops.scheduler', { queryParams: { view: 'week' } }]]);
        });

        test('the mode shows on the scope row: beside this page, or a new tab', async function (assert) {
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            this.palette.openInSplit();
            await settled();
            assert.dom('[data-test-palette-mode]').hasText('⧉ Opens beside this page');
            this.palette.close();
            await settled();

            this.palette.openInNewTab();
            await settled();
            assert.dom('[data-test-palette-mode]').hasText('Opens in a new tab');
            this.palette.close();
            await settled();

            this.palette.open();
            await settled();
            assert.dom('[data-test-palette-mode]').doesNotExist();
        });

        test('"⧉ Beside" on a page row opens it beside the current page; actions and split mode have none', async function (assert) {
            this.actions = [];
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            this.palette.open();
            await settled();
            await search('r');

            const rows = findAll('.fb-command-palette-row');
            assert.deepEqual(
                rows.map((row) => Boolean(row.querySelector('[data-test-palette-open-beside]'))),
                [true, true, true, false],
                'pages offer it, an action does not'
            );
            assert.dom(rows[0].querySelector('[data-test-palette-open-beside]')).hasAttribute('title', 'Open Scheduler beside this page (⇧⏎)');

            await click(rows[1].querySelector('[data-test-palette-open-beside]'));
            assert.deepEqual(this.workspace.calls, [['openSplit', '/fleet-ops/drivers/d1', { title: 'Amara' }]]);
            assert.deepEqual(this.router.transitions, [], 'the row itself did not open the page');
            assert.false(this.palette.isOpen);

            this.palette.openInSplit();
            await settled();
            await search('r');
            assert.dom('[data-test-palette-open-beside]').doesNotExist('in split mode every row opens beside');
        });

        test('"↗ Tab" on a page row, or Cmd+Enter, opens it in a new tab, as from the sidebar; actions and the modes have none', async function (assert) {
            this.actions = [];
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            this.palette.open();
            await settled();
            assert.dom('[data-test-palette-tab-hint]').exists();
            await search('r');

            const rows = findAll('.fb-command-palette-row');
            assert.deepEqual(
                rows.map((row) => Boolean(row.querySelector('[data-test-palette-open-tab]'))),
                [true, true, true, false],
                'pages offer it, an action does not'
            );

            await click(rows[1].querySelector('[data-test-palette-open-tab]'));
            assert.deepEqual(this.workspace.calls, [['openTab', 'console.fleet-ops.drivers', { models: [{ id: 'd1' }], query: {}, title: 'Amara' }]]);
            assert.deepEqual(this.router.transitions, [], 'the row itself did not open the page');
            assert.false(this.palette.isOpen);

            this.workspace.calls.length = 0;
            this.palette.open();
            await settled();
            await search('s');
            await triggerKeyEvent(INPUT, 'keydown', 'Enter', { metaKey: true });
            assert.deepEqual(this.workspace.calls, [['openTab', 'console.fleet-ops.scheduler', { models: [], query: { view: 'week' }, title: 'Scheduler' }]]);

            this.palette.openInSplit();
            await settled();
            await search('r');
            assert.dom('[data-test-palette-open-tab]').doesNotExist('in split mode every row opens beside');
            assert.dom('[data-test-palette-tab-hint]').doesNotExist();
        });

        test('without a workspace that splits, rows have no "⧉ Beside"', async function (assert) {
            withoutService(this.owner, 'workspace');
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            this.palette.open();
            await settled();
            await search('s');
            assert.dom('[data-test-palette-open-beside]').doesNotExist();
        });

        test('Cmd+\\ opens the palette in split mode, only when the workspace can split', async function (assert) {
            await render(hbs`<CommandPalette @providers={{array this.splitProvider}} @includeNavigation={{false}} />`);
            await triggerKeyEvent(document, 'keydown', '\\', { metaKey: true });
            assert.true(this.palette.isOpen);
            assert.true(this.palette.isSplitMode);
            this.palette.close();
            await settled();

            withoutService(this.owner, 'workspace');
            await triggerKeyEvent(document, 'keydown', '\\', { ctrlKey: true });
            assert.false(this.palette.isOpen, 'nothing to split with');
        });
    });
});
