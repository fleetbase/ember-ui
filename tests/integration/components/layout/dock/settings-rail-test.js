import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, find, findAll, focus, triggerKeyEvent } from '@ember/test-helpers';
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
        assert.dom('[data-settings-page="console.fleet-ops.settings.routing"]').hasClass('is-current').hasAttribute('aria-current', 'page');
        assert.dom('[data-settings-page="console.fleet-ops.settings.map"]').doesNotHaveClass('is-current').doesNotHaveAttribute('aria-current');
        assert.dom('.fb-settings-rail-search-input').hasAttribute('placeholder', 'Find a setting').hasAttribute('aria-label', 'Find a setting');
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

    test('without an entry or pages it is an empty rail', async function (assert) {
        await render(hbs`<Layout::Dock::SettingsRail />`);

        assert.dom('.fb-settings-rail-title').hasText('settings');
        assert.strictEqual(pageTitles().length, 0);
    });
});
