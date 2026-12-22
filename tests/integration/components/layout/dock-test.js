import { registerSettingsScope } from '@fleetbase/ember-ui/utils/settings-page';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, focus, blur, triggerEvent, triggerKeyEvent, findAll, find, settled, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { setupShellStubs, setupWithoutServices, stubHeaderMenuItems, stubModulePages } from '../../../helpers/shell-stubs';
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
        // Whatever the size of the test window: unpinned unless a test says so.
        this.preferences.isWide = false;
    });

    module('without the dock service', function (hooks) {
        setupShellStubs(hooks);
        setupWithoutServices(hooks, 'dock');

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
            await click('.fb-dock-apps-customize');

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
            assert.dom('#fb-dock-flyout').hasAttribute('hidden', '', 'choosing the module again closes the rail');
            await click(ITEM('fleet-ops'));
            assert.dom('#fb-dock-flyout').hasClass('is-pinned').doesNotHaveAttribute('hidden', 'and opens it again');

            await click('.fb-dock-flyout-page');
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden', 'opening a page leaves the rail open');

            await click(ITEM('storefront'));
            assert.dom('.fb-dock-flyout-title').hasText('Storefront', 'another module opens over the rail');
            await click('.fb-dock-flyout-close');
            assert.dom('.fb-dock-flyout-title').hasText('Fleet-Ops', 'closing it goes back to the rail');

            await click('.fb-dock-flyout-close');
            assert.true(this.preferences.pinRail, 'closing the rail keeps it pinned for the next time');
            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
            assert.dom(ITEM('fleet-ops')).isFocused();
        });

        test('on a wide window a menu opens pinned, and closing it does not change that', async function (assert) {
            this.preferences.isWide = true;
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            await render(hbs`<Layout::Dock />`);
            assert.dom('#fb-dock-flyout').hasAttribute('hidden', '', 'closed until the user opens it');

            await click(ITEM('fleet-ops'));
            assert.dom('#fb-dock-flyout').hasClass('is-pinned').doesNotHaveAttribute('hidden');
            await click('.fb-dock-flyout-page');
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden', 'opening a page leaves it open');
            await click('.fb-dock-flyout-close');
            assert.dom('#fb-dock-flyout').hasAttribute('hidden');
            assert.true(this.preferences.isRailPinned);

            await click(ITEM('storefront'));
            this.router.land('console.storefront.products');
            await settled();
            assert.dom('.fb-dock-flyout-title').hasText('Storefront');
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden', 'landing in the module opened keeps its menu');

            await click('.fb-dock-flyout-pin');
            assert.false(this.preferences.isRailPinned);
            assert.dom('#fb-dock-flyout').doesNotHaveClass('is-pinned').doesNotHaveAttribute('hidden', 'unpinned, it stays open over the page');
        });

        test('collapsing the menu pins it as a strip of icons; expanding brings it back', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('fleet-ops'));

            await click('[data-test-dock-flyout-collapse]');
            assert.true(this.preferences.pinRail, 'a strip stays, so it is pinned');
            assert.strictEqual(this.preferences.settingsRail, 'collapsed', 'shared with the settings menu');
            assert.dom('#fb-dock-flyout').hasClass('is-collapsed').doesNotHaveAttribute('hidden');
            assert.dom('.fb-dock-flyout-strip .fb-dock-flyout-page').exists();
            assert.strictEqual(findAll('.fb-dock-flyout-strip .fb-dock-flyout-page').length, 1, 'only the section of the page');

            await click('[data-test-dock-flyout-more]');
            assert.strictEqual(findAll('.fb-dock-flyout-strip .fb-dock-flyout-page').length, 2, 'every section, when asked for');
            await click('[data-test-dock-flyout-more]');
            assert.strictEqual(findAll('.fb-dock-flyout-strip .fb-dock-flyout-page').length, 1);

            await click('[data-test-dock-flyout-collapse]');
            assert.strictEqual(this.preferences.settingsRail, 'open');
            assert.dom('#fb-dock-flyout').doesNotHaveClass('is-collapsed');
        });

        test('pinning while another module’s menu is open keeps that menu open over the rail', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('storefront'));
            assert.dom('.fb-dock-flyout-title').hasText('Storefront');

            await click('.fb-dock-flyout-pin');
            assert.true(this.preferences.isRailPinned);
            assert.dom('.fb-dock-flyout-title').hasText('Storefront', 'not the rail’s own module');
            assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden');
        });

        test('collapsing a pinned menu only opens the rail: pinning stays the default it was', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            this.preferences.update('pinRail', true);
            this.preferences.update('railOpen', false);
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('fleet-ops'));
            await click('[data-test-dock-flyout-collapse]');

            assert.true(this.preferences.railOpen);
            assert.strictEqual(this.preferences.settingsRail, 'collapsed');
        });

        test('landing somewhere no module owns leaves the rail as it was', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            this.preferences.update('pinRail', true);
            await render(hbs`<Layout::Dock />`);

            this.router.land('console.account');
            await settled();
            assert.dom(`${ITEM('fleet-ops')}[aria-current]`).doesNotExist('no module is current');
        });

        test('pinned, the rail follows the module the user lands in, however they got there', async function (assert) {
            this.router.currentRouteName = 'console.fleet-ops.operations.orders';
            this.preferences.update('pinRail', true);
            await render(hbs`<Layout::Dock />`);
            assert.dom('.fb-dock-flyout-title').hasText('Fleet-Ops');

            await click(ITEM('storefront'));
            assert.dom('.fb-dock-flyout-title').hasText('Storefront', 'choosing a module shows its pages at once');
            this.router.land('console.storefront.products');
            await settled();
            assert.dom('.fb-dock-flyout-title').hasText('Storefront', 'and the rail keeps them once there');
            await click('.fb-dock-flyout-close');
            assert.dom('#fb-dock-flyout').hasAttribute('hidden', '', 'it is the rail now, not a module opened over it');

            this.preferences.update('pinRail', true);
            this.router.land('console.fleet-ops.operations.orders');
            await settled();
            assert.dom('.fb-dock-flyout-title').hasText('Fleet-Ops', 'a taskbar tab, the palette or a link: the rail follows too');

            await click(ITEM('storefront'));
            this.router.land('console.fleet-ops.operations.drivers');
            await settled();
            assert.dom('.fb-dock-flyout-title').hasText('Storefront', 'moving within the module keeps a module opened over the rail');

            this.router.land('console.ledger');
            await settled();
            assert.dom('#fb-dock-flyout').hasClass('is-pinned');
            assert.dom('.fb-dock-flyout-title').hasText('Ledger', 'landing in another module gives it the rail');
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
            assert.dom('[role="dialog"].fb-dock-apps').exists();
            assert.dom(ITEM('__all-apps')).hasAttribute('aria-expanded', 'true');

            await pressCommand('0');
            assert.dom('.fb-dock-apps').doesNotExist('again closes it');
        });

        module('"All apps"', function () {
            const APP = (id) => `.fb-dock-apps [data-app="${id}"]`;
            const appIds = (list) => findAll(`.fb-dock-apps-list[aria-label="${list}"] [data-app]`).map((element) => element.dataset.app);

            test('it lists the dock\'s modules, then those left out of it as "More apps"', async function (assert) {
                await render(hbs`<Layout::Dock />`);
                await click(ITEM('__all-apps'));

                assert.deepEqual(appIds('In the dock'), ['fleet-ops', 'storefront', 'ledger']);
                assert.deepEqual(appIds('More apps'), ['pallet', 'iam']);
                assert.dom('.fb-dock-apps-search input').isFocused('the search takes focus');
                assert.dom(`${APP('storefront')} kbd`).hasText(`${MOD}2`);
                assert.dom(`${APP('ledger')} .fb-dock-apps-note`).hasText('2 invoices overdue');
            });

            test('a module left out of the dock opens its page, and the launcher closes', async function (assert) {
                await render(hbs`<Layout::Dock />`);
                await click(ITEM('__all-apps'));
                await click(APP('pallet'));

                assert.deepEqual(this.router.transitions, [['console.pallet', { queryParams: {} }]]);
                assert.dom('.fb-dock-apps').doesNotExist();
            });

            test('a module left out of the dock still has its menu: opened from All apps, and pinned as the rail', async function (assert) {
                await render(hbs`<Layout::Dock />`);
                await click(ITEM('__all-apps'));
                await click(APP('pallet'));

                assert.dom('#fb-dock-flyout').doesNotHaveAttribute('hidden', 'its menu opens with it');
                assert.dom('.fb-dock-flyout-title').hasText('Pallet');
                assert.dom(ITEM('pallet')).doesNotExist('though it is still not in the dock');

                await click('.fb-dock-flyout-close');
                assert.dom(ITEM('__all-apps')).isFocused('closing it returns focus to All apps, its way back');
                this.preferences.update('pinRail', true);
                this.router.land('console.pallet');
                await settled();
                assert.dom('.fb-dock-flyout-title').hasText('Pallet', 'pinned, the rail shows it once there');
            });

            test('a module in the dock opens as if chosen there', async function (assert) {
                await render(hbs`<Layout::Dock />`);
                await click(ITEM('__all-apps'));
                await click(APP('storefront'));

                assert.deepEqual(this.router.transitions, [['console.storefront', { queryParams: {} }]]);
                assert.dom('.fb-dock-apps').doesNotExist();
            });

            test('searching narrows both lists, and Enter opens the first match', async function (assert) {
                await render(hbs`<Layout::Dock />`);
                await click(ITEM('__all-apps'));

                await fillIn('.fb-dock-apps-search input', 'pal');
                assert.deepEqual(appIds('In the dock'), []);
                assert.deepEqual(appIds('More apps'), ['pallet']);

                await triggerKeyEvent('.fb-dock-apps-search input', 'keydown', 'Enter');
                assert.deepEqual(this.router.transitions, [['console.pallet', { queryParams: {} }]]);
            });

            test('a search with no match says so, and Enter does nothing', async function (assert) {
                await render(hbs`<Layout::Dock />`);
                await click(ITEM('__all-apps'));
                await fillIn('.fb-dock-apps-search input', 'zzz');

                assert.dom('.fb-dock-apps-empty').hasText('No app matches “zzz”.');
                await triggerKeyEvent('.fb-dock-apps-search input', 'keydown', 'Enter');
                assert.deepEqual(this.router.transitions, []);
                assert.dom('.fb-dock-apps').exists();
            });

            test('Escape, the close button and a click outside close it', async function (assert) {
                await render(hbs`<Layout::Dock />`);

                await click(ITEM('__all-apps'));
                await triggerKeyEvent('.fb-dock-apps', 'keydown', 'Escape');
                assert.dom('.fb-dock-apps').doesNotExist('Escape');

                await click(ITEM('__all-apps'));
                await click('.fb-dock-apps-header [aria-label="Close"]');
                assert.dom('.fb-dock-apps').doesNotExist('close');

                await click(ITEM('__all-apps'));
                await triggerEvent('.fb-dock-apps-backdrop', 'pointerdown');
                assert.dom('.fb-dock-apps').doesNotExist('outside');
            });

            test('"Customize dock" opens the customizer as a panel beside it, and again closes it', async function (assert) {
                await render(hbs`<Layout::Dock />`);
                await click(ITEM('__all-apps'));
                await click('.fb-dock-apps-customize');

                assert.dom('.fb-dock-apps').exists('All apps stays open');
                assert.dom('[role="dialog"].fb-dock-customizer').exists();
                assert.dom('.fb-dock-apps-customize').hasAttribute('aria-expanded', 'true');

                await click('.fb-dock-apps-customize');
                assert.dom('.fb-dock-customizer').doesNotExist('again closes it');

                await click('.fb-dock-apps-customize');
                await click('.fb-dock-customizer-cancel');
                assert.dom('.fb-dock-customizer').doesNotExist('Cancel closes only the customizer');
                assert.dom('.fb-dock-apps').exists();

                await click('.fb-dock-apps-customize');
                await triggerKeyEvent('.fb-dock-customizer', 'keydown', 'Escape');
                assert.dom('.fb-dock-customizer').doesNotExist('so does Escape in it');
                assert.dom('.fb-dock-apps').exists();

                await click('.fb-dock-apps-customize');
                await triggerEvent('.fb-dock-apps-backdrop', 'pointerdown');
                assert.dom('.fb-dock-customizer').doesNotExist('a click outside closes both');
                assert.dom('.fb-dock-apps').doesNotExist();
            });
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
            await click('.fb-dock-apps-customize');

            assert.dom('[data-dock-row="fleet-ops"] .fb-dock-customizer-remove').isDisabled();
        });
    });

    module('auto-hide', function (hooks) {
        setupShellStubs(hooks, { dock: true });

        hooks.beforeEach(function () {
            this.preferences.update('autoHide', true);
        });

        // Dispatched directly, not with triggerEvent: that waits for the run loop's timers, so the
        // reveal delay would always have passed before the pointer leaves.
        const pointer = (element, type, init = {}) => element.dispatchEvent(new PointerEvent(type, { bubbles: false, ...init }));
        const nav = () => find('nav.fb-dock');
        const edge = () => find('.fb-dock-edge');

        test('the dock is tucked away until the pointer rests on its edge, then slides back once it leaves', async function (assert) {
            await render(hbs`<Layout::Dock />`);

            assert.dom(nav()).hasClass('is-auto-hide').hasClass('is-tucked');
            assert.dom(edge()).hasClass('is-left').hasAttribute('aria-hidden', 'true');
            assert.strictEqual(edge().id, `${nav().id}-edge`, 'the strip is named after the dock');

            await triggerEvent(edge(), 'pointerenter');
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'brought in once the pointer rested on the edge');

            await triggerEvent(edge(), 'pointerenter');
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'entering again while it is in changes nothing');

            await triggerEvent(nav(), 'pointerleave');
            assert.dom(nav()).hasClass('is-tucked', 'away again shortly after the pointer leaves');
        });

        test('leaving the edge towards the dock brings it in at once; passing by leaves it out', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            const rect = edge().getBoundingClientRect();

            pointer(edge(), 'pointerenter');
            pointer(edge(), 'pointerleave', { clientX: rect.left - 5 });
            await settled();
            assert.dom(nav()).hasClass('is-tucked', 'out the other way before the delay: a pointer passing by');

            pointer(edge(), 'pointerenter');
            pointer(edge(), 'pointerleave', { clientX: rect.right + 5 });
            await waitUntil(() => !nav().classList.contains('is-tucked'));
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'inwards: in at once');
            await settled();
            assert.dom(nav()).hasClass('is-tucked', 'and away again, as the pointer is not on it');
        });

        test('on the right, inwards is to the left, and tooltips open to the left', async function (assert) {
            this.preferences.update('position', 'right');
            await render(hbs`<Layout::Dock />`);
            const rect = edge().getBoundingClientRect();
            assert.dom(edge()).hasClass('is-right');

            await triggerEvent(ITEM('fleet-ops'), 'mouseenter');
            assert.dom('.fb-dock-tooltip').hasClass('is-left', 'towards the middle of the screen');
            await triggerEvent(ITEM('fleet-ops'), 'mouseleave');

            pointer(edge(), 'pointerenter');
            pointer(edge(), 'pointerleave', { clientX: rect.right + 5 });
            await settled();
            assert.dom(nav()).hasClass('is-tucked', 'to the right is away from the dock');

            pointer(edge(), 'pointerenter');
            pointer(edge(), 'pointerleave', { clientX: rect.left - 5 });
            await waitUntil(() => !nav().classList.contains('is-tucked'));
            assert.dom(nav()).doesNotHaveClass('is-tucked');
        });

        test('the pointer or focus on the dock brings it in and keeps it there', async function (assert) {
            await render(hbs`<Layout::Dock />`);

            await triggerEvent(nav(), 'pointerenter');
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'the pointer on the dock itself');
            await triggerEvent(nav(), 'pointerleave');
            assert.dom(nav()).hasClass('is-tucked');

            await focus(ITEM('fleet-ops'));
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'keyboard focus brings it in');
            // A focusout that keeps focus within, then the hide check while focus is still inside.
            await triggerEvent(nav(), 'focusout', { relatedTarget: null });
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'focus inside the dock keeps it in');
            await triggerEvent(nav(), 'focusout', { relatedTarget: find(ITEM('storefront')) });
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'focus moving within the dock hides nothing');

            await blur(ITEM('fleet-ops'));
            assert.dom(nav()).hasClass('is-tucked', 'focus gone: away it goes');
        });

        test('an open flyout or customizer keeps it in', async function (assert) {
            await render(hbs`<Layout::Dock />`);

            await click(ITEM('fleet-ops'));
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'the flyout holds it');

            await click(ITEM('fleet-ops'));
            await click(ITEM('__all-apps'));
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'All apps holds it');
            await click('.fb-dock-apps-customize');
            assert.dom(nav()).doesNotHaveClass('is-tucked', 'the customizer holds it');
        });

        test('without auto-hide there is no edge, and leaving the dock hides nothing', async function (assert) {
            this.preferences.update('autoHide', false);
            await render(hbs`<Layout::Dock />`);

            assert.dom('.fb-dock-edge').doesNotExist();
            await triggerEvent(nav(), 'pointerenter');
            await triggerEvent(nav(), 'pointerleave');
            assert.dom(nav()).doesNotHaveClass('is-tucked').doesNotHaveClass('is-auto-hide');
        });
    });

    module('pinned modules and focus', function (hooks) {
        setupShellStubs(hooks, { dock: true });

        hooks.beforeEach(function () {
            this.dock = this.owner.lookup('service:dock');
        });

        test('Extensions hidden before it was pinned comes back, last, and is never listed twice', async function (assert) {
            const extensions = { id: 'registry-bridge', title: 'Extensions', route: 'console.extensions' };
            this.dock.items = [{ id: 'fleet-ops', title: 'Fleet-Ops', route: 'console.fleet-ops' }];
            this.dock.hiddenItems = [extensions, { id: 'iam', title: 'IAM', route: 'console.iam' }];
            await render(hbs`<Layout::Dock />`);
            assert.deepEqual(dockIds(), ['fleet-ops', 'registry-bridge', '__all-apps'], 'a hidden pinned module shows; other hidden ones do not');

            this.dock.items = [extensions, { id: 'fleet-ops', title: 'Fleet-Ops', route: 'console.fleet-ops' }];
            await settled();
            assert.deepEqual(dockIds(), ['fleet-ops', 'registry-bridge', '__all-apps'], 'shown and hidden: once, still last');
        });

        test('under a console lock a module left out of the dock that the lock shuts says why', async function (assert) {
            let reason = 'Subscription ended';
            this.owner.unregister('service:console-lock');
            this.owner.register(
                'service:console-lock',
                class extends Service {
                    isLocked = true;
                    get reason() {
                        return reason;
                    }
                    allows(route) {
                        return route === 'console.fleet-ops';
                    }
                }
            );
            this.dock.items = [{ id: 'fleet-ops', title: 'Fleet-Ops', route: 'console.fleet-ops' }];
            this.dock.hiddenItems = [{ id: 'iam', title: 'IAM', route: 'console.iam' }];
            await render(hbs`<Layout::Dock />`);
            await click(ITEM('__all-apps'));
            assert.dom('[data-app="iam"]').hasAttribute('aria-disabled', 'true').containsText('Subscription ended');

            reason = '';
            this.dock.hiddenItems = [{ id: 'iam', title: 'IAM', route: 'console.iam' }];
            await settled();
            assert.dom('[data-app="iam"]').containsText('Not available', 'a lock that gives no reason');
        });

        test('focus that is not keyboard focus shows no tooltip', async function (assert) {
            await render(hbs`<Layout::Dock />`);
            const item = find(ITEM('fleet-ops'));
            // As after a click: the browser does not match :focus-visible.
            item.matches = (selector) => (selector === ':focus-visible' ? false : Element.prototype.matches.call(item, selector));
            await focus(item);
            assert.dom('[role="tooltip"]').doesNotExist();
        });
    });
});
