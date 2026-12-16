import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { SPLIT_PANE } from '@fleetbase/ember-ui/utils/split-pane';
import { setPaneCenterSlot } from '@fleetbase/ember-ui/utils/pane-center-slot';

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

    test('items name themselves by viewLabel, text or label; ids, the selection and the label fall back', async function (assert) {
        this.slot = document.createElement('div');
        this.button = {
            label: 'Layout',
            items: [{ text: 'Rows', onClick: () => this.picked.push('rows') }, null, { label: 'Cards' }],
        };
        await render(hbs`<Layout::Resource::LayoutSwitch @button={{this.button}} @enabled={{true}} @slot={{this.slot}} />`);

        const options = [...this.slot.querySelectorAll('.fb-view-switch-option')];
        assert.deepEqual(
            options.map((option) => [option.dataset.view, option.textContent.trim()]),
            [
                ['view-0', 'Rows'],
                ['view-1', 'Cards'],
            ]
        );
        assert.strictEqual(this.slot.querySelector('.fb-view-switch-views').getAttribute('aria-label'), 'Layout', 'the label when there is no helpText');
        assert.strictEqual(this.slot.querySelector('[data-view="view-0"]').getAttribute('aria-checked'), 'true', 'the first view when none is selected');

        await click(this.slot.querySelector('[data-view="view-1"]'));
        assert.deepEqual(this.picked, [], 'an item without a handler does nothing');
        await click(this.slot.querySelector('[data-view="view-0"]'));
        assert.deepEqual(this.picked, ['rows']);
    });

    test('a button without items is an empty switch', async function (assert) {
        this.slot = document.createElement('div');
        this.button = { helpText: 'Layout' };
        await render(hbs`<Layout::Resource::LayoutSwitch @button={{this.button}} @enabled={{true}} @slot={{this.slot}} />`);

        assert.strictEqual(this.slot.querySelectorAll('.fb-view-switch-option').length, 0);
    });

    module('in a split pane', function (hooks) {
        hooks.beforeEach(function () {
            this.paneRoot = document.createElement('div');
            this.paneRoot.innerHTML = '<div class="fb-canvas-center-slot"></div>';
            this.owner.register(SPLIT_PANE, { element: this.paneRoot }, { instantiate: false });
        });

        test('it goes in the main top row place lent to the pane, else the pane’s own slot, else the dropdown stays', async function (assert) {
            const lent = document.createElement('div');
            setPaneCenterSlot(this.owner, lent);
            await render(hbs`<Layout::Resource::LayoutSwitch @button={{this.button}} @enabled={{true}}><span data-test-dropdown>dropdown</span></Layout::Resource::LayoutSwitch>`);
            assert.ok(lent.querySelector('[data-test-resource-layout-switch]'), 'the lent place');
            setPaneCenterSlot(this.owner, null);

            await render(hbs`<Layout::Resource::LayoutSwitch @button={{this.button}} @enabled={{true}}><span data-test-dropdown>dropdown</span></Layout::Resource::LayoutSwitch>`);
            assert.ok(this.paneRoot.querySelector('.fb-canvas-center-slot [data-test-resource-layout-switch]'), 'the pane’s own slot');

            this.paneRoot.innerHTML = '';
            await render(hbs`<Layout::Resource::LayoutSwitch @button={{this.button}} @enabled={{true}}><span data-test-dropdown>dropdown</span></Layout::Resource::LayoutSwitch>`);
            assert.dom('[data-test-dropdown]').exists('no slot anywhere: the dropdown');
        });
    });
});
