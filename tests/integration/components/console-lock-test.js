import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, find, findAll, settled, triggerKeyEvent, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { setComponentTemplate } from '@ember/component';
import templateOnly from '@ember/component/template-only';
import { tracked } from '@glimmer/tracking';
import { ContextBarStub, setupShellStubs, stubHeaderMenuItems, stubModulePages } from '../../helpers/shell-stubs';
import { setupWorkspaceStub } from '../../helpers/workspace-stub';
import { shellState } from '@fleetbase/ember-ui/services/shell';
import { activeLock, isOpenUnderLock } from '@fleetbase/ember-ui/utils/shell';

/** ember-core's `console-lock`, as the shell reads it. */
class ConsoleLockStub extends Service {
    @tracked isLocked = true;
    @tracked reason = 'Subscription ended';

    allows(route, models = []) {
        return route.startsWith('console.settings') || (route === 'console.virtual' && models.includes('org-suspended'));
    }
}

const MODULES = [
    { id: 'fleet-ops', title: 'Fleet-Ops', icon: 'route', route: 'console.fleet-ops', badge: 2 },
    { id: 'settings', title: 'Settings', icon: 'gear', route: 'console.settings' },
];

/**
 * An organization kept out of the console (its subscription has ended, say):
 * every way the shell offers to a page, a record or a chat is shut, except to
 * the pages the lock leaves open.
 */
