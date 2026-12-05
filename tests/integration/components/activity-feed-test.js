import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';

function comment(attrs = {}) {
    return {
        uuid: attrs.uuid ?? 'c1',
        content: 'The receiver asked for the loading bay.',
        created_at: new Date(2026, 11, 2, 17, 40),
        author: { name: 'Shiv Thakker' },
        replies: [],
        editable: false,
        destroyRecord: async () => {},
        ...attrs,
    };
}

module('Integration | Component | activity-feed (K1)', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.queries = [];
        this.created = [];
        this.comments = [comment()];
        this.queryFails = false;
        this.saveFails = false;
        this.errors = [];

        this.owner.register(
            'service:store',
            class extends Service {
                async query(type, query) {
                    context.queries.push({ type, query });
                    if (context.queryFails) {
                        throw new Error('down');
                    }
                    return context.comments;
                }
                createRecord(type, attrs) {
                    const record = {
                        type,
                        attrs,
                        save: async () => {
                            if (context.saveFails) {
                                throw new Error('rejected');
                            }
                            context.created.push(attrs);
                        },
                    };
                    return record;
                }
            }
        );
        this.owner.register(
            'service:notifications',
            class extends Service {
                serverError(error) {
                    context.errors.push(error.message);
                }
            }
        );

        this.order = { uuid: 'order-uuid' };
        this.changes = [
            { title: 'Created', detail: 'by Storefront', at: new Date(2026, 11, 2, 16, 12) },
            { title: 'Dispatched', at: new Date(2026, 11, 2, 17, 2) },
        ];
    });

    test('it loads the comments and shows them among the changes, oldest first', async function (assert) {
        await render(hbs`<ActivityFeed @subject={{this.order}} @subjectType="fleet-ops:order" @changes={{this.changes}} />`);

        assert.deepEqual(this.queries, [{ type: 'comment', query: { subject_uuid: 'order-uuid', subject_type: 'fleet-ops:order', withoutParent: 1, sort: '-created_at' } }]);
        assert.dom('[data-test-activity-feed]').hasAttribute('aria-label', 'Activity');
        assert.dom('[data-test-activity-change]').exists({ count: 2 });
        assert.dom('[data-test-activity-change]').includesText('Created · by Storefront');
        assert.dom('[data-test-activity-change]').includesText('2 Dec, 16:12');
        assert.dom('[data-test-activity-list] > :last-child').hasAttribute('data-test-activity-comment');
        assert.dom('[data-test-activity-author]').hasText('Shiv Thakker');
        assert.dom('[data-test-activity-comment] .fb-activity-avatar').hasText('ST');
        assert.dom('[data-test-activity-content]').hasText('The receiver asked for the loading bay.');
        assert.dom('[data-test-activity-delete]').doesNotExist('not editable');
        assert.dom('[data-test-activity-filter="all"]').hasAria('checked', 'true');
    });

    test('the filter shows comments or changes, and says when there are none', async function (assert) {
        this.comments = [];
        await render(hbs`<ActivityFeed @subject={{this.order}} @changes={{this.changes}} @label="Order activity" />`);
        assert.dom('[data-test-activity-feed]').hasAttribute('aria-label', 'Order activity');

        await click('[data-test-activity-filter="comments"]');
        assert.dom('[data-test-activity-filter="comments"]').hasAria('checked', 'true');
        assert.dom('[data-test-activity-change]').doesNotExist();
        assert.dom('[data-test-activity-empty]').hasText('No comments yet');

        await click('[data-test-activity-filter="changes"]');
        assert.dom('[data-test-activity-change]').exists({ count: 2 });

        await click('[data-test-activity-filter="all"]');
        assert.dom('[data-test-activity-change]').exists({ count: 2 });
    });

    test('with nothing at all it says so; without a subject it still asks', async function (assert) {
        this.comments = [];
        await render(hbs`<ActivityFeed />`);
        assert.dom('[data-test-activity-empty]').hasText('No activity yet');
        assert.strictEqual(this.queries[0].query.subject_uuid, undefined);

        await click('[data-test-activity-filter="changes"]');
        assert.dom('[data-test-activity-empty]').hasText('No changes yet');
    });

    test('comments that fail to load say so, and try again', async function (assert) {
        this.queryFails = true;
        await render(hbs`<ActivityFeed @subject={{this.order}} />`);
        assert.dom('[data-test-activity-error]').includesText('Comments couldn’t load.');

        this.queryFails = false;
        await click('[data-test-activity-retry]');
        assert.dom('[data-test-activity-error]').doesNotExist();
        assert.dom('[data-test-activity-comment]').exists({ count: 1 });
    });

    test('the composer sends a comment on the button and on ⌘⏎', async function (assert) {
        await render(hbs`<ActivityFeed @subject={{this.order}} @subjectType="fleet-ops:order" />`);

        assert.dom('[data-test-activity-send]').isDisabled('nothing to send');
        assert.dom('[data-test-activity-composer]').includesText('⏎ to send');
        await fillIn('[data-test-activity-input]', 'a');
        assert.dom('[data-test-activity-send]').isDisabled('one character is not a comment');

        await fillIn('[data-test-activity-input]', '  Leave it with security.  ');
        await click('[data-test-activity-send]');
        assert.deepEqual(this.created, [{ content: 'Leave it with security.', subject_uuid: 'order-uuid', subject_type: 'fleet-ops:order' }]);
        assert.dom('[data-test-activity-input]').hasValue('');
        assert.strictEqual(this.queries.length, 2, 'the comments reload');

        await fillIn('[data-test-activity-input]', 'Calling ahead');
        await triggerKeyEvent('[data-test-activity-input]', 'keydown', 'Enter');
        assert.strictEqual(this.created.length, 1, 'Enter alone is a new line');
        await triggerKeyEvent('[data-test-activity-input]', 'keydown', 'A', { metaKey: true });
        assert.strictEqual(this.created.length, 1, '⌘A is not send');
        await triggerKeyEvent('[data-test-activity-input]', 'keydown', 'Enter', { ctrlKey: true });

        assert.strictEqual(this.created.length, 2);
        assert.strictEqual(this.created[1].content, 'Calling ahead');

        await triggerKeyEvent('[data-test-activity-input]', 'keydown', 'Enter', { metaKey: true });
        assert.strictEqual(this.created.length, 2, '⌘⏎ with nothing to send does nothing');
    });

    test('a comment without a subject is sent without one', async function (assert) {
        await render(hbs`<ActivityFeed />`);
        await fillIn('[data-test-activity-input]', 'Hello there');
        await click('[data-test-activity-send]');
        assert.deepEqual(this.created, [{ content: 'Hello there', subject_uuid: undefined, subject_type: undefined }]);
    });

    test('a send that fails keeps the text and reports the error', async function (assert) {
        this.saveFails = true;
        await render(hbs`<ActivityFeed @subject={{this.order}} />`);
        await fillIn('[data-test-activity-input]', 'Will not save');
        await click('[data-test-activity-send]');

        assert.deepEqual(this.errors, ['rejected']);
        assert.dom('[data-test-activity-input]').hasValue('Will not save');
    });

    test('Reply sends a reply to that comment; it can be cancelled', async function (assert) {
        this.comments = [comment({ uuid: 'parent-uuid' }), comment({ uuid: 'c2', author: null, created_at: new Date(2026, 11, 2, 18, 0) })];
        await render(hbs`<ActivityFeed @subject={{this.order}} />`);

        assert.dom('[data-test-activity-comment]:last-child [data-test-activity-author]').hasText('Someone', 'a comment without an author');

        await click('[data-test-activity-comment]:last-child [data-test-activity-reply]');
        assert.dom('[data-test-activity-replying]').includesText('Replying to comment');
        await click('[data-test-activity-cancel-reply]');
        assert.dom('[data-test-activity-replying]').doesNotExist();

        await click('[data-test-activity-reply]');
        assert.dom('[data-test-activity-replying]').includesText('Replying to Shiv Thakker');
        assert.dom('[data-test-activity-input]').isFocused();
        assert.dom('[data-test-activity-input]').hasAttribute('placeholder', 'Write a reply…');

        await fillIn('[data-test-activity-input]', 'Got it');
        await click('[data-test-activity-send]');
        assert.deepEqual(this.created, [{ content: 'Got it', subject_uuid: 'order-uuid', subject_type: undefined, parent_comment_uuid: 'parent-uuid' }]);
        assert.dom('[data-test-activity-replying]').doesNotExist();
    });

    test('replies show under their comment; editable ones can be deleted', async function (assert) {
        let destroyed = 0;
        const reply = comment({ uuid: 'r1', content: 'Will call when 5 min out.', author: { name: 'Amara Chen' }, editable: true, destroyRecord: async () => destroyed++ });
        this.comments = [comment({ replies: [reply] })];
        await render(hbs`<ActivityFeed @subject={{this.order}} />`);

        assert.dom('.fb-activity-comment.is-reply').exists({ count: 1 });
        assert.dom('.fb-activity-comment.is-reply .fb-activity-avatar').hasText('AC');
        assert.dom('.fb-activity-comment.is-reply [data-test-activity-reply]').doesNotExist('replies are not replied to');

        await click('.fb-activity-comment.is-reply [data-test-activity-delete]');
        assert.strictEqual(destroyed, 1);
        assert.strictEqual(this.queries.length, 2, 'the comments reload');
    });

    test('a delete that fails reports the error', async function (assert) {
        this.comments = [
            comment({
                editable: true,
                destroyRecord: async () => {
                    throw new Error('forbidden');
                },
            }),
        ];
        await render(hbs`<ActivityFeed @subject={{this.order}} />`);
        await click('[data-test-activity-delete]');

        assert.deepEqual(this.errors, ['forbidden']);
        assert.strictEqual(this.queries.length, 1, 'nothing reloads');
    });

    test('@canComment={{false}} hides the composer and Reply', async function (assert) {
        await render(hbs`<ActivityFeed @subject={{this.order}} @canComment={{false}} />`);
        assert.dom('[data-test-activity-composer]').doesNotExist();
        assert.dom('[data-test-activity-reply]').doesNotExist();
    });

    test('a comment on its own renders without handlers', async function (assert) {
        this.comment = comment({ editable: true });
        await render(hbs`<ActivityFeed::Comment @comment={{this.comment}} />`);
        assert.dom('[data-test-activity-reply]').doesNotExist();
        await click('[data-test-activity-delete]');
        assert.dom('[data-test-activity-comment]').exists('Delete without a handler does nothing');
    });
});
