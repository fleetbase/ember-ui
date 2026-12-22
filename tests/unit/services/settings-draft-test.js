import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';

module('Unit | Service | settings-draft', function (hooks) {
    setupTest(hooks);

    test('it keeps changed fields per route, each once', function (assert) {
        const draft = this.owner.lookup('service:settings-draft');
        const routing = 'console.fleet-ops.settings.routing';

        assert.false(draft.has(routing));
        assert.deepEqual(draft.fields(routing), []);

        assert.true(draft.mark(routing, 'Routing Service'));
        assert.false(draft.mark(routing, 'Routing Service'), 'a field counts once');
        assert.true(draft.mark(routing, 'Avoid tolls'));
        assert.true(draft.mark('console.fleet-ops.settings.map', 'Style'));
        assert.false(draft.mark(routing, null), 'no field');
        assert.false(draft.mark(null, 'x'), 'no route');

        assert.strictEqual(draft.count(routing), 2);
        assert.deepEqual(draft.fields(routing), ['Routing Service', 'Avoid tolls']);

        const before = draft.changes;
        draft.clear(routing);
        assert.notStrictEqual(draft.changes, before, 'replaced, so readers update');
        assert.false(draft.has(routing));
        assert.true(draft.has('console.fleet-ops.settings.map'), 'other pages keep theirs');

        const after = draft.changes;
        draft.clear(routing);
        assert.strictEqual(draft.changes, after, 'clearing a route without changes changes nothing');
    });
});
