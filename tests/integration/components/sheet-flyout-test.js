import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, settled, triggerEvent, triggerKeyEvent, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import SheetFlyout, { flyoutBox } from '@fleetbase/ember-ui/components/sheet-flyout';

const sheet = (left, width = 460) => ({ left, right: left + width, top: 60, bottom: 826, width, height: 766 });

module('Integration | Component | sheet-flyout', function (hooks) {
    setupRenderingTest(hooks);

    test('it goes on the left of the sheet, else its right, else over it', function (assert) {
        const area = { left: 72, right: 1428 };
        assert.deepEqual(flyoutBox(sheet(968), 372, area), { left: 584, top: 76, width: 372, height: 734, isOver: false });
        assert.deepEqual(flyoutBox(sheet(72), 372, area), { left: 544, top: 76, width: 372, height: 734, isOver: false });
        assert.deepEqual(flyoutBox(sheet(12, 366), 372, { left: 0, right: 378 }), { left: 12, top: 60, width: 366, height: 766, isOver: true });
    });

    test('it opens outside the sheet, and Escape closes it before the sheet', async function (assert) {
        this.open = true;
        this.calls = [];
        this.close = () => {
            this.calls.push('flyout');
            this.set('open', false);
        };
        this.closeSheet = () => this.calls.push('sheet');

        await render(hbs`
            <Sheet @title="Order" @onClose={{this.closeSheet}}>
                <:body>
                    {{#if this.open}}
                        <SheetFlyout @title="Stop 4" @onClose={{this.close}}>
                            <:body><p class="content">Holland Village</p></:body>
                            <:footer>Foot</:footer>
                        </SheetFlyout>
                    {{/if}}
                </:body>
            </Sheet>
        `);

        assert.dom('.fb-flyout .content', document.body).hasText('Holland Village');
        assert.notOk(find('.fb-sheet').querySelector('.fb-flyout'), 'not inside the sheet, which clips');
        assert.dom('.fb-flyout-footer', document.body).hasText('Foot');

        await triggerKeyEvent(document.body, 'keydown', 'Escape');

        assert.deepEqual(this.calls, ['flyout']);
        assert.dom('.fb-flyout', document.body).doesNotExist();

        await triggerKeyEvent(document.body, 'keydown', 'Escape');
        assert.deepEqual(this.calls, ['flyout', 'sheet']);
    });

    test('its close button closes it', async function (assert) {
        this.close = () => assert.step('close');
        await render(hbs`<SheetFlyout @title="Items" @onClose={{this.close}}><:body>12</:body></SheetFlyout>`);
        await click(document.querySelector('[data-test-sheet-flyout-close], [data-test-sheet-flyout-back]'));
        assert.verifySteps(['close']);
    });
    test('⤢ takes it off the sheet, where its header drags it; ⤡ puts it back', async function (assert) {
        await render(hbs`<SheetFlyout @title="Items" @onClose={{this.noop}}><:body>12</:body></SheetFlyout>`);
        const flyout = () => document.querySelector('[data-test-sheet-flyout]');
        const css = (name) => flyout().style.getPropertyValue(name);
        const beside = { left: css('--fb-flyout-left'), top: css('--fb-flyout-top') };
        const header = () => flyout().querySelector('.fb-flyout-header');

        await triggerEvent(header(), 'pointerdown', { button: 0, clientX: 500, clientY: 100 });
        await triggerEvent(window, 'pointermove', { clientX: 600, clientY: 300 });
        assert.strictEqual(css('--fb-flyout-left'), beside.left, 'beside the sheet it does not drag');

        await click(document.querySelector('[data-test-sheet-flyout-pop]'));
        assert.dom(flyout()).hasClass('is-popped');
        assert.dom('[data-test-sheet-flyout-pop]', document.body).hasAttribute('aria-label', 'Put back beside the sheet');
        const popped = { left: parseInt(css('--fb-flyout-left'), 10), top: parseInt(css('--fb-flyout-top'), 10) };
        assert.strictEqual(popped.left, Math.max(12, parseInt(beside.left, 10) - 28));
        assert.strictEqual(popped.top, parseInt(beside.top, 10) + 14);

        await triggerEvent(header(), 'pointerdown', { button: 2, clientX: 500, clientY: 100 });
        await triggerEvent(window, 'pointermove', { clientX: 400, clientY: 200 });
        assert.strictEqual(parseInt(css('--fb-flyout-left'), 10), popped.left, 'not with another button');

        await triggerEvent(document.querySelector('[data-test-sheet-flyout-close]'), 'pointerdown', { button: 0, clientX: 500, clientY: 100 });
        await triggerEvent(window, 'pointermove', { clientX: 400, clientY: 200 });
        assert.strictEqual(parseInt(css('--fb-flyout-left'), 10), popped.left, 'not from its buttons');

        await triggerEvent(header(), 'pointerdown', { button: 0, clientX: 500, clientY: 100 });
        await triggerEvent(window, 'pointermove', { clientX: 450, clientY: 140 });
        assert.strictEqual(parseInt(css('--fb-flyout-left'), 10), popped.left - 50);
        assert.strictEqual(parseInt(css('--fb-flyout-top'), 10), popped.top + 40);

        await triggerEvent(window, 'pointermove', { clientX: 500, clientY: -5000 });
        assert.strictEqual(parseInt(css('--fb-flyout-top'), 10), 12, 'its header stays on the screen');

        await triggerEvent(window, 'pointerup');
        await triggerEvent(window, 'pointermove', { clientX: 900, clientY: 400 });
        assert.strictEqual(parseInt(css('--fb-flyout-top'), 10), 12, 'let go, it stays');

        await triggerEvent(header(), 'pointerdown', { button: 0, clientX: 500, clientY: 100 });
        await triggerEvent(window, 'pointercancel');
        await triggerEvent(window, 'pointermove', { clientX: 900, clientY: 400 });
        assert.strictEqual(parseInt(css('--fb-flyout-top'), 10), 12, 'a cancelled drag ends too');

        await click(document.querySelector('[data-test-sheet-flyout-pop]'));
        assert.dom(flyout()).doesNotHaveClass('is-popped');
        assert.strictEqual(css('--fb-flyout-left'), beside.left);
    });

    test('it follows its sheet: hidden while the sheet is, and placed from the page’s rail', async function (assert) {
        this.hidden = 'true';
        await render(hbs`
            <div class="fb-canvas-stage" style="--fb-inset-left: 72px"></div>
            <div aria-hidden={{this.hidden}}>
                <div class="fb-sheet" style="position: fixed; top: 60px; left: 1100px; width: 460px; height: 600px;">
                    <SheetFlyout @title="Stop 4" @width="300" @onClose={{this.noop}}><:body>Holland Village</:body></SheetFlyout>
                </div>
            </div>
        `);
        const flyout = () => document.querySelector('[data-test-sheet-flyout]');

        assert.dom(flyout()).hasClass('is-away').hasAttribute('aria-hidden', 'true');
        assert.strictEqual(flyout().style.getPropertyValue('--fb-flyout-left'), '0px', 'never placed while away');

        this.set('hidden', null);
        await waitUntil(() => !flyout().classList.contains('is-away'));
        await settled();
        const sheet = find('.fb-sheet').getBoundingClientRect();
        assert.strictEqual(flyout().style.getPropertyValue('--fb-flyout-left'), `${Math.round(sheet.left - 12 - 300)}px`, 'beside it, on its left');
        assert.strictEqual(flyout().style.getPropertyValue('--fb-flyout-width'), '300px');

        find('.fb-sheet').style.display = 'none';
        window.dispatchEvent(new Event('resize'));
        await settled();
        assert.dom(flyout()).hasClass('is-away', 'a sheet with no size is away too');
    });

    test('a page whose rail it cannot read leaves the usual edge', async function (assert) {
        await render(hbs`
            <div class="fb-canvas" style="--fb-inset-left: auto"></div>
            <SheetFlyout @title="Items" @onClose={{this.noop}}><:body>12</:body></SheetFlyout>
        `);
        const flyout = document.querySelector('[data-test-sheet-flyout]');
        assert.ok(find('.fb-canvas').contains(flyout), 'it goes in the canvas, outside the window');
        assert.strictEqual(flyout.style.getPropertyValue('--fb-flyout-width'), '372px');
    });

    test('Escape leaves it alone with no way to close it, or a modal over the page', async function (assert) {
        this.close = () => assert.step('close');
        await render(hbs`
            <SheetFlyout @title="Items"><:body>12</:body></SheetFlyout>
        `);
        await triggerKeyEvent(document.body, 'keydown', 'Escape');
        assert.dom('[data-test-sheet-flyout]', document.body).exists();

        const backdrop = document.createElement('div');
        backdrop.className = 'flb--modal-backdrop';
        document.body.append(backdrop);
        try {
            await render(hbs`<SheetFlyout @title="Items" @onClose={{this.close}}><:body>12</:body></SheetFlyout>`);
            await triggerKeyEvent(document.body, 'keydown', 'Escape');
            assert.verifySteps([], 'the modal answers it');
        } finally {
            backdrop.remove();
        }
    });

    test('focus goes back where it was, unless that is gone or the person moved on', async function (assert) {
        const before = document.createElement('button');
        before.textContent = 'Open stop';
        document.body.append(before);
        try {
            before.focus();
            this.set('open', true);
            await render(hbs`{{#if this.open}}<SheetFlyout @title="Items" @onClose={{this.noop}}><:body><input class="inside" /></:body></SheetFlyout>{{/if}}`);
            assert.dom('[data-test-sheet-flyout]', document.body).isFocused();
            this.set('open', false);
            assert.strictEqual(document.activeElement, before, 'back to what opened it');

            this.set('open', true);
            await settled();
            before.remove();
            this.set('open', false);
            assert.notStrictEqual(document.activeElement, before, 'not to something no longer there');
        } finally {
            before.remove();
        }
    });

    test('one closed before it was placed, or moved after it was closed, does nothing more', async function (assert) {
        let flyout;
        this.owner.register(
            'component:sheet-flyout-probe',
            class extends SheetFlyout {
                constructor() {
                    super(...arguments);
                    flyout = this;
                }
            }
        );
        this.set('open', false);
        await render(hbs`{{#if this.open}}<SheetFlyoutProbe @title="Items"><:body>12</:body></SheetFlyoutProbe>{{/if}}`);

        this.set('open', true);
        this.set('open', false);
        await settled();
        assert.strictEqual(flyout.host, null, 'never placed in the page');

        flyout.place();
        assert.strictEqual(flyout.placement, null, 'a late resize is ignored');
    });
});
