import { module, test } from 'qunit';
import TableFilters, { declaredQueryParams } from '@fleetbase/ember-ui/utils/table-filters';

const STATUS = { label: 'Status', valuePath: 'status', filterable: true, filterComponent: 'filter/multi-option', filterOperators: ['not', 'is-empty'] };
const DRIVER = { label: 'Driver', valuePath: 'driver_uuid', filterParam: 'driver', filterable: true };
const COLUMNS = [STATUS, DRIVER, { label: 'Total', valuePath: 'total' }];

function setup({ params = {}, canWrite, treeParam } = {}) {
    const state = { params: { ...params }, writes: [] };
    const filters = new TableFilters({
        columns: () => COLUMNS,
        read: (key) => state.params[key],
        write: (changes) => {
            state.writes.push(changes);
            for (const [key, value] of Object.entries(changes)) {
                state.params[key] = value;
            }
        },
        canWrite,
        treeParam,
    });
    return { filters, state };
}

module('Unit | Utility | table-filters', function () {
    test('declaredQueryParams reads both forms of a controller declaration', function (assert) {
        assert.deepEqual([...declaredQueryParams({ queryParams: ['page', { category: 'cat' }, null] })], ['page', 'category']);
        assert.deepEqual([...declaredQueryParams({})], []);
        assert.deepEqual([...declaredQueryParams(undefined)], []);
    });

    test('it reads conditions, chips and a count from the params', function (assert) {
        const { filters } = setup({ params: { status: 'a,b,c', status_not: 'x', driver: 'drv_1' } });

        assert.deepEqual(
            filters.columns.map((column) => column.label),
            ['Status', 'Driver']
        );
        assert.true(filters.isActive);
        assert.strictEqual(filters.count, 3);
        assert.deepEqual(
            filters.chips.map(({ id, label, operatorLabel, summary }) => ({ id, label, operatorLabel, summary })),
            [
                { id: 'status', label: 'Status', operatorLabel: 'is any of', summary: 'a, b +1' },
                { id: 'status_not', label: 'Status', operatorLabel: 'is not', summary: 'x' },
                { id: 'driver', label: 'Driver', operatorLabel: 'is', summary: 'drv_1' },
            ]
        );
        assert.deepEqual(filters.queryParams, { status: 'a,b,c', status_not: 'x', driver: 'drv_1' });
        assert.false(filters.supportsGroups);
        assert.deepEqual(filters.groups, []);
    });

    test('a valueless operator has no value to show', function (assert) {
        const { filters } = setup({ params: { status_isNull: '1' } });
        assert.strictEqual(filters.chips[0].summary, '');
        assert.strictEqual(filters.chips[0].operatorLabel, 'is empty');
    });

    test('operators whose param cannot be written are not offered', function (assert) {
        const { filters } = setup({ params: { status_not: 'x' }, canWrite: (key) => key !== 'status_not' });

        assert.deepEqual(
            filters.operatorsFor(STATUS).map((operator) => operator.id),
            ['any-of', 'is-empty']
        );
        assert.false(filters.isActive, 'and their params are not read');
    });

    test('add appends a filter, replaces one on the same key, or one being edited in place', function (assert) {
        const { filters, state } = setup({ params: { status: 'a', driver: 'd' } });

        filters.add(filters.makeCondition(STATUS, 'not', 'x'));
        assert.deepEqual(state.writes.at(-1), { status: 'a', status_not: 'x', status_isNull: null, driver: 'd' });

        filters.add(filters.makeCondition(STATUS, 'any-of', 'b'));
        assert.deepEqual(
            filters.chips.map((chip) => [chip.id, chip.condition.value]),
            [
                ['status', 'b'],
                ['status_not', 'x'],
                ['driver', 'd'],
            ],
            'the same key is replaced, not added; chips follow the column order'
        );

        filters.add(filters.makeCondition(STATUS, 'is-empty'), 'status_not');
        assert.deepEqual(
            filters.chips.map((chip) => chip.id),
            ['status', 'status_isNull', 'driver'],
            'an edit that changes the operator replaces the edited filter'
        );
        assert.strictEqual(state.params.status_not, null);
    });

    test('remove and clear write cleared params', function (assert) {
        const { filters, state } = setup({ params: { status: 'a', driver: 'd' } });

        filters.remove('status');
        assert.deepEqual(state.writes.at(-1), { status: null, status_not: null, status_isNull: null, driver: 'd' });

        filters.clear();
        assert.deepEqual(state.writes.at(-1), { status: null, status_not: null, status_isNull: null, driver: null });
        assert.false(filters.isActive);
    });

    test('without a tree param, a tree is reduced to its plain conditions', function (assert) {
        const { filters, state } = setup({ treeParam: 'filters', canWrite: (key) => key !== 'filters' });
        assert.false(filters.supportsGroups, 'a tree param the controller does not declare is not used');

        const status = filters.makeCondition(STATUS, 'any-of', 'a');
        const driver = filters.makeCondition(DRIVER, 'is', 'd');
        filters.applyTree({ match: 'any', items: [status, { match: 'all', items: [driver] }] });
        assert.deepEqual(state.writes.at(-1), { status: 'a', status_not: null, status_isNull: null, driver: null });
    });

    test('with a tree param, groups and "match any" are written to it', function (assert) {
        const { filters, state } = setup({ treeParam: 'filters' });
        assert.true(filters.supportsGroups);

        const status = filters.makeCondition(STATUS, 'any-of', 'a');
        const driver = filters.makeCondition(DRIVER, 'is', 'd');

        filters.applyTree({ match: 'all', items: [status, { match: 'any', items: [driver, filters.makeCondition(STATUS, 'not', 'z')] }] });
        let written = state.writes.at(-1);
        assert.strictEqual(written.status, 'a', '"match all" still writes its plain conditions');
        assert.strictEqual(written.driver, null, 'conditions inside a group are only in the tree');
        assert.strictEqual(written.filters, '{"m":"all","c":[["status","any-of","a"],{"m":"any","c":[["driver","is","d"],["status","not","z"]]}]}');

        assert.strictEqual(filters.count, 3, 'the tree param is read back');
        assert.deepEqual(filters.groups, [{ id: 'group:1', count: 2, match: 'any' }]);
        assert.deepEqual(
            filters.chips.map((chip) => chip.id),
            ['status']
        );

        filters.remove('group:1');
        written = state.writes.at(-1);
        assert.strictEqual(written.filters, null, 'with the group gone, the plain params say it all');
        assert.strictEqual(written.status, 'a');

        filters.applyTree({ match: 'any', items: [status, driver] });
        written = state.writes.at(-1);
        assert.strictEqual(written.status, null, '"match any" writes no plain conditions, which would all apply');
        assert.strictEqual(written.filters, '{"m":"any","c":[["status","any-of","a"],["driver","is","d"]]}');
    });

    test('applyQueryParams applies a saved view, clearing the rest', function (assert) {
        const { filters, state } = setup({ params: { status: 'a', driver: 'd' }, treeParam: 'filters' });

        filters.applyQueryParams({ driver: 'e', unrelated: 'x' });
        assert.deepEqual(state.writes.at(-1), { status: null, status_not: null, status_isNull: null, driver: 'e', filters: null });

        filters.applyQueryParams();
        assert.strictEqual(state.writes.at(-1).driver, null);

        const withoutTree = setup({ params: { status: 'a' } });
        withoutTree.filters.applyQueryParams({ status: 'b' });
        assert.false('filters' in withoutTree.state.writes.at(-1));
    });
});
