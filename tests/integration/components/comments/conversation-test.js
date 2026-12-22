import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | comments/conversation', function (hooks) {
    setupRenderingTest(hooks);

    test('a reply that is not wanted after all is put away', async function (assert) {
        this.comment = { id: 'c1', uuid: 'c1', content: 'Bay is on the left.', created_at: new Date().toISOString(), author: { name: 'Ana' }, replies: [] };
        this.source = { post: async () => assert.step('post') };
        await render(hbs`<Comments::Conversation @comment={{this.comment}} @source={{this.source}} @isTeamOnly={{true}} />`);
        assert.dom('.fb-comment-replies').doesNotExist('no replies, no room for them');

        await click('[data-test-comment-reply]');
        assert.dom('.fb-comment-replies [data-test-comment-input]').exists().hasAttribute('placeholder', 'Write a reply');
        assert.dom('.fb-comment-replies .fb-comments-team').exists();

        await click('.fb-comment-replies .fb-comments-button:not(.is-primary)');
        assert.dom('.fb-comment-replies').doesNotExist();
        assert.verifySteps([]);
    });
});
