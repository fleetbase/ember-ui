import { module, test } from 'qunit';
import { commentAuthor, commentDay, commentTime, countComments, isEdited, latestComments, repliesOf, threadDays } from '@fleetbase/ember-ui/utils/comment-list';

const now = new Date(2026, 11, 21, 10, 19);
const at = (day, hour, minute) => new Date(2026, 11, day, hour, minute).toISOString();
const comment = (id, created_at, replies = [], name = id) => ({ id, created_at, updated_at: created_at, author: { name }, replies });

const comments = [
    comment('late', at(21, 10, 12), [comment('answer', at(21, 10, 14), [comment('deeper', at(21, 10, 16))])]),
    comment('early', at(20, 16, 40), [comment('second', at(20, 16, 55)), comment('first', at(20, 16, 52))]),
];

module('Unit | Utility | comment-list', function () {
    test('a time is how long ago within the hour, then the time, then the day', function (assert) {
        assert.deepEqual(
            [at(21, 10, 19), at(21, 10, 14), at(21, 8, 44), at(20, 16, 40), null].map((value) => commentTime(value, now)),
            ['just now', '5 min ago', '08:44', '20 Dec, 16:40', '']
        );
    });

    test('a time or day further back names the date, and the year once it is another', function (assert) {
        assert.strictEqual(commentTime(new Date(2025, 5, 3, 7, 5).toISOString(), now), '3 Jun 2025, 07:05');
        assert.strictEqual(commentDay(at(17, 9, 0), now), 'Thursday 17 December');
        assert.strictEqual(commentDay(new Date(2025, 5, 3, 7, 5).toISOString(), now), '3 June 2025');
        assert.strictEqual(commentDay(new Date().toISOString()), 'Today', 'today is the default');
    });

    test('a comment without its author was written by someone', function (assert) {
        assert.strictEqual(commentAuthor({ author: null }), 'Someone');
        assert.strictEqual(commentAuthor({ author: { name: 'Ana' } }), 'Ana');
    });

    test('replies sit on one level, oldest first', function (assert) {
        assert.deepEqual(
            comments.map((entry) => repliesOf(entry).map(({ id }) => id)),
            [
                ['answer', 'deeper'],
                ['first', 'second'],
            ]
        );
    });

    test('replies may still be a promise around their records', function (assert) {
        assert.deepEqual(
            repliesOf({ replies: { content: [comment('a', at(21, 9, 0))], then() {} } }).map(({ id }) => id),
            ['a']
        );
        assert.deepEqual(repliesOf({ replies: { content: null, then() {} } }), []);
    });

    test('a thread goes by day, oldest first', function (assert) {
        assert.deepEqual(
            threadDays(comments, now).map(({ label, threads }) => [label, threads.map((thread) => thread.comment.id)]),
            [
                ['Yesterday', ['early']],
                ['Today', ['late']],
            ]
        );
        assert.deepEqual(threadDays([], now), []);
        assert.deepEqual(
            threadDays([comment('morning', at(21, 8, 0)), comment('noon', at(21, 12, 0))], now).map(({ label, threads }) => [label, threads.length]),
            [['Today', 2]],
            'threads begun the same day share it'
        );
    });

    test('the latest count replies, and say what they answer', function (assert) {
        assert.strictEqual(countComments(comments), 6);
        assert.deepEqual(
            latestComments(comments).map((row) => [row.comment.id, row.inReplyTo]),
            [
                ['answer', 'late'],
                ['deeper', 'late'],
            ]
        );
    });

    test('saved a moment after it was made is not edited', function (assert) {
        assert.false(isEdited({ created_at: at(21, 9, 0), updated_at: at(21, 9, 0) }));
        assert.true(isEdited({ created_at: at(21, 9, 0), updated_at: at(21, 9, 5) }));
    });
});
