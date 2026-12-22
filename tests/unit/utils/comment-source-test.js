import { module, test } from 'qunit';
import CommentSource from '@fleetbase/ember-ui/utils/comment-source';

const SUBJECT = { uuid: 'order-1' };

/** A store whose queries the test answers, one by one. */
function store() {
    const asked = [];
    const created = [];
    return {
        asked,
        created,
        query: (type, query) => new Promise((resolve, reject) => asked.push({ type, query, resolve, reject })),
        createRecord: (type, fields) => {
            const record = { id: `new-${created.length + 1}`, fields, unloaded: false, refuse: null };
            record.save = async () => {
                if (record.refuse) {
                    throw record.refuse;
                }
            };
            record.unloadRecord = () => (record.unloaded = true);
            created.push(record);
            return record;
        },
    };
}

module('Unit | Utility | comment-source', function () {
    test('before it loads it has nothing, and has not failed', function (assert) {
        const source = new CommentSource(store(), SUBJECT, 'fleet-ops:order');
        assert.deepEqual(source.comments, []);
        assert.false(source.hasFailed);
        assert.false(source.isLoaded);
    });

    test('it asks for the subject’s top comments, and only the last answer counts', async function (assert) {
        const records = store();
        const source = new CommentSource(records, SUBJECT, 'fleet-ops:order');

        const first = source.load();
        const second = source.load();
        assert.deepEqual(records.asked[0].query, { subject_uuid: 'order-1', subject_type: 'fleet-ops:order', withoutParent: 1, sort: '-created_at', limit: -1 });

        records.asked[1].resolve([{ id: 'b' }]);
        await second;
        records.asked[0].resolve([{ id: 'a' }]);
        await first;
        assert.deepEqual(source.comments, [{ id: 'b' }], 'an older answer arriving late is ignored');
        assert.true(source.isLoaded);

        const third = source.load();
        const fourth = source.load();
        records.asked[2].reject(new Error('late failure'));
        await third;
        records.asked[3].reject(new Error('offline'));
        await fourth;
        assert.false(source.hasFailed, 'those already shown stay');
        assert.deepEqual(source.comments, [{ id: 'b' }]);
    });

    test('it has failed when there was never anything to show', async function (assert) {
        const records = store();
        const source = new CommentSource(records, SUBJECT, 'fleet-ops:order');
        const loading = source.load();
        records.asked[0].reject(new Error('offline'));
        await loading;
        assert.true(source.hasFailed);
        assert.false(source.isLoaded);
    });

    test('a reply names its parent and the subject; a refused one is let go', async function (assert) {
        const records = store();
        records.query = async () => {
            assert.step('reload');
            return [];
        };
        const source = new CommentSource(records, SUBJECT, 'fleet-ops:order');

        await source.post('By uuid', { uuid: 'p-uuid', id: 'p-id' });
        assert.verifySteps(['reload'], 'what was posted is shown');
        assert.deepEqual(records.created[0].fields, { content: 'By uuid', subject_uuid: 'order-1', subject_type: 'fleet-ops:order', parent_comment_uuid: 'p-uuid' });
        assert.strictEqual(source.newestId, 'new-1');

        await source.post('By id', { id: 'p-id' });
        assert.strictEqual(records.created[1].fields.parent_comment_uuid, 'p-id');

        const refused = new Error('refused');
        const createRecord = records.createRecord;
        records.createRecord = (...args) => Object.assign(createRecord(...args), { refuse: refused });
        await assert.rejects(source.post('No'), /refused/);
        assert.true(records.created[2].unloaded);
        assert.strictEqual(source.newestId, 'new-2', 'still the last one that was saved');

        records.createRecord = (...args) => Object.assign(createRecord(...args), { refuse: refused, unloadRecord: undefined });
        await assert.rejects(source.post('No again'), /refused/, 'a record that cannot be unloaded is left as it is');
        assert.verifySteps(['reload'], 'the second reloaded, the refused ones did not');
    });

    test('a refused edit puts the text back, a refused delete rolls back', async function (assert) {
        const records = store();
        const source = new CommentSource(records, SUBJECT, 'fleet-ops:order');
        const refused = new Error('refused');
        const comment = {
            content: 'Before',
            save: async () => {
                throw refused;
            },
            destroyRecord: async () => {
                throw refused;
            },
            rollbackAttributes: () => assert.step('rollback'),
        };

        await assert.rejects(source.update(comment, 'After'), /refused/);
        assert.strictEqual(comment.content, 'Before');

        await assert.rejects(source.remove(comment), /refused/);
        assert.verifySteps(['rollback']);

        delete comment.rollbackAttributes;
        await assert.rejects(source.remove(comment), /refused/, 'nothing to roll back on a plain object');
        assert.strictEqual(records.asked.length, 0, 'nothing is reloaded after a refusal');
    });
});
