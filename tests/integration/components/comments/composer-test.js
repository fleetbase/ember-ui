import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, fillIn, render, settled, triggerKeyEvent, waitFor } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | comments/composer', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.posted = [];
        this.submit = async (content) => this.posted.push(content);
    });

    test('Escape closes only the field, keeps the text, and gives focus back to the line', async function (assert) {
        this.outer = () => assert.step('outer keydown');
        await render(hbs`
            {{! template-lint-disable no-invalid-interactive }}
            <div {{on "keydown" this.outer}}>
                <Comments::Composer @placeholder="Say it" @isTeamOnly={{true}} @onSubmit={{this.submit}} />
            </div>
        `);
        assert.dom('[data-test-comment-line]').containsText('Say it').containsText('Team only');

        await click('[data-test-comment-line]');
        assert.dom('[data-test-comment-input]').isFocused('the field is focused when it opens');
        assert.dom('[data-test-comment-field]').containsText('Team only');
        await fillIn('[data-test-comment-input]', 'Gate code 4411');
        await triggerKeyEvent('[data-test-comment-input]', 'keydown', 'Escape');

        assert.dom('[data-test-comment-input]').doesNotExist();
        assert.dom('[data-test-comment-line]').containsText('Gate code 4411', 'the text stays');
        assert.dom('[data-test-comment-line]').isFocused();
        assert.verifySteps([], 'the panel the field is in does not hear Escape');
    });

    test('the command modifier with Enter posts, and only what can be posted', async function (assert) {
        await render(hbs`<Comments::Composer @onSubmit={{this.submit}} />`);
        await click('[data-test-comment-line]');

        await fillIn('[data-test-comment-input]', 'a');
        await triggerKeyEvent('[data-test-comment-input]', 'keydown', 'Enter', { metaKey: true });
        assert.deepEqual(this.posted, [], 'one letter is too short');

        await fillIn('[data-test-comment-input]', '  Use the side gate  ');
        await triggerKeyEvent('[data-test-comment-input]', 'keydown', 'Enter');
        assert.deepEqual(this.posted, [], 'Enter alone is a new line');

        await triggerKeyEvent('[data-test-comment-input]', 'keydown', 'Enter', { ctrlKey: true, isComposing: true });
        assert.deepEqual(this.posted, [], 'not while an input method is composing');

        await triggerKeyEvent('[data-test-comment-input]', 'keydown', 'Enter', { ctrlKey: true });
        assert.deepEqual(this.posted, ['Use the side gate']);
        assert.dom('[data-test-comment-input]').doesNotExist('it closes once posted');
        assert.dom('[data-test-comment-line]').hasText('Write a comment');
    });

    test('an open one stays open once posted, and Cancel hands back to the caller', async function (assert) {
        this.cancel = () => assert.step('cancel');
        await render(hbs`<Comments::Composer @isOpen={{true}} @label="Reply" @onSubmit={{this.submit}} @onCancel={{this.cancel}} />`);

        assert.dom('[data-test-comment-submit]').hasText('Reply').isDisabled();
        assert.dom('[data-test-comment-submit]').hasAttribute('title', /^Reply \(.+⏎\)$/);
        await fillIn('[data-test-comment-input]', 'Thanks');
        await click('[data-test-comment-submit]');

        assert.deepEqual(this.posted, ['Thanks']);
        assert.dom('[data-test-comment-input]').hasValue('');

        await click('.fb-comments-button:not(.is-primary)');
        assert.verifySteps(['cancel']);
        assert.dom('[data-test-comment-input]').exists('the caller decides whether it goes');
    });

    test('a failed one says so, and Discard puts back what was there', async function (assert) {
        this.refuse = async () => {
            throw new Error('no');
        };
        await render(hbs`<Comments::Composer @value="Bay is on the left." @onSubmit={{this.refuse}} />`);
        await click('[data-test-comment-line]');

        assert.dom('[data-test-comment-submit]').isDisabled('the same text is nothing to save');
        await fillIn('[data-test-comment-input]', 'Bay is on the right.');
        await click('[data-test-comment-submit]');

        assert.dom('[role="alert"]').containsText('Not saved');
        assert.dom('[data-test-comment-submit]').hasText('Try again');
        await click('.fb-comments-button:not(.is-primary)');

        assert.dom('[role="alert"]').doesNotExist();
        assert.dom('[data-test-comment-line]').hasText('Bay is on the left.');
    });

    test('while it saves nothing can close it, and once it is gone the answer changes nothing', async function (assert) {
        let finish;
        this.slow = () => new Promise((resolve) => (finish = resolve));
        this.set('shown', true);
        await render(hbs`{{#if this.shown}}<Comments::Composer @isOpen={{true}} @onSubmit={{this.slow}} />{{/if}}`);
        await fillIn('[data-test-comment-input]', 'On my way');

        click('[data-test-comment-submit]');
        await waitFor('[aria-busy="true"]');
        assert.dom('[data-test-comment-submit]').hasText('Saving…');
        assert.dom('[data-test-comment-input]').isDisabled('so Escape cannot reach it');
        assert.dom('.fb-comments-button:not(.is-primary)').isDisabled();

        this.set('shown', false);
        finish();
        await settled();
        assert.dom('[data-test-comment-field]').doesNotExist();
    });
});
