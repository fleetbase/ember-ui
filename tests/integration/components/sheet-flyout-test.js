import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { flyoutBox } from '@fleetbase/ember-ui/components/sheet-flyout';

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
});
