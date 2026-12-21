import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, fillIn, render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import CommentSource from '@fleetbase/ember-ui/utils/comment-source';

const SUBJECT = { uuid: '0b8f7c1e-5a7d-4f0e-9b43-1f2a3c4d5e6f' };

module('Integration | Component | comments/thread', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(async function () {
        this.saved = [];
        this.refuses = false;
        const mine = {
            id: 'c1',
            uuid: 'c1',
            content: 'Bay is on the left.',
            editable: true,
            created_at: new Date().toISOString(),
            author: { name: 'Ron' },
            replies: [],
            save: async () => this.saved.push(['save', mine.content]),
            destroyRecord: async () => {
                this.saved.push(['delete', mine.id]);
                this.records = [];
            },
        };
        this.records = [mine];
        this.source = new CommentSource(
            {
                query: async () => this.records,
                createRecord: (type, fields) => ({
                    id: 'new',
                    save: async () => {
                        if (this.refuses) {
                            throw new Error('no');
                        }
                        this.saved.push(['post', fields.content, fields.parent_comment_uuid ?? null]);
                    },
                }),
            },
            SUBJECT,
            'fleet-ops:order'
        );
        await this.source.load();
        await render(hbs`<Comments::Thread @source={{this.source}} @isTeamOnly={{true}} />`);
    });

    test('it posts, replies, edits and deletes', async function (assert) {
        await click('.fb-comments-foot [data-test-comment-line]');
        await fillIn('.fb-comments-foot [data-test-comment-input]', 'Use the side gate');
        await click('.fb-comments-foot [data-test-comment-submit]');
        assert.dom('.fb-comments-foot [data-test-comment-line]').containsText('Write a comment', 'the field closes');

        await click('[data-test-comment-reply]');
        await fillIn('.fb-comment-replies [data-test-comment-input]', 'Thanks');
        await click('.fb-comment-replies [data-test-comment-submit]');

        await click('[data-test-comment-edit]');
        await fillIn('.fb-comment [data-test-comment-input]', 'Bay is on the right.');
        await click('.fb-comment [data-test-comment-submit]');

        await click('[data-test-comment-delete]');
        assert.dom('[data-test-comment-ask]').containsText('Delete this comment?', 'it asks first');
        assert.strictEqual(this.saved.length, 3);
        await click('[data-test-comment-confirm]');

        assert.deepEqual(this.saved, [
            ['post', 'Use the side gate', null],
            ['post', 'Thanks', 'c1'],
            ['save', 'Bay is on the right.'],
            ['delete', 'c1'],
        ]);
        assert.dom('.fb-comments-empty').exists();
    });

    test('what cannot be sent keeps its text', async function (assert) {
        this.refuses = true;
        await click('.fb-comments-foot [data-test-comment-line]');
        await fillIn('.fb-comments-foot [data-test-comment-input]', 'Use the side gate');
        await click('.fb-comments-foot [data-test-comment-submit]');

        assert.dom('.fb-comments-foot [role="alert"]').containsText('Not saved');
        assert.dom('.fb-comments-foot [data-test-comment-input]').hasValue('Use the side gate');
    });
});
