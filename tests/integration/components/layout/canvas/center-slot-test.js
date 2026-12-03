import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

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
});
