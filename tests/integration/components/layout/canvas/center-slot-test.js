import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { SPLIT_PANE } from '@fleetbase/ember-ui/utils/split-pane';
import { setPaneCenterSlot } from '@fleetbase/ember-ui/utils/pane-center-slot';

module('Integration | Component | layout/canvas/center-slot', function (hooks) {
    setupRenderingTest(hooks);

    test('inside a canvas it renders into the centred top-row slot', async function (assert) {
        await render(hbs`
            <Layout::Canvas>
                <div class="page"><Layout::Canvas::CenterSlot><span class="switch">Map</span></Layout::Canvas::CenterSlot></div>
            </Layout::Canvas>
        `);

        assert.dom('.fb-canvas-center-slot .switch').hasText('Map');
        assert.dom('.page .switch').doesNotExist('nothing stays in the page');
    });

    test('without a slot it renders in place', async function (assert) {
        await render(hbs`<div class="page"><Layout::Canvas::CenterSlot><span class="switch">Map</span></Layout::Canvas::CenterSlot></div>`);

        assert.dom('.page .switch').hasText('Map');
    });

    test('@slot names the element to render into', async function (assert) {
        this.slot = document.createElement('div');
        await render(hbs`<Layout::Canvas::CenterSlot @slot={{this.slot}}><span class="switch">Board</span></Layout::Canvas::CenterSlot>`);

        assert.strictEqual(this.slot.querySelector('.switch').textContent, 'Board');
    });

    module('in a split pane', function (hooks) {
        hooks.beforeEach(function () {
            // The pane's own root, with a centre slot of its own (its canvas' top row).
            this.paneRoot = document.createElement('div');
            this.paneRoot.innerHTML = '<div class="fb-canvas-center-slot"></div>';
            this.owner.register(SPLIT_PANE, { element: this.paneRoot }, { instantiate: false });
        });

        test('it renders into the main top row place lent to the pane', async function (assert) {
            const lent = document.createElement('div');
            setPaneCenterSlot(this.owner, lent);
            await render(hbs`<div class="page"><Layout::Canvas::CenterSlot><span class="switch">Map</span></Layout::Canvas::CenterSlot></div>`);

            assert.strictEqual(lent.querySelector('.switch')?.textContent, 'Map');
            assert.dom('.page .switch').doesNotExist();
            setPaneCenterSlot(this.owner, null);
        });

        test('with nothing lent, it uses the pane’s own centre slot', async function (assert) {
            await render(hbs`<div class="page"><Layout::Canvas::CenterSlot><span class="switch">Map</span></Layout::Canvas::CenterSlot></div>`);

            assert.strictEqual(this.paneRoot.querySelector('.fb-canvas-center-slot .switch')?.textContent, 'Map');
            assert.dom('.page .switch').doesNotExist();
        });

        test('with neither, it renders in place', async function (assert) {
            this.paneRoot.innerHTML = '';
            await render(hbs`<div class="page"><Layout::Canvas::CenterSlot><span class="switch">Map</span></Layout::Canvas::CenterSlot></div>`);

            assert.dom('.page .switch').hasText('Map');
        });
    });
});
