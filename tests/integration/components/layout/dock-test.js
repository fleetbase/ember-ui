import { registerSettingsScope } from '@fleetbase/ember-ui/utils/settings-page';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, focus, blur, triggerEvent, triggerKeyEvent, findAll, find, settled, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellStubs, stubHeaderMenuItems, stubModulePages } from '../../../helpers/shell-stubs';
import { modifierKeyLabel } from '@fleetbase/ember-ui/utils/shell';
import { setupShellTheme, eachShellTheme, renderShell } from '@fleetbase/ember-ui/test-support';

const ITEM = (id) => `[data-dock-item="${id}"]`;
const MOD = modifierKeyLabel();

function dockIds() {
    return findAll('.fb-dock-items [data-dock-item]').map((element) => element.dataset.dockItem);
}

async function pressCommand(key, extra = {}) {
    await triggerKeyEvent(document, 'keydown', key, { metaKey: true, ...extra });
}

module('Integration | Component | layout/dock', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.preferences = this.owner.lookup('service:dock-preferences');
        this.preferences.reset();
    });

    module('without the dock service', function (hooks) {
        setupShellStubs(hooks);

        test('it falls back to the header menu items, leaving out shortcuts', async function (assert) {
            stubHeaderMenuItems(this.owner, [
                { id: 'fleet-ops', title: 'Fleet-Ops', route: 'console.fleet-ops' },
                { id: 'fleet-ops-sc-orders', title: 'Orders', _isShortcut: true },
                { id: 'iam', title: 'IAM', route: 'console.iam' },
            ]);
            await render(hbs`<Layout::Dock />`);

            assert.deepEqual(dockIds(), ['fleet-ops', 'iam', '__all-apps']);
            assert.dom(ITEM('iam')).hasAttribute('aria-label', 'IAM').hasAttribute('aria-keyshortcuts', 'Meta+2 Control+2');
        });

        test('@items overrides the source', async function (assert) {
            stubHeaderMenuItems(this.owner, [{ id: 'iam', title: 'IAM' }]);
            this.items = [{ id: 'ledger', title: 'Ledger', route: 'console.ledger' }];
            await render(hbs`<Layout::Dock @items={{this.items}} />`);

            assert.deepEqual(dockIds(), ['ledger', '__all-apps']);
        });

        test('with no modules only "All apps" renders, and it takes the tab stop', async function (assert) {
            stubHeaderMenuItems(this.owner, []);
            await render(hbs`<Layout::Dock />`);

            assert.deepEqual(dockIds(), ['__all-apps']);
            assert.dom(ITEM('__all-apps')).hasAttribute('tabindex', '0');
        });

        test('the customizer explains it needs the dock service', async function (assert) {
            stubHeaderMenuItems(this.owner, []);
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('__all-apps'));

            assert.dom('.fb-dock-customizer-unavailable').exists();
        });
    });

    module('with the dock service', function (hooks) {
        setupShellStubs(hooks, { dock: true });

        module('its surface', function (hooks) {
            setupShellTheme(hooks);

            eachShellTheme((theme) => {
                test(`it sits in a glass pill sized to its items, like the context bar, in ${theme}`, async function (assert) {
                    // A bare chrome surface stands in for the context bar, which needs ember-core's context-bar service.
                    const shell = await renderShell(hbs`<Layout::Canvas><:chrome><div class="fb-chrome-surface surface-reference"></div><Layout::Dock /></:chrome></Layout::Canvas>`, {
                        theme,
                    });
                    const dock = getComputedStyle(shell.querySelector('.fb-dock'));
                    const bar = getComputedStyle(shell.querySelector('.surface-reference'));

                    assert.dom('.fb-dock').hasClass('fb-chrome-surface');
                    assert.notStrictEqual(dock.backgroundColor, 'rgba(0, 0, 0, 0)');
                    assert.strictEqual(dock.backgroundColor, bar.backgroundColor, 'the same surface as the context bar');
                    assert.strictEqual(dock.backdropFilter, bar.backdropFilter);
                    assert.strictEqual(dock.borderTopColor, bar.borderTopColor);
                    const items = shell.querySelector('.fb-dock-items').getBoundingClientRect();
                    assert.true(shell.querySelector('.fb-dock').getBoundingClientRect().height <= items.height + 16, 'sized to its items');
                });
            });
        });

        hooks.beforeEach(function () {
            this.dock = this.owner.lookup('service:dock');
            stubModulePages(this.owner, {
                panels: { 'fleet-ops': [{ title: 'Operations', items: [{ title: 'Orders', route: 'console.fleet-ops.operations.orders', icon: 'box' }] }] },
                items: { 'fleet-ops': [{ title: 'Settings', route: 'console.fleet-ops.settings' }] },
            });
        });

        test('it renders one icon button per module, in dock order, then "All apps"', async function (assert) {
            await render(hbs`<Layout::Dock class="extra" />`);

            assert.dom('nav.fb-dock').hasAttribute('aria-label', 'Modules').hasClass('extra').hasClass('is-left').hasClass('is-default').hasClass('shows-badges');
            assert.deepEqual(dockIds(), ['fleet-ops', 'storefront', 'ledger', '__all-apps']);
            assert.dom(ITEM('fleet-ops')).hasAttribute('aria-label', 'Fleet-Ops, 2 stale GPS', 'the status is part of the accessible name');
            assert.dom(ITEM('fleet-ops')).hasAttribute('aria-keyshortcuts', 'Meta+1 Control+1').hasAttribute('aria-controls', 'fb-dock-flyout');
            assert.dom(ITEM('fleet-ops')).hasClass('has-color');
            assert.dom(ITEM('ledger')).hasClass('has-color', 'a first-party module without a colour gets its theme token');
            assert.strictEqual(find(ITEM('fleet-ops')).style.getPropertyValue('--fb-module-color'), '#3b82f6');
            assert.dom(ITEM('fleet-ops')).hasAttribute('tabindex', '0', 'with nothing active the first module is the tab stop');
            assert.dom(ITEM('storefront')).hasAttribute('tabindex', '-1');
            assert.dom(ITEM('__all-apps')).hasAttribute('tabindex', '-1');
        });

        test('badges and status dots, unless turned off', async function (assert) {
            await render(hbs`<Layout::Dock />`);

            assert.dom(`${ITEM('fleet-ops')} .fb-dock-badge.is-warn`).hasText('2');
            assert.dom(`${ITEM('ledger')} .fb-dock-status-dot.is-error`).exists('a status without a badge shows a dot');
            assert.dom(`${ITEM('storefront')} .fb-dock-badge, ${ITEM('storefront')} .fb-dock-status-dot`).doesNotExist();

            this.dock.items = [{ id: 'x', title: 'X', badge: 3 }];
            await settled();
            assert.dom('.fb-dock-badge.is-info').hasText('3', 'a badge without a status is informational');

            this.preferences.update('showBadges', false);
            await settled();
            assert.dom('.fb-dock-badge').doesNotExist();
            assert.dom('nav.fb-dock').doesNotHaveClass('shows-badges');
        });

        test('the current module is filled, marked current and carries the indicator', async function (assert) {
            this.router.currentRouteName = 'console.storefront.orders';
            await render(hbs`<Layout::Dock />`);

            assert.dom(ITEM('storefront')).hasClass('is-active').hasAttribute('aria-current', 'page').hasAttribute('tabindex', '0');
            assert.dom(`${ITEM('storefront')} .fb-dock-indicator`).exists();
            assert.dom('.fb-dock-indicator').exists({ count: 1 });
            assert.dom(ITEM('fleet-ops')).doesNotHaveAttribute('aria-current');
        });

        test('a tooltip with name, shortcut and status shows on hover', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await triggerEvent(ITEM('fleet-ops'), 'mouseenter');

            assert.dom('[role="tooltip"]').exists({ count: 1 });
            assert.dom('.fb-dock-tooltip-name').hasText('Fleet-Ops');
            assert.dom('.fb-dock-tooltip-kbd').hasText(`${MOD}1`);
            assert.dom('.fb-dock-tooltip-status.is-warn').hasText('2 stale GPS');
            assert.dom(ITEM('fleet-ops')).hasAttribute('aria-describedby', find('[role="tooltip"]').id);

            const item = find(ITEM('fleet-ops')).getBoundingClientRect();
            // Where it lands on screen, even inside the dock's frosted glass (a containing block for fixed boxes).
            const tooltip = find('[role="tooltip"]').getBoundingClientRect();
            const off = (actual, expected) => Math.abs(actual - expected) < 1;
            assert.true(off(tooltip.left, item.right + 10), `to the right of the item (${tooltip.left} for ${item.right + 10})`);
            assert.true(off(tooltip.top + tooltip.height / 2, item.top + item.height / 2), `centred on it (${tooltip.top + tooltip.height / 2} for ${item.top + item.height / 2})`);

            await triggerEvent(ITEM('fleet-ops'), 'mouseleave');
            assert.dom('[role="tooltip"]').doesNotExist();
            assert.dom(ITEM('fleet-ops')).doesNotHaveAttribute('aria-describedby');
        });

        test('the tooltip also shows on keyboard focus, and follows it', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await focus(ITEM('storefront'));

            assert.dom('.fb-dock-tooltip-name').hasText('Storefront');
            assert.dom('.fb-dock-tooltip-status').doesNotExist('no status, no status line');
            assert.dom(ITEM('storefront')).hasAttribute('tabindex', '0', 'the focused module becomes the tab stop');

            await focus(ITEM('ledger'));
            assert.dom('.fb-dock-tooltip-name').hasText('Ledger');

            await blur(ITEM('ledger'));
            assert.dom('[role="tooltip"]').doesNotExist();
        });

        test('blurring a module does not hide another module’s tooltip', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await focus(ITEM('storefront'));
            await triggerEvent(ITEM('ledger'), 'mouseenter');
            await blur(ITEM('storefront'));

            assert.dom('.fb-dock-tooltip-name').hasText('Ledger');
        });

        test('a module past the ninth has no shortcut in its tooltip', async function (assert) {
            this.dock.items = Array.from({ length: 10 }, (_, index) => ({ id: `m${index}`, title: `Module ${index}` }));
            await render(hbs`<Layout::Dock />`);
            await triggerEvent(ITEM('m9'), 'mouseenter');

            assert.dom('.fb-dock-tooltip-kbd').doesNotExist();
            assert.dom(ITEM('m9')).doesNotHaveAttribute('aria-keyshortcuts');
        });

        test('↑, ↓, Home and End move focus between modules and wrap', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await focus(ITEM('fleet-ops'));

            await triggerKeyEvent(ITEM('fleet-ops'), 'keydown', 'ArrowDown');
            assert.dom(ITEM('storefront')).isFocused();
            await triggerKeyEvent(ITEM('storefront'), 'keydown', 'End');
            assert.dom(ITEM('__all-apps')).isFocused('"All apps" is part of the sequence');
            await triggerKeyEvent(ITEM('__all-apps'), 'keydown', 'ArrowDown');
            assert.dom(ITEM('fleet-ops')).isFocused('it wraps');
            await triggerKeyEvent(ITEM('fleet-ops'), 'keydown', 'ArrowUp');
            assert.dom(ITEM('__all-apps')).isFocused();
            await triggerKeyEvent(ITEM('__all-apps'), 'keydown', 'Home');
            assert.dom(ITEM('fleet-ops')).isFocused();
        });

        test('a module button survives the route change it starts, keeping focus and becoming current', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            const button = find(ITEM('fleet-ops'));

            await click(button);
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            await settled();

            assert.strictEqual(find(ITEM('fleet-ops')), button, 'the same element, not a re-rendered one');
            assert.dom(button).hasClass('is-active').hasClass('is-expanded').isFocused();
        });

        test('choosing a module navigates to it and opens its flyout', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            assert.dom('#fb-dock-flyout').exists().hasAttribute('hidden');

            await click(ITEM('fleet-ops'));
            assert.deepEqual(this.router.transitions, [['console.fleet-ops', { queryParams: {} }]]);
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden').hasAttribute('aria-label', 'Fleet-Ops pages');
            assert.dom(ITEM('fleet-ops')).hasAttribute('aria-expanded', 'true').hasClass('is-expanded');
            assert.dom('.fb-dock-flyout-title').hasText('Fleet-Ops');
            assert.dom('.fb-dock-flyout-group-title').hasText('Operations');
            assert.deepEqual(
                findAll('.fb-dock-flyout-page').map((page) => page.textContent.trim()),
                ['Orders', 'Settings']
            );

            await click(ITEM('fleet-ops'));
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden', 'a second click while its engine is still loading keeps the flyout open');
        });

        test('choosing the current module toggles its flyout without navigating', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            await render(hbs`<Layout::Dock />`);

            await click(ITEM('fleet-ops'));
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden');
            await click(ITEM('fleet-ops'));
            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
            assert.dom(ITEM('fleet-ops')).hasAttribute('aria-expanded', 'false');
            assert.deepEqual(this.router.transitions, [], 'the user stays on their page');
        });

        test('before its engine has booted, a module’s flyout lists its header shortcuts', async function (assert) {
            stubModulePages(this.owner, {});
            stubHeaderMenuItems(this.owner, [
                {
                    id: 'storefront-sc-products',
                    title: 'Products',
                    icon: 'box',
                    route: 'console.storefront.products',
                    view: 'storefront-sc-products',
                    _isShortcut: true,
                    _parentId: 'storefront',
                },
                { id: 'storefront-sc-orders', title: 'Orders', route: 'console.storefront.orders', _isShortcut: true, _parentId: 'storefront' },
            ]);
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('storefront'));

            assert.deepEqual(
                findAll('.fb-dock-flyout-page').map((page) => page.textContent.trim()),
                ['Products', 'Orders']
            );
            await click('.fb-dock-flyout-page');
            assert.deepEqual(this.router.transitions[1], ['console.storefront.products', { queryParams: {} }], 'no ?view= on an ordinary route');
        });

        test('→ opens the focused module’s flyout without navigating; Escape closes it and returns focus', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await focus(ITEM('fleet-ops'));
            await triggerKeyEvent(ITEM('fleet-ops'), 'keydown', 'ArrowRight');

            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden');
            assert.dom('[role="tooltip"]').doesNotExist('the tooltip gives way to the flyout');
            assert.deepEqual(this.router.transitions, []);

            await triggerKeyEvent(ITEM('fleet-ops'), 'keydown', 'Escape');
            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
            assert.dom(ITEM('fleet-ops')).isFocused();
        });

        test('→ on "All apps" and other keys do nothing; Escape with no flyout only hides the tooltip', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await focus(ITEM('__all-apps'));
            await triggerKeyEvent(ITEM('__all-apps'), 'keydown', 'ArrowRight');
            await triggerKeyEvent(ITEM('__all-apps'), 'keydown', 'A');
            assert.dom('#fb-dock-flyout').hasAttribute('hidden');

            await focus(ITEM('ledger'));
            assert.dom('[role="tooltip"]').exists();
            await triggerKeyEvent(ITEM('ledger'), 'keydown', 'Escape');
            assert.dom('[role="tooltip"]').doesNotExist();
            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
        });

        test('the flyout’s close button returns focus to its module', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('storefront'));
            await click('.fb-dock-flyout-close');

            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
            assert.dom(ITEM('storefront')).isFocused();
        });

        test('a page in the flyout navigates and closes the flyout', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('fleet-ops'));
            await click('.fb-dock-flyout-page');

            assert.deepEqual(this.router.transitions[1], ['console.fleet-ops.operations.orders', { queryParams: {} }]);
            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
        });

        test('pinned, the flyout stays open on the current module as a rail', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            await render(hbs`<Layout::Dock />`);
            assert.dom('#fb-dock-flyout').hasAttribute('hidden', '', 'closed until opened or pinned');

            await click(ITEM('fleet-ops'));
            await click('.fb-dock-flyout-pin');
            assert.true(this.preferences.pinRail, 'pinning is remembered');
            assert.dom('.fb-dock-flyout-pin').hasAttribute('aria-pressed', 'true').hasAttribute('aria-label', 'Unpin pages rail');

            await click(ITEM('fleet-ops'));
            assert.dom('#fb-dock-flyout').hasClass('is-pinned').doesNotHaveAttribute('hidden', 'choosing the module again leaves the rail open');

            await click('.fb-dock-flyout-page');
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden', 'opening a page leaves the rail open');

            await click(ITEM('storefront'));
            assert.dom('.fb-dock-flyout-title').hasText('Storefront', 'another module opens over the rail');
            await click('.fb-dock-flyout-close');
            assert.dom('.fb-dock-flyout-title').hasText('Fleet-Ops', 'closing it goes back to the rail');

            await click('.fb-dock-flyout-close');
            assert.false(this.preferences.pinRail, 'closing the rail unpins it');
            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
            assert.dom(ITEM('fleet-ops')).isFocused();
        });

        test('pinned with no current module, the rail stays closed', async function (assert) {
            this.preferences.update('pinRail', true);
            await render(hbs`<Layout::Dock />`);

            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
            assert.dom('.fb-dock-flyout-title').doesNotExist();
            assert.dom('#fb-dock-flyout').hasAttribute('aria-label', 'Module pages');
        });

        test('on a settings page the module’s settings rail takes the pinned rail’s place (B1)', async function (assert) {
            this.preferences.update('pinRail', true);
            this.router.currentRouteName = 'console.fleet-ops.settings';
            await render(hbs`<Layout::Dock />`);

            assert.dom('.fb-settings-rail').hasAttribute('aria-label', 'Fleet-Ops settings');
            assert.dom('.fb-settings-rail-page.is-current').hasText('Settings', 'only the settings pages, the current one marked');
            assert.dom('#fb-dock-flyout').hasAttribute('hidden', '', 'the pinned pages rail steps aside');

            await click(ITEM('fleet-ops'));
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden', 'the module’s pages still open over it');
            assert.dom('.fb-settings-rail').exists();
            await click('.fb-dock-flyout-close');

            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            await settled();
            assert.dom('.fb-settings-rail').doesNotExist('off the settings, no settings rail');
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden', 'and the pinned rail is back');

            this.router.currentRouteName = 'console.storefront.settings';
            await settled();
            assert.dom('.fb-settings-rail').doesNotExist('a module that registers no settings pages has none');
        });

        test('on settings that belong to no module, the registered scope’s rail shows (B1)', async function (assert) {
            const undo = registerSettingsScope('console.account', { title: 'Account', pages: () => [{ title: 'Profile', route: 'console.account.index', icon: 'user' }] });
            this.router.currentRouteName = 'console.account.index';
            await render(hbs`<Layout::Dock />`);

            assert.dom('.fb-settings-rail').hasAttribute('aria-label', 'Account settings');
            assert.dom('.fb-settings-rail-page.is-current').hasText('Profile');
            assert.dom('[data-test-settings-rail-module]').doesNotExist('no module menu to go back to');

            this.router.currentRouteName = 'console.settings.index';
            await settled();
            assert.dom('.fb-settings-rail').doesNotExist('a settings route with neither a module nor a scope has none');
            undo();
        });

        test('the adapter element is always present, and shown only on the current module', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops';
            await render(hbs`<Layout::Dock /><Layout::YieldSidebar><a class="engine-link">Legacy page</a></Layout::YieldSidebar>`);

            assert.dom('#fb-dock-flyout #sidebar-menu-items').exists({ count: 1 }).hasAttribute('hidden');
            assert.dom('#sidebar-menu-items .engine-link').hasText('Legacy page', 'Layout::YieldSidebar lands inside the flyout');

            await click(ITEM('fleet-ops'));
            assert.dom('#sidebar-menu-items').doesNotHaveAttribute('hidden', 'open on the current module');

            await click(ITEM('storefront'));
            assert.dom('#sidebar-menu-items').hasAttribute('hidden', '', 'another module’s flyout does not show the current engine’s sidebar');
        });

        test('once the engine’s sidebar is in the adapter, it replaces the flyout’s filter and pages', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops';
            this.set('engineBooted', false);
            await render(hbs`<Layout::Dock />{{#if this.engineBooted}}<Layout::YieldSidebar><a class="engine-link">Legacy page</a></Layout::YieldSidebar>{{/if}}`);
            await click(ITEM('fleet-ops'));
            assert.dom('.fb-dock-flyout-filter-input').exists('the flyout lists the pages until the engine renders');
            assert.dom('.fb-dock-flyout-page').exists({ count: 2 });

            this.set('engineBooted', true);
            await waitUntil(() => !find('.fb-dock-flyout-filter-input'));
            assert.dom('.fb-dock-flyout-page').doesNotExist();
            assert.dom('#sidebar-menu-items .engine-link').isVisible('the engine’s own sidebar is the page list');

            await click(ITEM('storefront'));
            assert.dom('.fb-dock-flyout-filter-input').exists('another module’s flyout keeps its own pages');

            this.set('engineBooted', false);
            await click(ITEM('fleet-ops'));
            await waitUntil(() => find('.fb-dock-flyout-filter-input'));
            assert.dom('.fb-dock-flyout-page').exists({ count: 2 }, 'they come back when the engine sidebar goes');
        });

        test('a flyout whose module disappears closes', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('ledger'));
            this.dock.items = this.dock.items.filter((item) => item.id !== 'ledger');
            await settled();

            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
        });

        test('open on hover opens the flyout after a short rest, and leaving cancels it', async function (assert) {
            this.preferences.update('openOnHover', true);
            await render(hbs`<Layout::Dock />`);

            // Not awaited: settling would wait out the delay.
            triggerEvent(ITEM('storefront'), 'mouseenter');
            await triggerEvent(ITEM('storefront'), 'mouseleave');
            assert.dom('#fb-dock-flyout').hasAttribute('hidden', '', 'leaving before the delay cancels it');

            triggerEvent(ITEM('ledger'), 'mouseenter');
            await waitUntil(() => !find('#fb-dock-flyout').hidden);
            assert.dom('.fb-dock-flyout-title').hasText('Ledger');
            assert.deepEqual(this.router.transitions, [], 'hovering never navigates');
        });

        test('without open on hover, hovering never opens the flyout', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            await triggerEvent(ITEM('ledger'), 'mouseenter');

            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
        });

        test('⌘1–⌘9 jump to modules in dock order and ⌘0 opens "All apps"', async function (assert) {
            await render(hbs`<Layout::Dock />`);

            await pressCommand('2');
            assert.deepEqual(this.router.transitions, [['console.storefront', { queryParams: {} }]]);

            await triggerKeyEvent(document, 'keydown', '3', { ctrlKey: true });
            assert.deepEqual(this.router.transitions[1], ['console.ledger', { queryParams: {} }], 'Ctrl works too');

            await pressCommand('9');
            await pressCommand('1', { shiftKey: true });
            await pressCommand('1', { altKey: true });
            await pressCommand('K');
            await triggerKeyEvent(document, 'keydown', '1');
            assert.strictEqual(this.router.transitions.length, 2, 'no module, other modifiers, other keys and no modifier are ignored');

            await pressCommand('0');
            assert.dom('[role="dialog"].fb-dock-customizer').exists();
            assert.dom(ITEM('__all-apps')).hasAttribute('aria-expanded', 'true');

            await click('.fb-dock-customizer-cancel');
            assert.dom('.fb-dock-customizer').doesNotExist();
        });

        test('it stops listening for shortcuts when destroyed', async function (assert) {
            this.set('show', true);
            await render(hbs`{{#if this.show}}<Layout::Dock />{{/if}}`);
            this.set('show', false);
            await pressCommand('1');

            assert.deepEqual(this.router.transitions, []);
        });

        test('position and size preferences restyle the dock', async function (assert) {
            this.preferences.update('position', 'right');
            this.preferences.update('size', 'compact');
            this.router.currentRouteName = 'console.fleet-ops';
            await render(hbs`<Layout::Dock />`);

            assert.dom('nav.fb-dock').hasClass('is-right').hasClass('is-compact');
            assert.strictEqual(getComputedStyle(find('nav.fb-dock')).width, '42px');
            assert.strictEqual(getComputedStyle(find(ITEM('fleet-ops'))).width, '32px');
        });

        test('the dock is sized to its items and floats below the context bar', async function (assert) {
            await render(hbs`<Layout::Canvas><:chrome><Layout::Dock /></:chrome></Layout::Canvas>`);
            const dock = find('nav.fb-dock');

            assert.strictEqual(getComputedStyle(dock).width, '48px');
            assert.strictEqual(getComputedStyle(dock).top, '64px', 'the canvas top inset');
            assert.strictEqual(getComputedStyle(find(ITEM('fleet-ops'))).height, '38px', '38px targets');
        });

        test('locked modules are flagged for the customizer', async function (assert) {
            this.dock.lockedIds = ['fleet-ops'];
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('__all-apps'));

            assert.dom('[data-dock-row="fleet-ops"] .fb-dock-customizer-remove').isDisabled();
        });
    });
});
