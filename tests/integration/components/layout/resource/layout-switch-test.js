import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | layout/resource/layout-switch', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.picked = [];
        this.button = {
            id: 'more',
            layoutSwitch: true,
            selected: 'grid-view',
            helpText: 'Change Layout',
            items: [
                { id: 'table-view', label: 'Table View', viewLabel: 'Table', icon: 'table-list', onClick: () => this.picked.push('table') },
                { separator: true },
                { id: 'grid-view', label: 'Grid View', viewLabel: 'Grid', icon: 'grip', onClick: () => this.picked.push('grid') },
            ],
        };
    });

    test('on the canvas it is the floating view switch, in the top row slot', async function (assert) {
        await render(
            hbs`<div id="slot"></div><Layout::Resource::LayoutSwitch @button={{this.button}} @enabled={{true}} @slot={{this.slot}}><span data-test-dropdown>dropdown</span></Layout::Resource::LayoutSwitch>`
        );
        this.set('slot', document.getElementById('slot'));

        assert.dom('#slot [data-test-resource-layout-switch]').exists();
        assert.dom('[data-test-dropdown]').doesNotExist();
        assert.dom('#slot .fb-view-switch-views').hasAttribute('aria-label', 'Change Layout');
        assert.deepEqual(
            findAll('#slot .fb-view-switch-option').map((option) => option.textContent.trim()),
            ['Table', 'Grid'],
            'the views, by their short names, without separators'
        );
        assert.dom('#slot [data-view="grid-view"]').hasAttribute('aria-checked', 'true');

        await click('#slot [data-view="table-view"]');
        assert.deepEqual(this.picked, ['table']);
    });

    test('without a slot, or not a layout switch, the dropdown renders', async function (assert) {
        this.slot = null;
        await render(
            hbs`<Layout::Resource::LayoutSwitch @button={{this.button}} @enabled={{true}} @slot={{this.slot}}><span data-test-dropdown>dropdown</span></Layout::Resource::LayoutSwitch>`
        );
        assert.dom('[data-test-dropdown]').exists();
        assert.dom('[data-test-resource-layout-switch]').doesNotExist();

        await render(hbs`<Layout::Resource::LayoutSwitch @button={{this.button}} @enabled={{false}}><span data-test-dropdown>dropdown</span></Layout::Resource::LayoutSwitch>`);
        assert.dom('[data-test-dropdown]').exists();
    });
});
