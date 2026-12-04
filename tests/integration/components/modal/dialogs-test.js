import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, find, findAll, settled, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellTheme, setShellTheme, renderShell, eachShellTheme, shellToken } from '@fleetbase/ember-ui/test-support';

function buttonWithText(text) {
    return [...document.querySelectorAll('button')].find((button) => button.textContent.trim().includes(text));
}

/** A colour as the browser resolves it, so a token compares with a computed style. */
function resolved(color) {
    const probe = document.createElement('div');
    probe.style.color = color;
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
}

module('Integration | Component | modal dialogs (B4)', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

    module('eyebrow and tone', function () {
        test('an eyebrow comes from the options, else from the layout, else there is none', async function (assert) {
            this.set('options', { title: 'Assign driver to 3 orders' });
            await render(hbs`<Modal::Default @options={{this.options}} />`);
            assert.dom('[data-test-modal-eyebrow]').doesNotExist();
            assert.dom('.flb--modal-heading .flb--modal-title').hasText('Assign driver to 3 orders');

            await render(hbs`<Modal::Default @options={{this.options}} @eyebrow="Bulk action" />`);
            assert.dom('[data-test-modal-eyebrow]').hasText('Bulk action');

            this.set('options', { title: 'x', eyebrow: 'Reassign' });
            await render(hbs`<Modal::Default @options={{this.options}} @eyebrow="Bulk action" />`);
            assert.dom('[data-test-modal-eyebrow]').hasText('Reassign', 'the options win');
        });

        test('the tone: a named one, critical for a danger action, else the layout’s, else none', async function (assert) {
            const toneOf = () => [...find('.flb--default-modal').classList].find((name) => name.startsWith('is-tone-')) ?? null;

            await render(hbs`<Modal::Default />`);
            assert.strictEqual(toneOf(), null, 'no options, no tone');

            this.set('options', { tone: 'progress' });
            await render(hbs`<Modal::Default @options={{this.options}} @tone="bulk" />`);
            assert.strictEqual(toneOf(), 'is-tone-progress');

            this.set('options', { tone: 'loud', acceptButtonType: 'danger' });
            await render(hbs`<Modal::Default @options={{this.options}} @tone="bulk" />`);
            assert.strictEqual(toneOf(), 'is-tone-critical', 'an unknown tone is ignored; a danger accept button is critical');

            this.set('options', { acceptButtonScheme: 'primary' });
            await render(hbs`<Modal::Default @options={{this.options}} @tone="bulk" />`);
            assert.strictEqual(toneOf(), 'is-tone-bulk');
        });

        test('the bulk-action, progress and option-prompt layouts name themselves', async function (assert) {
            this.set('options', { title: 'Assign driver', promptOptions: ['kenji_tan', 'amara_chen'], selected: 'kenji_tan' });

            await render(hbs`<Modal::Layouts::BulkAction @options={{this.options}} />`);
            assert.dom('[data-test-modal-eyebrow]').hasText('Bulk action');
            assert.dom('.flb--default-modal').hasClass('is-tone-bulk');

            await render(hbs`<Modal::Layouts::Progress @options={{this.options}} />`);
            assert.dom('[data-test-modal-eyebrow]').hasText('Progress');
            assert.dom('.flb--default-modal').hasClass('is-tone-progress');

            await render(hbs`<Modal::Layouts::OptionPrompt @options={{this.options}} />`);
            assert.dom('[data-test-modal-eyebrow]').hasText('Choose one');
            const [first, second] = findAll('.flb--modal-choice');
            assert.dom(first).hasClass('checked').containsText('Kenji tan');
            assert.dom(second).doesNotHaveClass('checked');
            await click('#option_1');
            assert.dom(second).hasClass('checked', 'the chosen card is marked');
        });

        test('the actions are text only unless a dialog asks for icons', async function (assert) {
            this.set('options', { title: 'x' });
            await render(hbs`<Modal::Default @options={{this.options}} />`);
            assert.dom('.flb--modal-footer .btn-icon-wrapper').doesNotExist();

            this.set('options', { title: 'x', acceptButtonIcon: 'check', declineButtonIcon: 'times' });
            await render(hbs`<Modal::Default @options={{this.options}} />`);
            assert.dom('.flb--modal-footer .btn-icon-wrapper').exists({ count: 2 });
        });
    });

    module('typed confirmation', function () {
        test('what cannot be undone is accepted only once its name is typed', async function (assert) {
            const confirms = [];
            this.set('options', { title: 'Delete fleet "CityOps"?', acceptButtonText: 'Delete fleet', acceptButtonScheme: 'danger', confirmText: 'CityOps' });
            this.set('confirm', (...args) => confirms.push(args));
            await render(hbs`<Modal::Default @options={{this.options}} @confirm={{this.confirm}} />`);

            assert.dom('[data-test-modal-typed-confirmation]').hasText('Type CityOps to confirm');
            assert.dom('.flb--modal-typed-confirmation-input').hasAttribute('aria-label', 'Type CityOps to confirm').doesNotHaveClass('is-mismatched');
            assert.dom(buttonWithText('Delete fleet')).isDisabled();

            await fillIn('.flb--modal-typed-confirmation-input', 'CityOp');
            assert.dom('.flb--modal-typed-confirmation-input').hasClass('is-mismatched');
            assert.dom(buttonWithText('Delete fleet')).isDisabled();

            await fillIn('.flb--modal-typed-confirmation-input', ' CityOps ');
            assert.dom('.flb--modal-typed-confirmation-input').doesNotHaveClass('is-mismatched');
            assert.dom(buttonWithText('Delete fleet')).isEnabled();
            await click(buttonWithText('Delete fleet'));
            assert.strictEqual(confirms.length, 1, 'accepted');
        });

        test('a submit from elsewhere waits for the name too, and without @confirm does nothing', async function (assert) {
            const confirms = [];
            this.set('options', { title: 'x', confirmText: 'CityOps' });
            this.set('confirm', () => confirms.push(true));
            await render(hbs`
                <Modal::Default @options={{this.options}} @confirm={{this.confirm}} as |options modal|>
                    <button type="button" data-test-submit {{on "click" modal.submit}}>Submit</button>
                </Modal::Default>
            `);

            await click('[data-test-submit]');
            assert.strictEqual(confirms.length, 0, 'not while the name is owed');
            await fillIn('.flb--modal-typed-confirmation-input', 'CityOps');
            await click('[data-test-submit]');
            assert.strictEqual(confirms.length, 1);

            this.set('options', { title: 'x' });
            await render(hbs`
                <Modal::Default @options={{this.options}} as |options modal|>
                    <button type="button" data-test-submit {{on "click" modal.submit}}>Submit</button>
                </Modal::Default>
            `);
            await click('[data-test-submit]');
            assert.dom('[data-test-modal-typed-confirmation]').doesNotExist();
        });
    });

    eachShellTheme((theme) => {
        test(`in ${theme} a dialog reads as the mock: 16px card, eyebrow, 16px title, 36px actions`, async function (assert) {
            setShellTheme(theme);
            // As modalsManager.confirm() opens it.
            this.set('options', {
                title: 'Delete fleet "CityOps"?',
                body: '1 driver and 3 vehicles will be unassigned.',
                acceptButtonScheme: 'danger',
                confirmText: 'CityOps',
                hideTitle: true,
                modalClass: 'flb--confirm-modal modal-sm',
            });
            await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} />`);

            const content = getComputedStyle(find('.flb--modal-content'));
            assert.strictEqual(content.borderTopLeftRadius, '16px');
            assert.strictEqual(content.backgroundColor, resolved(shellToken('surface')), 'on the surface');
            assert.strictEqual(content.borderTopWidth, '4px', 'a destructive dialog is marked along its top edge');
            assert.strictEqual(content.borderTopColor, resolved(shellToken('danger')));
            assert.strictEqual(content.borderLeftColor, resolved(shellToken('border')));
            assert.true(content.boxShadow.includes('60px'), 'the deep modal shadow');
            assert.strictEqual(getComputedStyle(find('.flb--modal-header')).display, 'none', 'no title bar: the message names itself');

            const message = getComputedStyle(find('.flb--modal-message'));
            assert.deepEqual([message.paddingTop, message.paddingLeft, message.rowGap], ['20px', '20px', '12px']);
            const eyebrow = getComputedStyle(find('[data-test-modal-eyebrow]'));
            assert.deepEqual([eyebrow.fontSize, eyebrow.fontWeight, eyebrow.textTransform], ['11px', '700', 'uppercase']);
            assert.strictEqual(eyebrow.color, resolved(shellToken('critical')));
            const title = getComputedStyle(find('.flb--modal-message-title'));
            assert.deepEqual([title.fontSize, title.fontWeight], ['16px', '700']);
            assert.strictEqual(getComputedStyle(find('.flb--modal-message-body')).color, resolved(shellToken('muted')));

            assert.strictEqual(getComputedStyle(find('.flb--modal-typed-confirmation-input')).height, '36px');

            const footer = getComputedStyle(find('.flb--modal-footer'));
            assert.strictEqual(footer.backgroundColor, 'rgba(0, 0, 0, 0)', 'no grey band');
            assert.deepEqual([footer.paddingTop, footer.paddingRight, footer.borderTopWidth], ['20px', '20px', '0px']);
            const accept = getComputedStyle(buttonWithText('Confirm'));
            assert.deepEqual([accept.height, accept.borderTopLeftRadius, accept.fontWeight], ['36px', '10px', '600']);
            assert.strictEqual(getComputedStyle(buttonWithText('Cancel')).fontWeight, '500');
        });
    });

    module('in the shell', function () {
        test('a modal dims the page, not the chrome; its own backdrop goes clear', async function (assert) {
            this.set('open', false);
            const canvas = await renderShell(hbs`
                <Layout::Canvas>
                    {{#if this.open}}<Modal::Default @options={{hash title="Dispatch 3 orders?"}} />{{/if}}
                </Layout::Canvas>
            `);
            const stage = canvas.querySelector('.fb-canvas-stage');
            const scrim = () => getComputedStyle(stage, '::after');

            assert.strictEqual(scrim().opacity, '0', 'no scrim without a modal');
            assert.strictEqual(scrim().zIndex, getComputedStyle(canvas.querySelector('.fb-canvas-content')).zIndex, 'the scrim is the stage’s last layer, over the content');
            assert.strictEqual(scrim().backgroundColor, resolved(shellToken('scrim')));

            this.set('open', true);
            await settled();
            await waitUntil(() => scrim().opacity === '1', { timeout: 2000 });
            assert.strictEqual(scrim().opacity, '1', 'the page is dimmed');
            assert.strictEqual(getComputedStyle(find('.flb--default-modal + .flb--modal-backdrop')).backgroundColor, 'rgba(0, 0, 0, 0)', 'the full-screen backdrop is clear');
        });

        test('outside the shell the modal keeps its full-screen backdrop', async function (assert) {
            await render(hbs`<Modal::Default @options={{hash title="x"}} />`);

            assert.notStrictEqual(getComputedStyle(find('.flb--default-modal + .flb--modal-backdrop')).backgroundColor, 'rgba(0, 0, 0, 0)');
        });
    });
});

/** Toasts are ember-cli-notifications' markup; the console renders them, so here they are built by hand. */
module('Integration | Styles | toasts (B4)', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

    function toasts(kinds) {
        const container = document.createElement('div');
        container.className = 'ember-cli-notifications-notification__container ember-cli-notifications-notification__container--top';
        for (const kind of kinds) {
            container.insertAdjacentHTML(
                'beforeend',
                `<div class="c-notification c-notification--${kind}"><div class="c-notification__icon">✓</div><div class="c-notification__content">${kind}<div class="c-notification__close">×</div></div><div class="c-notification__countdown"></div></div>`
            );
        }
        document.body.appendChild(container);
        return container;
    }

    hooks.afterEach(function () {
        document.querySelectorAll('.ember-cli-notifications-notification__container').forEach((element) => element.remove());
    });

    eachShellTheme((theme) => {
        test(`in ${theme} toasts are dark 12px chips; an error is red; at most three show`, async function (assert) {
            await renderShell(hbs`<Layout::Canvas />`, { theme });
            const container = toasts(['info', 'success', 'warning', 'error']);
            const [info, success, warning, error] = container.children;

            const chip = getComputedStyle(success);
            assert.strictEqual(chip.backgroundColor, resolved(shellToken('toast-bg')));
            assert.strictEqual(chip.color, resolved(shellToken('toast-fg')));
            assert.deepEqual([chip.borderTopLeftRadius, chip.paddingTop, chip.paddingLeft, chip.fontSize], ['12px', '10px', '12px', '13px']);
            assert.strictEqual(getComputedStyle(success.querySelector('.c-notification__icon')).color, resolved(shellToken('toast-ok')));
            assert.strictEqual(getComputedStyle(warning.querySelector('.c-notification__icon')).color, resolved(shellToken('toast-warn')));
            assert.strictEqual(getComputedStyle(success.querySelector('.c-notification__close')).color, resolved(shellToken('toast-action')));

            assert.strictEqual(getComputedStyle(error).backgroundColor, resolved(shellToken('toast-critical-bg')));
            assert.strictEqual(getComputedStyle(error.querySelector('.c-notification__close')).color, resolved(shellToken('toast-critical-fg')));

            assert.strictEqual(getComputedStyle(info).display, 'none', 'the oldest of four waits unseen');
            assert.strictEqual(getComputedStyle(success).display, 'flex');
            assert.strictEqual(getComputedStyle(container).top, shellToken('inset-top'), 'under the context bar');
        });
    });
});
