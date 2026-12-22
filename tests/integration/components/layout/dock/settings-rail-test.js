import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, find, findAll, focus, triggerEvent, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellStubs } from '../../../../helpers/shell-stubs';

const PAGES = [
    { id: 'hub', title: 'Settings Hub', route: 'console.fleet-ops.settings.index' },
    { id: 'routing', title: 'Routing', route: 'console.fleet-ops.settings.routing' },
    { id: 'map', title: 'Map', route: 'console.fleet-ops.settings.map' },
];

function pageTitles() {
    return findAll('.fb-settings-rail-page-title').map((element) => element.textContent.trim());
}

module('Integration | Component | layout/dock/settings-rail', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);

    hooks.beforeEach(function () {
        this.entry = { id: 'fleet-ops', title: 'Fleet-Ops', color: '#3b82f6' };
        this.pages = PAGES;
        this.router.currentRouteName = 'console.fleet-ops.settings.routing';
    });

    test('it names the module’s settings and lists its pages, the current one marked', async function (assert) {
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);

        assert.dom('nav.fb-settings-rail').hasAttribute('aria-label', 'Fleet-Ops settings');
        assert.dom('.fb-settings-rail-title').hasText('Fleet-Ops settings');
        assert.strictEqual(find('.fb-settings-rail').style.getPropertyValue('--fb-module-color'), '#3b82f6');
        assert.deepEqual(pageTitles(), ['Settings Hub', 'Routing', 'Map']);
        assert.dom('.fb-settings-rail-group').doesNotExist('ungrouped pages have no headers');
        assert.dom('[data-settings-page="console.fleet-ops.settings.routing"]').hasClass('is-current').hasAttribute('aria-current', 'page');
        assert.dom('[data-settings-page="console.fleet-ops.settings.map"]').doesNotHaveClass('is-current').doesNotHaveAttribute('aria-current');
        assert.dom('.fb-settings-rail-search-input').hasAttribute('placeholder', 'Find a setting').hasAttribute('aria-label', 'Find a setting');
    });

    test('a scope may name its rail; pages may carry a badge, toned or not, unless they are edited', async function (assert) {
        this.entry = { title: 'System admin', heading: 'System admin' };
        this.pages = [
            { id: 'hub', title: 'Settings Hub', route: 'console.fleet-ops.settings.index', badge: { count: 2, tone: 'crit', title: '2 checks need attention' } },
            { id: 'routing', title: 'Routing', route: 'console.fleet-ops.settings.routing', badge: { count: 12 } },
            { id: 'map', title: 'Map', route: 'console.fleet-ops.settings.map', badge: { count: '!', tone: 'warn' } },
        ];
        this.owner.lookup('service:settings-draft').mark('console.fleet-ops.settings.map', 'Style');
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);

        assert.dom('.fb-settings-rail-title').hasText('System admin', 'the heading, not "System admin settings"');
        assert.dom('nav.fb-settings-rail').hasAttribute('aria-label', 'System admin');
        assert
            .dom('[data-settings-page="console.fleet-ops.settings.index"] [data-test-settings-rail-badge]')
            .hasText('2')
            .hasClass('is-crit')
            .hasAttribute('title', '2 checks need attention');
        assert.dom('[data-settings-page="console.fleet-ops.settings.routing"] [data-test-settings-rail-badge]').hasText('12').doesNotHaveClass('is-crit').doesNotHaveClass('is-warn');
        assert.dom('[data-settings-page="console.fleet-ops.settings.map"] [data-test-settings-rail-badge]').doesNotExist('Edited wins');
        assert.dom('[data-settings-page="console.fleet-ops.settings.map"] .fb-settings-rail-tag').hasText('Edited');
    });

    test('pages with unsaved changes are tagged Edited', async function (assert) {
        const draft = this.owner.lookup('service:settings-draft');
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);
        assert.dom('.fb-settings-rail-tag').doesNotExist();

        draft.mark('console.fleet-ops.settings.map', 'Style');
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);
        assert.dom('[data-settings-page="console.fleet-ops.settings.map"] .fb-settings-rail-tag').hasText('Edited');
        assert.dom('.fb-settings-rail-tag').exists({ count: 1 });
    });

    test('the search filters the pages; nothing matching says so', async function (assert) {
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);

        await fillIn('.fb-settings-rail-search-input', 'ROUT');
        assert.deepEqual(pageTitles(), ['Routing']);

        await fillIn('.fb-settings-rail-search-input', 'billing');
        assert.deepEqual(pageTitles(), []);
        assert.dom('.fb-settings-rail-empty').hasText('No setting matches “billing”.');

        await fillIn('.fb-settings-rail-search-input', '  ');
        assert.strictEqual(pageTitles().length, 3, 'blank matches everything');
    });

    test('choosing a page goes there; arrows move between the search and the pages', async function (assert) {
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);

        await click('[data-settings-page="console.fleet-ops.settings.map"]');
        assert.deepEqual(this.router.transitions, [['console.fleet-ops.settings.map', { queryParams: {} }]]);

        await focus('.fb-settings-rail-search-input');
        await triggerKeyEvent('.fb-settings-rail', 'keydown', 'ArrowDown');
        assert.dom('[data-settings-page="console.fleet-ops.settings.index"]').isFocused();
        await triggerKeyEvent('.fb-settings-rail', 'keydown', 'ArrowUp');
        assert.dom('.fb-settings-rail-search-input').isFocused();
        await triggerKeyEvent('.fb-settings-rail', 'keydown', 'Enter');
        assert.dom('.fb-settings-rail-search-input').isFocused('other keys are left alone');
    });

    test('pages are listed under their groups, in order, with their icons', async function (assert) {
        this.pages = [
            { id: 'hub', title: 'Settings Hub', route: 'console.fleet-ops.settings.index', icon: 'gauge' },
            { id: 'routing', title: 'Routing', route: 'console.fleet-ops.settings.routing', group: 'Operations', icon: 'route' },
            { id: 'orders', title: 'Orders', route: 'console.fleet-ops.settings.orders', group: 'Operations' },
            { id: 'map', title: 'Map', route: 'console.fleet-ops.settings.map', group: 'Display' },
            { id: 'notifications', title: 'Notifications', route: 'console.fleet-ops.settings.notifications', group: 'Operations' },
        ];
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);

        const items = findAll('.fb-settings-rail-pages > li').map((li) => (li.classList.contains('fb-settings-rail-group') ? `# ${li.textContent.trim()}` : li.textContent.trim()));
        assert.deepEqual(
            items,
            ['Settings Hub', '# Operations', 'Routing', 'Orders', '# Display', 'Map', '# Operations', 'Notifications'],
            'an ungrouped page has no header; a group returning after another is headed again'
        );
        assert.dom('.fb-settings-rail-group').hasAttribute('role', 'presentation');
        assert.dom('[data-settings-page="console.fleet-ops.settings.index"] .fb-settings-rail-page-icon').exists();
        assert.dom('[data-settings-page="console.fleet-ops.settings.routing"] .fb-settings-rail-page-icon').exists();
        assert.dom('[data-settings-page="console.fleet-ops.settings.orders"] .fb-settings-rail-page-icon').doesNotExist('a page without an icon has none');

        await fillIn('.fb-settings-rail-search-input', 'map');
        assert.deepEqual(pageTitles(), ['Map']);
        assert.deepEqual(
            findAll('.fb-settings-rail-group').map((li) => li.textContent.trim()),
            ['Display'],
            'only the groups of matching pages'
        );
    });

    test('a module’s rail leads back to its menu; a scope’s has no way back', async function (assert) {
        this.calls = [];
        this.showModule = () => this.calls.push('module');
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} @onShowModule={{this.showModule}} />`);
        await click('[data-test-settings-rail-module]');
        assert.deepEqual(this.calls, ['module']);
        await click('[data-test-settings-rail-toggle]');
        assert.dom('.fb-settings-rail-page.is-module').exists('collapsed, the way back is an icon');
        await click('[data-test-settings-rail-toggle]');

        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);
        assert.dom('[data-test-settings-rail-module]').doesNotExist();
        await click('[data-test-settings-rail-toggle]');
        assert.dom('.fb-settings-rail-page.is-module').doesNotExist();
        assert.dom('.fb-settings-rail-search').doesNotExist();
        await click('[data-test-settings-rail-toggle]');
    });

    test('collapsed, an icon names its page beside it while hovered', async function (assert) {
        const TOOLTIP = '[data-test-strip-tooltip]';
        this.owner.lookup('service:settings-draft').mark('console.fleet-ops.settings.map', 'Style');
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);
        await triggerEvent('[data-settings-page="console.fleet-ops.settings.map"]', 'pointerover');
        assert.dom(TOOLTIP, document).doesNotExist('the open menu shows the names');

        await click('[data-test-settings-rail-toggle]');
        await triggerEvent('[data-settings-page="console.fleet-ops.settings.routing"]', 'pointerover');
        assert.dom(TOOLTIP, document).hasText('Routing');
        await triggerEvent('[data-settings-page="console.fleet-ops.settings.map"]', 'pointerover');
        assert.dom(`${TOOLTIP} strong`, document).hasText('Map', 'the page');
        assert.dom(`${TOOLTIP} span`, document).hasText('Edited', 'and its note beneath');
        await triggerEvent('.fb-settings-rail', 'pointerleave');
        assert.dom(TOOLTIP, document).doesNotExist();
        await click('[data-test-settings-rail-toggle]');
    });

    test('pages that share a virtual route are current by their slug', async function (assert) {
        this.router.currentRouteName = 'console.settings.virtual';
        this.router.currentRoute = { params: { slug: 'billing' }, queryParams: {} };
        this.pages = [
            { title: 'Billing', route: 'console.settings.virtual', slug: 'billing' },
            { title: 'Portal', route: 'console.settings.virtual', slug: 'portal' },
        ];
        await render(hbs`<Layout::Dock::SettingsRail @entry={{this.entry}} @pages={{this.pages}} />`);

        assert.dom('.fb-settings-rail-page.is-current').exists({ count: 1 }).hasText('Billing');
    });

    test('without an entry or pages it is an empty rail', async function (assert) {
        await render(hbs`<Layout::Dock::SettingsRail />`);

        assert.dom('.fb-settings-rail-title').hasText('settings');
        assert.strictEqual(pageTitles().length, 0);
    });
});
