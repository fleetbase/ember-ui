import { module, test } from 'qunit';
import { feedItems, feedTime, FEED_FILTERS, subjectUuid } from '@fleetbase/ember-ui/components/activity-feed';

const now = new Date(2026, 11, 5, 21, 0);

module('Unit | Component | activity-feed (K1)', function () {
    test('feed times: the time today, the date before, nothing without one', function (assert) {
        assert.strictEqual(feedTime(new Date(2026, 11, 5, 18, 3), now), '18:03');
        assert.strictEqual(feedTime(new Date(2026, 11, 2, 15, 42), now), '2 Dec, 15:42');
        assert.strictEqual(feedTime(null, now), '');
        assert.strictEqual(feedTime('not a date', now), '');
        assert.strictEqual(typeof feedTime(new Date()), 'string', 'now defaults to the present');
    });

    test('items: changes and comments, oldest first, as the filter lets through', function (assert) {
        const changes = [
            { title: 'Dispatched', at: new Date(2026, 11, 5, 17, 2) },
            { title: 'Created', at: new Date(2026, 11, 5, 16, 12) },
        ];
        const comments = [{ content: 'Loading bay', created_at: new Date(2026, 11, 5, 17, 40) }];

        const all = feedItems({ changes, comments, now });
        assert.deepEqual(
            all.map((item) => item.change?.title ?? item.comment.content),
            ['Created', 'Dispatched', 'Loading bay']
        );
        assert.strictEqual(all[0].time, '16:12');

        assert.deepEqual(
            feedItems({ changes, comments, filter: 'comments', now }).map((item) => item.kind),
            ['comment']
        );
        assert.deepEqual(
            feedItems({ changes, comments, filter: 'changes', now }).map((item) => item.kind),
            ['change', 'change']
        );
    });

    test('items without a time sort first; no arguments is an empty feed', function (assert) {
        const items = feedItems({ changes: [{ title: 'Later', at: new Date(2026, 0, 1) }, { title: 'Undated' }, { title: 'Bad', at: 'nope' }] });
        assert.deepEqual(
            items.map((item) => item.change.title),
            ['Undated', 'Bad', 'Later']
        );
        assert.deepEqual(feedItems(), []);
        assert.deepEqual(
            FEED_FILTERS.map((filter) => filter.id),
            ['all', 'comments', 'changes']
        );
    });

    test('the subject uuid: its uuid, else a uuid-shaped id', function (assert) {
        const id = '0dd59600-6820-4d44-8ae6-8b077943a849';
        assert.strictEqual(subjectUuid({ uuid: 'u1', id }), 'u1');
        assert.strictEqual(subjectUuid({ id }), id);
        assert.strictEqual(subjectUuid({ id: 'order_tsi4gcr5cl' }), undefined);
        assert.strictEqual(subjectUuid(null), undefined);
    });
});
