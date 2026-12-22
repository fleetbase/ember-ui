import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { shellState } from '@fleetbase/ember-ui/services/shell';

module('Integration | Component | layout/overlay-sheet', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.closes = 0;
        this.onClose = () => this.closes++;
    });

    hooks.afterEach(function () {
        shellState.reset();
    });

    test('on the canvas it is a sheet with its heading, actions, body and footer', async function (assert) {
        await render(hbs`
            <Layout::OverlaySheet @layout="canvas" @title="New driver" @headerClass="extra-header" @bodyClass="extra-body" @onClose={{this.onClose}}>
                <:header><span class="heading">New driver</span></:header>
                <:actions><button type="button" class="action">Save</button></:actions>
                <:body><p class="body">Form</p></:body>
                <:footer><span class="foot">Footer</span></:footer>
            </Layout::OverlaySheet>
        `);

        assert.dom('.fb-sheet.fb-overlay-sheet').exists();
        assert.dom('.next-content-overlay').doesNotExist('not the classic overlay');
        assert.dom('.fb-overlay-sheet-header.extra-header .fb-overlay-sheet-heading .heading').hasText('New driver');
        assert.dom('.fb-overlay-sheet-actions .action').exists();
        assert.dom('.fb-overlay-sheet-body.extra-body .body').hasText('Form');
        assert.dom('.foot').hasText('Footer');
    });

    test('without @layout it follows the shell: a sheet on the canvas, the overlay in the classic layout', async function (assert) {
        shellState.explicitLayout = 'canvas';
        await render(hbs`<Layout::OverlaySheet @title="Driver"><:body>Body</:body></Layout::OverlaySheet>`);
        assert.dom('.fb-overlay-sheet').exists();
        assert.dom('.fb-overlay-sheet-actions').doesNotExist('no actions block, no actions row');

        shellState.reset();
        shellState.explicitLayout = 'classic';
        await render(hbs`<Layout::OverlaySheet @title="Driver"><:body>Body</:body></Layout::OverlaySheet>`);
        assert.dom('.fb-overlay-sheet').doesNotExist();
        assert.dom('.next-content-overlay').exists();
    });

    test('in the classic layout it is the right-hand overlay, as wide as @classicWidth, else @width, else 600px', async function (assert) {
        await render(hbs`
            <Layout::OverlaySheet @layout="classic" @classicWidth="720px" @width="lg" @onClose={{this.onClose}}>
                <:header><span class="heading">Driver</span></:header>
                <:body><p class="body">Form</p></:body>
                <:footer><span class="foot">Footer</span></:footer>
            </Layout::OverlaySheet>
        `);

        assert.dom('.fb-sheet').doesNotExist();
        assert.dom('.next-content-overlay').hasClass('next-content-overlay-pos-right');
        assert.strictEqual(find('.next-content-overlay-panel').style.width, '720px');
        assert.dom('.heading').hasText('Driver');
        assert.dom('.body').hasText('Form');
        assert.dom('.fb-overlay-sheet-classic-footer .foot').hasText('Footer');

        await render(hbs`<Layout::OverlaySheet @layout="classic" @width="500px"><:body>Body</:body></Layout::OverlaySheet>`);
        assert.strictEqual(find('.next-content-overlay-panel').style.width, '500px', '@width when there is no @classicWidth');
        assert.dom('.fb-overlay-sheet-classic-footer').doesNotExist('no footer block, no footer');

        await render(hbs`<Layout::OverlaySheet @layout="classic"><:body>Body</:body></Layout::OverlaySheet>`);
        assert.strictEqual(find('.next-content-overlay-panel').style.width, '600px', 'and 600px without either');
    });

    test('the close control calls @onClose in either layout', async function (assert) {
        await render(hbs`<Layout::OverlaySheet @layout="canvas" @title="Driver" @onClose={{this.onClose}}><:body>Body</:body></Layout::OverlaySheet>`);
        await click('.fb-sheet-close');
        assert.strictEqual(this.closes, 1);
    });
});
