import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

function buttonWithText(text) {
    return [...document.querySelectorAll('button')].find((button) => button.textContent.trim().includes(text));
}

module('Integration | Component | modal/layouts/confirm', function (hooks) {
    setupRenderingTest(hooks);

    test('it renders the title inside the confirmation body', async function (assert) {
        this.set('options', { title: 'Delete this order?' });

        await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} />`);

        assert.dom('#modal-headline').hasText('Delete this order?', 'the headline is labelled for the dialog');
    });

    test('it omits the body paragraph when no body is given', async function (assert) {
        this.set('options', { title: 'Delete?' });

        await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} />`);

        assert.dom('.flb--modal-message-body').doesNotExist('no body paragraph is rendered');
    });

    test('it renders the body text when supplied', async function (assert) {
        this.set('options', { title: 'Delete?', body: 'This cannot be undone.' });

        await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} />`);

        assert.dom('.flb--modal-message-body').hasText('This cannot be undone.');
    });

    test('an eyebrow names the question: Confirm, Destructive for a danger action, or the one given', async function (assert) {
        this.set('options', { title: 'Dispatch 3 orders?' });
        await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} />`);
        assert.dom('[data-test-modal-eyebrow]').hasText('Confirm');
        assert.dom('.flb--default-modal').doesNotHaveClass('is-tone-critical');
        assert.dom('svg.text-red-600').doesNotExist('no warning glyph: the eyebrow carries the tone');

        this.set('options', { title: 'Delete fleet?', acceptButtonScheme: 'danger' });
        await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} />`);
        assert.dom('[data-test-modal-eyebrow]').hasText('Destructive');
        assert.dom('.flb--default-modal').hasClass('is-tone-critical');

        this.set('options', { title: 'Archive?', eyebrow: 'Archive' });
        await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} />`);
        assert.dom('[data-test-modal-eyebrow]').hasText('Archive');
    });

    test('@onConfirm is wired to the accept button', async function (assert) {
        let confirms = 0;
        this.set('options', { title: 'x' });
        this.set('onConfirm', () => confirms++);

        await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} @onConfirm={{this.onConfirm}} />`);
        await click(buttonWithText('Confirm'));

        assert.strictEqual(confirms, 1);
    });

    test('@onDecline is wired to the decline button', async function (assert) {
        let declines = 0;
        this.set('options', { title: 'x' });
        this.set('onDecline', () => declines++);

        await render(hbs`<Modal::Layouts::Confirm @options={{this.options}} @onDecline={{this.onDecline}} />`);
        await click(buttonWithText('Cancel'));

        assert.strictEqual(declines, 1);
    });

    test('it renders with no options at all', async function (assert) {
        await render(hbs`<Modal::Layouts::Confirm />`);

        assert.dom('.flb--default-modal').exists();
        assert.dom('#modal-headline').hasText('', 'a missing title renders an empty headline rather than crashing');
    });
});