module('Integration | Component | console lock', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);
    setupWorkspaceStub(hooks);

    hooks.beforeEach(function () {
        this.owner.unregister('service:console-lock');
        this.owner.register('service:console-lock', ConsoleLockStub);
        this.lock = this.owner.lookup('service:console-lock');
        this.items = MODULES;
        stubHeaderMenuItems(this.owner, MODULES);
        stubModulePages(this.owner, {
            items: {
                'fleet-ops': [{ title: 'Orders', route: 'console.fleet-ops.orders' }],
                settings: [
                    { title: 'Billing', route: 'console.settings.billing' },
                    { title: 'Reports', route: 'console.reports' },
                ],
            },
        });
        const preferences = this.owner.lookup('service:dock-preferences');
        preferences.reset();
        preferences.isWide = false;
    });

    hooks.afterEach(function () {
        shellState.reset();
    });

    test('activeLock and isOpenUnderLock', function (assert) {
        assert.strictEqual(activeLock(this.owner), this.lock);
        assert.true(isOpenUnderLock(this.lock, { route: 'console.settings' }));
        assert.true(isOpenUnderLock(this.lock, { route: 'console.virtual', models: ['org-suspended'] }));
        assert.false(isOpenUnderLock(this.lock, { route: 'console.virtual', models: ['other'] }));
        assert.false(isOpenUnderLock(this.lock, { onClick() {} }), 'nothing says where an action leads');
        assert.false(isOpenUnderLock(this.lock, null));

        this.lock.isLocked = false;
        assert.strictEqual(activeLock(this.owner), null);
        assert.true(isOpenUnderLock(null, { route: 'console.home' }));
    });

    test('dock: a shut module says why and opens neither its page nor its menu', async function (assert) {
        await render(hbs`<Layout::Dock @items={{this.items}} />`);

        const shut = '[data-dock-item="fleet-ops"]';
        assert.dom(shut).hasAttribute('aria-disabled', 'true').hasClass('is-shut').hasAttribute('aria-label', 'Fleet-Ops, Subscription ended');
        assert.dom(`${shut} .fb-dock-badge`).doesNotExist();
        assert.dom('[data-dock-item="settings"]').doesNotHaveAttribute('aria-disabled');

        await click(shut);
        await triggerKeyEvent(shut, 'keydown', 'ArrowRight');
        await triggerKeyEvent(document, 'keydown', '1', { metaKey: true });
        assert.deepEqual(this.router.transitions, []);
        assert.dom(shut).hasAttribute('aria-expanded', 'false');

        await triggerKeyEvent(document, 'keydown', '2', { metaKey: true });
        assert.strictEqual(this.router.transitions.length, 1, 'an open one still opens');

        this.lock.reason = null;
        await settled();
        assert.dom(shut).hasAttribute('aria-label', 'Fleet-Ops, Not available');

        this.lock.isLocked = false;
        await settled();
        assert.dom(shut).doesNotHaveAttribute('aria-disabled');
    });

    test('phone: shut modules, tabs and chat are disabled, and an open module lists only its open pages', async function (assert) {
        await render(hbs`<Layout::PhoneNav @items={{this.items}} />`);
        assert.dom('[data-test-phone-tab-tabs]').isDisabled();
        assert.dom('[data-test-phone-tab-chat]').isDisabled();

        await click('[data-test-phone-tab-module]');
        assert.dom('[data-test-phone-module="fleet-ops"]').isDisabled();
        assert.dom('[data-test-phone-module="settings"]').isEnabled().hasClass('is-current');
        assert.dom('[data-test-phone-goto]').includesText('Billing').doesNotIncludeText('Reports');
    });

    test('phone: with every module shut there is none to browse', async function (assert) {
        this.items = MODULES.slice(0, 1);
        await render(hbs`<Layout::PhoneNav @items={{this.items}} />`);
        await click('[data-test-phone-tab-module]');
        assert.dom('[data-test-phone-module="fleet-ops"]').isDisabled();
        assert.dom('.fb-phone-module.is-current').doesNotExist();
    });

    test('search finds only open pages, and opens none beside or in a tab', async function (assert) {
        this.providers = [
            {
                id: 'all',
                label: 'All',
                search: () => [
                    { id: 'driver', title: 'Kenji Tan', route: 'console.fleet-ops.drivers.view', models: ['kenji'] },
                    { id: 'billing', title: 'Billing', route: 'console.settings.billing' },
                    { id: 'assign', title: 'Assign an order…', action() {} },
                ],
            },
        ];
        await render(hbs`<CommandPalette @providers={{this.providers}} />`);
        this.owner.lookup('service:command-palette').open();
        await settled();
        await fillIn('.fb-command-palette-input', 'a');
        await waitUntil(() => find('[role="option"]'));

        assert.deepEqual(
            findAll('[role="option"] .fb-command-palette-option-title').map((title) => title.textContent.trim()),
            ['Billing']
        );
        await triggerKeyEvent('.fb-command-palette-input', 'keydown', 'Enter', { metaKey: true });
        assert.notOk(
            this.workspace.calls.some(([method]) => ['openTab', 'openSplit'].includes(method)),
            'no tab, no split'
        );
        this.owner.lookup('service:command-palette').close();
    });

    test('tabs, parked records and splits are put away and come back', async function (assert) {
        this.workspace.setSplit({ url: '/iam', title: 'IAM', ratio: 0.5 });
        this.workspace.parkPanel({ id: 'p1', title: 'FLE123' });
        this.lock.isLocked = false;
        await render(hbs`<Layout::Taskbar />`);
        assert.dom('.fb-taskbar-tab').exists();
        assert.dom(this.element).includesText('FLE123');

        this.lock.isLocked = true;
        await settled();
        assert.dom('.fb-taskbar-tab').doesNotExist();
        assert.dom(this.element).doesNotIncludeText('FLE123');
        assert.ok(this.workspace.activeTab.split, 'the split is kept on its tab');
    });

    test('a window has no tab controls and takes its title from the page', async function (assert) {
        shellState.reset();
        shellState.explicitLayout = 'canvas';
        this.owner.unregister('service:context-bar');
        this.owner.register('service:context-bar', ContextBarStub);
        this.owner.lookup('service:context-bar').setCrumbs([{ label: 'Settings' }, { label: 'Billing' }]);
        await render(hbs`<Layout::Window><div {{window-claim true}}>Page</div></Layout::Window>`);

        assert.dom('[data-test-window-title]').hasText('Billing');
        assert.dom('[data-test-window-minimize]').doesNotExist();
    });

    test('a record sheet does not open, and one already open is hidden', async function (assert) {
        const panel = this.owner.lookup('service:resource-context-panel');
        this.owner.register('component:record', setComponentTemplate(hbs`<p>The record</p>`, templateOnly()));
        this.lock.isLocked = false;
        const id = panel.open({ id: 'r1', title: 'FLE123', content: 'record' });
        assert.strictEqual(id, 'r1');
        await render(hbs`<ResourceContextPanel />`);
        assert.dom(this.element).includesText('The record');

        this.lock.isLocked = true;
        await settled();
        assert.dom(this.element).doesNotIncludeText('The record');
        assert.strictEqual(panel.open({ id: 'r2', title: 'Other', content: 'record' }), null);
        assert.strictEqual(panel.overlays.length, 1);
        panel.closeAll?.();
    });
});
