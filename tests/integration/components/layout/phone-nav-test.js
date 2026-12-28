import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, find, findAll, settled, triggerEvent, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { registerSettingsScope } from '@fleetbase/ember-ui/utils/settings-page';
import { setupShellStubs, setupWithoutServices, stubHeaderMenuItems, stubModulePages, withoutService } from '../../../helpers/shell-stubs';

class WorkspaceStub extends Service {
    @tracked tabs = [{ id: 'a', title: 'Orders · Map', status: 'live' }, { id: 'b', title: 'FLE123', status: 'warn' }, { id: 'c', title: 'Home', pinned: true }, { id: 'd' }];
    @tracked activeTab = this.tabs[0];
    activeWorkspace = { name: 'Morning dispatch' };
    focused = [];

    focusTab(id) {
        this.focused.push(id);
    }

    closeTab(id) {
        this.tabs = this.tabs.filter((tab) => tab.id !== id);
    }
}

const MODULES = [
    { id: 'fleet-ops', title: 'Fleet-Ops', icon: 'route', route: 'console.fleet-ops' },
    { id: 'ledger', title: 'Ledger', icon: 'book', route: 'console.ledger' },
];

module('Integration | Component | layout/phone-nav (M1)', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);
    // Unless a test registers one, the modules come from the header menu items, as in a host without a dock.
    setupWithoutServices(hooks, 'dock');

    hooks.beforeEach(function () {
        this.owner.register('service:workspace', WorkspaceStub);
        this.workspace = this.owner.lookup('service:workspace');
        this.palette = this.owner.lookup('service:command-palette');
        this.paletteCalls = [];
        this.palette.open = () => this.paletteCalls.push('open');
        this.palette.openInNewTab = () => this.paletteCalls.push('new-tab');
        stubHeaderMenuItems(this.owner, MODULES);
        stubModulePages(this.owner, {
            panels: {
                'fleet-ops': [
                    {
                        title: 'Operations',
                        items: [
                            { id: 'orders', title: 'Orders', route: 'console.fleet-ops.operations.orders', badge: 57 },
                            { id: 'scheduler', title: 'Scheduler', route: 'console.fleet-ops.operations.scheduler' },
                        ],
                    },
                ],
            },
        });
        this.router.currentRouteName = 'console.fleet-ops.operations.orders.index';
    });

    test('the tab bar names the current module and counts the tabs', async function (assert) {
        await render(hbs`<Layout::PhoneNav />`);

        assert.dom('[data-test-phone-tab-module]').hasText('Fleet-Ops').hasClass('is-current');
        assert.dom('[data-test-phone-tab-tabs]').hasAttribute('aria-label', 'Tabs, 4 open');
        assert.dom('[data-test-phone-tab-tabs] .fb-phone-tab-badge').hasText('4');
        assert.dom('.fb-phone-sheet').doesNotExist();
    });

    test('without a current module the first tab reads Apps', async function (assert) {
        this.router.currentRouteName = 'console.home';
        await render(hbs`<Layout::PhoneNav />`);

        assert.dom('[data-test-phone-tab-module]').hasText('Apps');
    });

    test('"Go to" lists the modules and the current one\'s pages, and a page navigates', async function (assert) {
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-module]');

        assert.dom('[data-test-phone-goto]').exists();
        assert.dom('[data-test-phone-tab-module]').hasAttribute('aria-expanded', 'true');
        assert.dom('[data-test-phone-module="fleet-ops"]').hasAttribute('aria-pressed', 'true');
        assert.deepEqual(
            findAll('[data-test-phone-page]').map((page) => page.textContent.replace(/\s+/g, ' ').trim()),
            ['Orders 57', 'Scheduler']
        );
        assert.dom('[data-test-phone-page]').hasAttribute('aria-current', 'page');

        await click('[data-test-phone-module="fleet-ops"]');
        assert.strictEqual(findAll('[data-test-phone-page]').length, 2, 'choosing a module with pages lists them, in place');
        assert.deepEqual(this.router.transitions, [], 'and opens nothing');

        await triggerKeyEvent('[data-test-phone-goto]', 'keydown', 'A');
        assert.dom('[data-test-phone-goto]').exists('only Escape closes the sheet');

        await click(findAll('[data-test-phone-page]')[1]);
        assert.deepEqual(this.router.transitions.pop(), ['console.fleet-ops.operations.scheduler', { queryParams: {} }]);
        assert.dom('.fb-phone-sheet').doesNotExist('choosing a page closes the sheet');
    });

    test('the search filters pages; a module without pages opens straight away', async function (assert) {
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-module]');
        await fillIn('[data-test-phone-goto-search]', 'sched');

        assert.strictEqual(findAll('[data-test-phone-page]').length, 1);
        assert.dom('[data-test-phone-module="ledger"]').doesNotExist('modules filter too');

        await fillIn('[data-test-phone-goto-search]', '');
        await click('[data-test-phone-module="ledger"]');
        assert.deepEqual(this.router.transitions.pop(), ['console.ledger', { queryParams: {} }]);
        assert.dom('.fb-phone-sheet').doesNotExist();
    });

    test('the module heading opens the module; Escape and the scrim close the sheet', async function (assert) {
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-module]');
        await click('[data-test-phone-open-module]');
        assert.deepEqual(this.router.transitions.pop(), ['console.fleet-ops', { queryParams: {} }]);

        await click('[data-test-phone-tab-module]');
        await triggerKeyEvent('[data-test-phone-goto]', 'keydown', 'Escape');
        assert.dom('.fb-phone-sheet').doesNotExist();

        await click('[data-test-phone-tab-module]');
        await click('[data-test-phone-scrim]');
        assert.dom('.fb-phone-sheet').doesNotExist();

        await click('[data-test-phone-tab-module]');
        await click('[data-test-phone-tab-module]');
        assert.dom('.fb-phone-sheet').doesNotExist('the tab toggles its sheet');
    });

    test("the tab switcher shows the workspace's tabs; tapping one focuses it, × closes it", async function (assert) {
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-tabs]');

        assert.dom('.fb-phone-tabs-header').hasText('4 tabs Morning dispatch');
        assert.dom('[data-test-phone-tab="a"]').hasClass('is-active');
        assert.dom('[data-test-phone-tab="a"] .fb-phone-tab-status').hasText('● live');
        assert.dom('[data-test-phone-tab="b"] .fb-phone-tab-status').hasText('▲ needs attention');
        assert.dom('[data-test-phone-tab="d"] .fb-phone-tab-title').hasText('Untitled');
        assert.dom('[data-test-phone-tab="c"] [data-test-phone-tab-close]').doesNotExist('a pinned tab cannot close');

        await click('[data-test-phone-tab="b"] [data-test-phone-tab-close]');
        assert.dom('[data-test-phone-tab="b"]').doesNotExist();

        await click('[data-test-phone-tab="a"] .fb-phone-tab-open');
        assert.deepEqual(this.workspace.focused, [], 'the active tab is not focused again');
        assert.dom('.fb-phone-sheet').doesNotExist();

        await click('[data-test-phone-tab-tabs]');
        await click('[data-test-phone-tab="d"] .fb-phone-tab-open');
        assert.deepEqual(this.workspace.focused, ['d']);

        await click('[data-test-phone-tab-tabs]');
        await click('[data-test-phone-tab-tabs]');
        assert.dom('.fb-phone-sheet').doesNotExist('the tab toggles its sheet');

        await click('[data-test-phone-tab-tabs]');
        await click('[data-test-phone-new-tab]');
        assert.deepEqual(this.paletteCalls, ['new-tab']);
    });

    test('one tab reads "1 tab"', async function (assert) {
        this.workspace.tabs = [{ id: 'a', title: 'Only' }];
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-tabs]');

        assert.dom('.fb-phone-tabs-header strong').hasText('1 tab');
    });

    test('Search opens the palette, Chat the chat tray, Me the account', async function (assert) {
        let chats = 0;
        this.openChat = () => chats++;
        await render(hbs`<button type="button" class="chat-tray-panel-trigger" {{on "click" this.openChat}}></button><Layout::PhoneNav />`);

        await click('[data-test-phone-tab-search]');
        assert.deepEqual(this.paletteCalls, ['open']);

        await click('[data-test-phone-tab-chat]');
        assert.strictEqual(chats, 1);

        await click('[data-test-phone-tab-me]');
        assert.deepEqual(this.router.transitions.pop(), ['console.account'], 'without an account menu, the account page');
    });

    test('Me opens the top bar’s account menu, and a press on the tab of an open panel closes it', async function (assert) {
        this.presses = [];
        this.press = (name) => this.presses.push(name);
        await render(hbs`
            <button type="button" class="chat-tray-panel-trigger" aria-expanded="false" {{on "click" (fn this.press "chat")}}></button>
            <button type="button" class="fb-top-bar-account-trigger" aria-expanded="false" {{on "click" (fn this.press "account")}}></button>
            <Layout::PhoneNav />
        `);

        await click('[data-test-phone-tab-me]');
        assert.deepEqual(this.presses, ['account']);
        assert.deepEqual(this.router.transitions, [], 'the page stays');

        // The panel closes itself on the press; the click that follows must not open it again.
        find('.fb-top-bar-account-trigger').setAttribute('aria-expanded', 'true');
        await triggerEvent('[data-test-phone-tab-me]', 'pointerdown');
        await click('[data-test-phone-tab-me]');
        assert.deepEqual(this.presses, ['account']);

        await triggerEvent('[data-test-phone-tab-chat]', 'pointerdown');
        await click('[data-test-phone-tab-chat]');
        assert.deepEqual(this.presses, ['account', 'chat'], 'another tab opens its own panel');

        // With no panel open there is nothing to close, so the press opens the tab's panel.
        find('.fb-top-bar-account-trigger').setAttribute('aria-expanded', 'false');
        await triggerEvent('[data-test-phone-tab-me]', 'pointerdown');
        await click('[data-test-phone-tab-me]');
        assert.deepEqual(this.presses, ['account', 'chat', 'account']);
    });

    test('Chat without a chat tray does nothing; Me is current on the account page', async function (assert) {
        this.router.currentRouteName = 'console.account.index';
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-chat]');

        assert.dom('[data-test-phone-tab-me]').hasClass('is-current');
        assert.dom('[data-test-phone-tab-module]').doesNotHaveClass('is-current');
    });

    test('@items and the dock service supply the modules', async function (assert) {
        this.items = [{ id: 'iam', title: 'IAM', route: 'console.iam' }];
        await render(hbs`<Layout::PhoneNav @items={{this.items}} />`);
        await click('[data-test-phone-tab-module]');
        assert.deepEqual(
            findAll('[data-test-phone-module]').map((element) => element.dataset.testPhoneModule),
            ['iam'],
            'the first module is browsed when none is current'
        );

        this.owner.unregister('service:dock');
        this.owner.register(
            'service:dock',
            class extends Service {
                items = [{ id: 'ledger', title: 'Ledger', route: 'console.ledger' }];
            }
        );
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-module]');
        assert.dom('[data-test-phone-module]').hasAttribute('data-test-phone-module', 'ledger');
    });

    test('with no modules the sheet has only the search', async function (assert) {
        stubHeaderMenuItems(this.owner, []);
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-module]');

        assert.dom('[data-test-phone-module]').doesNotExist();
        assert.dom('[data-test-phone-pages]').doesNotExist();
    });

    test('without a workspace there are no tabs', async function (assert) {
        withoutService(this.owner, 'workspace');
        await render(hbs`<Layout::PhoneNav />`);
        await click('[data-test-phone-tab-tabs]');

        assert.dom('[data-test-phone-tab-tabs] .fb-phone-tab-badge').doesNotExist();
        assert.dom('.fb-phone-tabs-header').hasText('0 tabs');
        assert.dom('[data-test-phone-new-tab]').exists();
    });

    module('settings', function (hooks) {
        hooks.beforeEach(function () {
            this.undoScope = registerSettingsScope('console.settings', {
                title: 'Organization',
                pages: [
                    { title: 'General', route: 'console.settings.index', icon: 'building', group: 'Organization' },
                    { title: 'Members', route: 'console.settings.members', group: 'Organization', badge: { count: 3, tone: 'warn', title: '3 invited' } },
                    { title: 'Notifications', route: 'console.settings.notifications', group: 'Messages' },
                ],
            });
            this.router.currentRouteName = 'console.settings.index';
        });

        hooks.afterEach(function () {
            this.undoScope();
        });

        const titles = () => findAll('[data-test-phone-settings-page] .fb-phone-page-title').map((element) => element.textContent.trim());

        test('the title opens the settings pages in their groups, and a page navigates', async function (assert) {
            this.owner.lookup('service:settings-draft').has = (route) => route === 'console.settings.notifications';
            await render(hbs`<Layout::PhoneNav />`);
            assert.dom('[data-test-phone-settings-open]').hasAttribute('aria-expanded', 'false').hasAttribute('aria-label', 'Organization settings');

            await click('[data-test-phone-settings-open]');
            assert.dom('[data-test-phone-settings-open]').hasAttribute('aria-expanded', 'true');
            assert.dom('.fb-phone-sheet-title').hasText('Organization settings');
            assert.deepEqual(titles(), ['General', 'Members', 'Notifications']);
            assert.deepEqual(
                findAll('.fb-phone-pages-group').map((element) => element.textContent.trim()),
                ['Organization', 'Messages']
            );
            assert.dom('[data-test-phone-settings-page="console.settings.index"]').hasAttribute('aria-current', 'page');
            assert.dom('[data-test-phone-settings-page="console.settings.members"] .fb-settings-rail-badge').hasText('3').hasClass('is-warn');
            assert.dom('[data-test-phone-settings-page="console.settings.notifications"] .fb-settings-rail-tag').hasText('Edited');

            await click('[data-test-phone-settings-page="console.settings.members"]');
            assert.deepEqual(this.router.transitions.pop(), ['console.settings.members', { queryParams: {} }]);
            assert.dom('.fb-phone-sheet').doesNotExist();
        });

        test('the search filters the pages and starts empty each time', async function (assert) {
            await render(hbs`<Layout::PhoneNav />`);
            await click('[data-test-phone-settings-open]');
            await fillIn('[data-test-phone-settings-search]', 'memb');
            assert.deepEqual(titles(), ['Members']);

            await fillIn('[data-test-phone-settings-search]', 'zzz');
            assert.dom('.fb-phone-pages-empty').hasText('No setting matches “zzz”.');

            await click('[data-test-phone-settings-open]');
            assert.dom('.fb-phone-sheet').doesNotExist('the title toggles its sheet');
            await click('[data-test-phone-settings-open]');
            assert.strictEqual(titles().length, 3);
        });

        test('going to another page closes the settings sheet, not the others', async function (assert) {
            await render(hbs`<Layout::PhoneNav />`);
            await click('[data-test-phone-settings-open]');
            this.router.land('console.settings.members');
            await settled();
            assert.dom('.fb-phone-sheet').doesNotExist();

            await click('[data-test-phone-tab-tabs]');
            this.router.land('console.settings.index');
            await settled();
            assert.dom('[data-test-phone-tabs]').exists();
        });

        test('off a settings page there is no settings button', async function (assert) {
            this.router.currentRouteName = 'console.home';
            await render(hbs`<Layout::PhoneNav />`);
            assert.dom('[data-test-phone-settings-open]').doesNotExist();
        });
    });
});
