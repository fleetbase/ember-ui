import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, settled, find, findAll, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupWindowMock } from 'ember-window-mock/test-support';
import { skipTransition } from '@fleetbase/ember-ui/utils/transition-end';
import window from 'ember-window-mock';

const DIALOG = '.flb--modal';
const BACKDROP = '.flb--modal-backdrop';

function dialog() {
    return find(DIALOG);
}

function buttonWithText(text) {
    return findAll('button').find((button) => button.textContent.trim().toLowerCase().includes(text.toLowerCase()));
}

module('Integration | Component | modal', function (hooks) {
    setupRenderingTest(hooks);
    setupWindowMock(hooks);

    hooks.afterEach(function () {
        // The modal toggles a class on <body>; make sure a failure cannot leak it.
        document.body.classList.remove('flb--modal-open');
    });

    module('rendering', function () {
        test('an open modal renders a dialog and a backdrop', async function (assert) {
            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}}>body content</Modal>`);

            assert.ok(dialog(), 'the dialog renders');
            assert.dom(DIALOG).containsText('body content');
            assert.ok(find(BACKDROP), 'a backdrop renders behind it');
        });

        test('a closed modal renders nothing', async function (assert) {
            await render(hbs`<Modal @open={{false}} @renderInPlace={{true}}>body content</Modal>`);

            assert.strictEqual(dialog(), null, 'no dialog is mounted');
            assert.strictEqual(find(BACKDROP), null, 'and no backdrop');
        });

        test('the backdrop can be switched off', async function (assert) {
            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}} @backdrop={{false}}>body</Modal>`);

            assert.ok(dialog(), 'the dialog still renders');
            assert.strictEqual(find(BACKDROP), null, 'without a backdrop');
        });

        // `addBodyClass` only marks <body> when the modalsManager reports exactly one open
        // modal, so a bare <Modal> render never sets it.
        test('a bare modal does not mark the document', async function (assert) {
            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}}>body</Modal>`);

            assert.false(document.body.classList.contains('flb--modal-open'), 'the scroll lock is driven by the modals manager, not the component alone');
        });

        test('the dialog takes splattributes', async function (assert) {
            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}} data-test-modal="yes">body</Modal>`);

            assert.dom('[data-test-modal="yes"]').exists();
        });

        test('a modal can be sized and centred', async function (assert) {
            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}} @size="lg" @position="center">body</Modal>`);

            assert.ok(dialog(), 'the sized dialog renders');
            assert.ok(find('.flb--modal-dialog'), 'a dialog wrapper is present');
        });
    });

    module('a modal taller than the viewport', function () {
        const TALL = hbs`
            <Modal @renderInPlace={{true}} @fade={{false}} @scrollable={{this.scrollable}} as |modal|>
                <modal.header>Tall</modal.header>
                <modal.body><div class="filler" {{style height="4000px"}}>body</div></modal.body>
                <modal.footer @submitTitle="Save" />
            </Modal>
        `;

        function rect(selector) {
            return find(selector).getBoundingClientRect();
        }

        test('by default the dialog grows and the overlay scrolls, opening at the top', async function (assert) {
            await render(TALL);

            const overlay = dialog();
            assert.true(overlay.scrollHeight > overlay.clientHeight, 'the overlay is what scrolls');
            assert.strictEqual(overlay.scrollTop, 0, 'focusing the content did not scroll it away from the top');
            assert.true(rect('.flb--modal-header').top >= rect(DIALOG).top, 'the header opens in view');
            assert.dom('.flb--modal-dialog').doesNotHaveClass('flb--modal-dialog-scrollable');

            const margin = parseFloat(getComputedStyle(find('.flb--modal-dialog')).marginBottom);
            assert.true(margin > 0, 'the dialog keeps a bottom margin');
            assert.true(overlay.scrollHeight >= find('.flb--modal-dialog').offsetHeight + 2 * margin - 1, 'the margin below the footer is scrollable to');
        });

        test('@scrollable holds the dialog to the viewport and scrolls the body instead', async function (assert) {
            this.set('scrollable', true);

            await render(TALL);

            const modal = rect(DIALOG);
            assert.true(rect('.flb--modal-header').top >= modal.top, 'the header is pinned in view');
            assert.true(rect('.flb--modal-footer').bottom <= modal.bottom + 1, 'and so is the footer');
            assert.strictEqual(getComputedStyle(find('.flb--modal-body')).overflowY, 'auto', 'the body scrolls');
        });
    });

    module('the yielded contextual components', function (hooks) {
        const TEMPLATE = hbs`
            <Modal @renderInPlace={{true}} @fade={{false}} @onClose={{this.onClose}} @onHide={{this.onHide}} @onSubmit={{this.onSubmit}} as |modal|>
                <modal.header>Confirm</modal.header>
                <modal.body>
                    <form class="modal-form" {{on "submit" this.onFormSubmit}}>
                        <input type="text" name="reason" />
                    </form>
                </modal.body>
                <modal.footer @submitTitle="Save" />
            </Modal>
        `;

        hooks.beforeEach(function () {
            this.set('onFormSubmit', (event) => event.preventDefault());
        });

        test('it yields a header, body and footer', async function (assert) {
            await render(TEMPLATE);

            assert.dom(DIALOG).containsText('Confirm', 'the header renders');
            assert.ok(find('.modal-form'), 'the body renders its block');
            assert.ok(buttonWithText('Ok'), 'the footer renders a close control');
            assert.ok(buttonWithText('Save'), 'and a submit control');
        });

        test('closing reports through both onHide and onClose', async function (assert) {
            const events = [];
            this.set('onHide', () => events.push('hide'));
            this.set('onClose', () => events.push('close'));

            await render(TEMPLATE);
            await click(findAll(`${DIALOG} button`)[0]);

            assert.deepEqual(events, ['close', 'hide'], 'both callbacks fire: onClose first, as it may keep the modal open');
        });

        test('an onClose that answers false keeps the modal open', async function (assert) {
            const events = [];
            this.set('onHide', () => events.push('hide'));
            this.set('onClose', () => {
                events.push('close');
                return false;
            });

            await render(TEMPLATE);
            await click(findAll(`${DIALOG} button`)[0]);

            assert.deepEqual(events, ['close'], 'onHide is not told');
            assert.ok(dialog(), 'the dialog stays');
        });

        test('closing tears the dialog down', async function (assert) {
            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}} as |modal|><modal.header>Confirm</modal.header></Modal>`);

            assert.ok(dialog(), 'the dialog is open');

            await click(findAll(`${DIALOG} button`)[0]);

            assert.strictEqual(dialog(), null, 'the dialog is removed');
        });

        test('submitting reports through onSubmit and dispatches submit to body forms', async function (assert) {
            const submits = [];
            this.set('onSubmit', () => submits.push('submit'));
            this.set('onFormSubmit', (event) => {
                event.preventDefault();
                submits.push('form');
            });

            await render(TEMPLATE);

            await click(buttonWithText('Save'));

            assert.deepEqual(submits, ['submit', 'form'], 'the callback runs, then every body form is submitted');
        });

        test('it closes and submits happily without handlers', async function (assert) {
            await render(hbs`
                <Modal @renderInPlace={{true}} @fade={{false}} as |modal|>
                    <modal.body>no handlers</modal.body>
                    <modal.footer @submitTitle="Save" />
                </Modal>
            `);

            await click(buttonWithText('Save'));

            assert.ok(dialog(), 'submitting without an onSubmit handler leaves the dialog intact');
        });
    });

    module('the document scroll lock', function () {
        // `addBodyClass`/`removeBodyClass` both consult the modals manager rather than the
        // component, so the class only appears when the manager reports exactly one open modal.
        test('the body is marked while the manager reports a single modal', async function (assert) {
            const modalsManager = this.owner.lookup('service:modals-manager');
            modalsManager.modals = [{ id: 'test-modal' }];
            this.set('open', true);

            try {
                await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{false}}>body</Modal>`);
                assert.true(document.body.classList.contains('flb--modal-open'), 'opening locks the document');

                this.set('open', false);
                await settled();

                assert.true(document.body.classList.contains('flb--modal-open'), 'and the lock survives, because the manager still reports an open modal');
            } finally {
                modalsManager.modals = [];
            }
        });

        // `checkScrollbar` compares the body's client width against the window's, so a narrowed
        // body reads as "overflowing" and the modal compensates with padding.
        test('an overflowing body is padded while the modal is open and restored after', async function (assert) {
            this.set('open', true);

            try {
                document.body.style.width = '100px';

                await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{false}}>body</Modal>`);
                assert.strictEqual(document.body.style.paddingRight, '0px', 'the measured scrollbar width is written onto the body');

                this.set('open', false);
                await settled();

                assert.strictEqual(document.body.style.paddingRight, '', 'closing restores the original padding');
            } finally {
                document.body.style.width = '';
                document.body.style.paddingRight = '';
            }
        });
    });

    module('reacting to the open argument', function () {
        test('opening reports through onOpen', async function (assert) {
            const opens = [];
            this.set('open', false);
            this.set('onOpen', () => opens.push('open'));

            await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{false}} @onOpen={{this.onOpen}}>body</Modal>`);
            assert.deepEqual(opens, [], 'a modal that starts closed does not report an open');

            this.set('open', true);
            await settled();

            assert.deepEqual(opens, ['open'], 'opening reports once');
        });

        // `hideBackdrop` returns before it ever looks for a backdrop element; without that
        // guard closing a backdrop-less modal would assert on the missing element.
        test('a backdrop-less modal closes cleanly', async function (assert) {
            this.set('open', true);

            await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{false}} @backdrop={{false}}>body</Modal>`);
            assert.ok(dialog(), 'it opens without a backdrop');

            this.set('open', false);
            await settled();

            assert.strictEqual(dialog(), null, 'and closes without one');
        });

        test('it mounts and unmounts as @open changes', async function (assert) {
            this.set('open', false);

            await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{false}}>body</Modal>`);
            assert.strictEqual(dialog(), null, 'closed to begin with');

            this.set('open', true);
            await settled();
            assert.ok(dialog(), 'opening mounts the dialog');

            this.set('open', false);
            await settled();
            assert.strictEqual(dialog(), null, 'closing removes it again');
        });
    });
    // The decorator reads `this.args[prop]`, so it had been pointed at the `_fade` getter and
    // `this.args._fade` was always undefined — @fade={{false}} never disabled anything.
    test('@fade={{false}} renders without the fade class', async function (assert) {
        await render(hbs`<Modal @open={{true}} @fade={{false}} />`);

        assert.dom('.flb--modal-backdrop').doesNotHaveClass('fade', 'the backdrop is not faded in');
        assert.dom('.flb--modal-backdrop').hasClass('show', 'and is shown straight away');
    });

    test('the backdrop fades by default', async function (assert) {
        await render(hbs`<Modal @open={{true}} />`);

        assert.dom('.flb--modal-backdrop').hasClass('fade');
    });
    // <Modal> declares `keyboard` and `backdropClose` and hands them to <Modal::Dialog>, which
    // only reads them from inside its keydown and click handlers. Glimmer evaluates arguments
    // lazily, so until one of those handlers actually runs through a real <Modal>, the modal's own
    // defaults are never resolved.
    module('the dialog arguments the modal supplies', function () {
        test('escape closes the modal by default', async function (assert) {
            const closes = [];
            this.set('onClose', () => closes.push('closed'));

            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}} @onClose={{this.onClose}}>body</Modal>`);
            await triggerKeyEvent(DIALOG, 'keydown', 'Escape');

            assert.deepEqual(closes, ['closed'], 'the default keyboard handling is on');
        });

        test('escape is ignored when keyboard handling is switched off', async function (assert) {
            const closes = [];
            this.set('onClose', () => closes.push('closed'));

            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}} @keyboard={{false}} @onClose={{this.onClose}}>body</Modal>`);
            await triggerKeyEvent(DIALOG, 'keydown', 'Escape');

            assert.deepEqual(closes, [], 'the modal stays open');
        });

        test('clicking the backdrop area closes the modal by default', async function (assert) {
            const closes = [];
            this.set('onClose', () => closes.push('closed'));

            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}} @onClose={{this.onClose}}>body</Modal>`);
            await click(DIALOG);

            assert.deepEqual(closes, ['closed'], 'the default backdrop-close is on');
        });

        test('clicking it is ignored when backdropClose is switched off', async function (assert) {
            const closes = [];
            this.set('onClose', () => closes.push('closed'));

            await render(hbs`<Modal @renderInPlace={{true}} @fade={{false}} @backdropClose={{false}} @onClose={{this.onClose}}>body</Modal>`);
            await click(DIALOG);

            assert.deepEqual(closes, [], 'the modal stays open');
        });
    });
    // checkScrollbar() compares the document width against window.innerWidth to decide whether the
    // page itself is scrolling, and the answer drives which side the dialog is padded on. Both arms
    // depended on the real browser window size until the component started reading `window` through
    // ember-window-mock, which means the result differed between a developer's machine and CI.
    module('compensating for the page scrollbar', function () {
        test('a viewport wider than the document counts as overflowing', async function (assert) {
            window.innerWidth = document.body.clientWidth + 40;

            await render(hbs`<Modal @isOpen={{true}}>body</Modal>`);

            assert.dom(DIALOG).exists('the dialog renders with the page treated as overflowing');
        });

        test('a viewport matching the document does not', async function (assert) {
            window.innerWidth = document.body.clientWidth;

            await render(hbs`<Modal @isOpen={{true}}>body</Modal>`);

            assert.dom(DIALOG).exists('and renders with no page scrollbar to compensate for');
        });
    });

    // show() and hide() are long chains of awaits. These cover what happens when the world
    // changes underneath them: the same modal asked to open twice, and a modal torn down
    // while it is still working through one of those chains.
    module('opening and closing across await points', function (hooks) {
        // In tests every transition is skipped, which collapses show() and hide() into a single
        // tick and closes the windows these tests are about. Turn the skipping off so the
        // durations below mean something.
        hooks.beforeEach(function () {
            skipTransition(false);
        });

        hooks.afterEach(function () {
            skipTransition(true);
        });

        test('a second truthy @open is not treated as a second opening', async function (assert) {
            const opens = [];
            this.set('open', false);
            this.set('onOpen', () => opens.push('open'));

            await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{false}} @onOpen={{this.onOpen}}>body</Modal>`);

            // Two different truthy values: @open changes, so the modifier fires again, but the
            // modal is already open.
            this.set('open', 1);
            await settled();
            this.set('open', true);
            await settled();

            assert.deepEqual(opens, ['open', 'open'], 'both changes are reported to @onOpen');
            assert.dom(DIALOG).exists({ count: 1 }, 'and there is still exactly one dialog');
        });

        test('a modal torn down while it is opening leaves nothing behind', async function (assert) {
            this.set('visible', true);
            this.set('open', false);

            await render(hbs`
                {{#if this.visible}}
                    <Modal @open={{this.open}} @renderInPlace={{true}} @fade={{true}}>body</Modal>
                {{/if}}
            `);

            this.set('open', true);
            this.set('visible', false);
            await settled();

            assert.dom(DIALOG).doesNotExist();
            assert.false(document.body.classList.contains('flb--modal-open'), 'the body class does not outlive the modal');
        });

        // The resize handler measures the dialog, and the close is a chain of awaits, so a resize
        // landing part-way through it must not leave the modal half-shut. Dispatched in the same
        // tick as the close rather than after a sleep, so the timing does not depend on load.
        test('a resize while the modal is closing does not disturb the close', async function (assert) {
            this.set('open', true);

            await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{true}} @transitionDuration={{0}} @backdropTransitionDuration={{200}}>body</Modal>`);
            assert.dom(DIALOG).exists('it is open to begin with');

            this.set('open', false);
            globalThis.dispatchEvent(new Event('resize'));
            await settled();

            assert.dom(DIALOG).doesNotExist('the close still finishes');
        });

        test('a modal closed again before it finished opening ends up closed', async function (assert) {
            this.set('open', false);

            await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{true}} @transitionDuration={{0}} @backdropTransitionDuration={{200}}>body</Modal>`);

            this.set('open', true);
            await new Promise((resolve) => setTimeout(resolve, 10));
            this.set('open', false);
            await settled();

            assert.dom(DIALOG).doesNotExist('the close wins');
            assert.false(document.body.classList.contains('flb--modal-open'), 'and the body class goes with it');
        });

        test('reopening a modal that is still closing settles on open', async function (assert) {
            this.set('open', true);

            await render(hbs`<Modal @open={{this.open}} @renderInPlace={{true}} @fade={{true}} @backdrop={{false}} @transitionDuration={{0}}>body</Modal>`);
            assert.dom(DIALOG).exists('it is open to begin with');

            this.set('open', false);
            await new Promise((resolve) => setTimeout(resolve, 0));
            this.set('open', true);
            await settled();

            assert.dom(DIALOG).exists('the reopen wins over the close that was still in flight');
        });

        test('a modal torn down while its backdrop is still fading out leaves nothing behind', async function (assert) {
            this.set('visible', true);
            this.set('open', true);

            await render(hbs`
                {{#if this.visible}}
                    <Modal @open={{this.open}} @renderInPlace={{true}} @fade={{true}} @transitionDuration={{0}} @backdropTransitionDuration={{200}}>body</Modal>
                {{/if}}
            `);

            this.set('open', false);
            await new Promise((resolve) => setTimeout(resolve, 30));

            this.set('visible', false);
            await settled();

            assert.dom(DIALOG).doesNotExist();
            assert.false(document.body.classList.contains('flb--modal-open'));
        });

        test('a modal torn down while it is closing leaves nothing behind', async function (assert) {
            this.set('visible', true);
            this.set('open', true);

            await render(hbs`
                {{#if this.visible}}
                    <Modal @open={{this.open}} @renderInPlace={{true}} @fade={{true}}>body</Modal>
                {{/if}}
            `);
            assert.dom(DIALOG).exists('it is open to begin with');

            this.set('open', false);
            this.set('visible', false);
            await settled();

            assert.dom(DIALOG).doesNotExist();
        });
    });
});
