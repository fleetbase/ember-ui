import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

// Three minutes before each comment is made, not before the module loaded: a long run would age it.
const threeMinutesAgo = () => new Date(Date.now() - 3 * 60000).toISOString();
const comment = (id, fields = {}) => {
    const created = threeMinutesAgo();
    return { id, uuid: id, content: `Text of ${id}`, created_at: created, updated_at: created, author: { name: 'Ana Lim' }, replies: [], ...fields };
};

module('Integration | Component | comments/item', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.errors = [];
        this.owner.lookup('service:notifications').serverError = (error) => this.errors.push(error.message);
    });

    test('someone else’s comment can be answered, not changed', async function (assert) {
        this.comment = comment('c1', { updated_at: new Date().toISOString() });
        this.source = { newestId: 'c1' };
        this.reply = (value) => assert.step(`reply ${value.id}`);
        await render(hbs`<Comments::Item @comment={{this.comment}} @source={{this.source}} @onReply={{this.reply}} />`);

        assert.dom('[data-test-comment-author]').hasText('Ana Lim');
        assert.dom('.fb-comment-avatar').hasText('AL');
        assert.dom('time').hasText('3 min ago · edited');
        assert.dom('.fb-comment').hasClass('is-new', 'it is the one just posted');
        assert.dom('[data-test-comment-edit]').doesNotExist();

        await click('[data-test-comment-reply]');
        assert.verifySteps(['reply c1']);
    });

    test('its author is told what goes with it before it is deleted', async function (assert) {
        this.comment = comment('c1', { editable: true, author: null, replies: [comment('r1')] });
        await render(hbs`<Comments::Item @comment={{this.comment}} @isShort={{true}} @inReplyTo="Kim" />`);

        assert.dom('[data-test-comment-author]').hasText('You');
        assert.dom('.fb-comment-avatar').hasText('S', 'no author is someone');
        assert.dom('.fb-comment').hasClass('is-short').doesNotHaveClass('is-new');
        assert.dom('.fb-comment-under').hasText('In reply to Kim');

        await click('[data-test-comment-delete]');
        assert.dom('[data-test-comment-ask]').containsText('Delete this comment and its reply?');
        assert.dom('[data-test-comment-confirm]').isFocused();
        await click('[data-test-comment-ask] .fb-comments-button:not(.is-danger)');
        assert.dom('[data-test-comment-ask]').doesNotExist('kept');

        this.set('comment', comment('c2', { editable: true, replies: [comment('r1'), comment('r2', { replies: [comment('r3')] })] }));
        await click('[data-test-comment-delete]');
        assert.dom('[data-test-comment-ask]').containsText('Delete this comment and its 3 replies?').containsText('They are gone for everyone.');

        await click('[data-test-comment-edit]');
        assert.dom('[data-test-comment-ask]').doesNotExist('editing puts the question away');
        assert.dom('[data-test-comment-input]').hasValue('Text of c2');
        await click('[data-test-comment] .fb-comments-button:not(.is-primary)');
        assert.dom('[data-test-comment-text]').hasText('Text of c2');
    });

    test('a refused delete is reported and the comment stays', async function (assert) {
        this.comment = comment('c1', { editable: true });
        this.source = {
            remove: async () => {
                throw new Error('Not allowed');
            },
        };
        await render(hbs`<Comments::Item @comment={{this.comment}} @source={{this.source}} />`);

        await click('[data-test-comment-delete]');
        await click('[data-test-comment-confirm]');

        assert.deepEqual(this.errors, ['Not allowed']);
        assert.dom('[data-test-comment-text]').hasText('Text of c1');
    });
});
