import { module, test } from 'qunit';
import { get } from '@ember/object';
import { createCache, getValue } from '@glimmer/tracking/primitives/cache';
import {
    DEFAULT_DENSITY,
    applyTableState,
    columnKey,
    emptyTableState,
    moveColumnState,
    normalizeTableState,
    orderColumns,
    pinOf,
    sameTableState,
    updateColumnState,
} from '@fleetbase/ember-ui/utils/table-state';

function columns() {
    return [
        { id: 'id', label: 'ID', valuePath: 'public_id' },
        { label: 'Status', valuePath: 'status', sticky: true },
        { label: 'Driver', valuePath: 'driver', hidden: true, width: 120 },
        { label: 'Actions' },
    ];
}

const keys = (list) => list.map(columnKey);

module('Unit | Utility | table-state', function () {
    test('columnKey prefers id, then valuePath, then label', function (assert) {
        assert.deepEqual(keys(columns()), ['id', 'status', 'driver', 'Actions']);
        assert.strictEqual(columnKey(undefined), undefined);
    });

    test('pinOf reads every way a column can be pinned', function (assert) {
        assert.strictEqual(pinOf({ sticky: true }), 'left');
        assert.strictEqual(pinOf({ sticky: 'left' }), 'left');
        assert.strictEqual(pinOf({ sticky: 'right' }), 'right');
        assert.strictEqual(pinOf({ sticky: false }), null);
        assert.strictEqual(pinOf(undefined), null);
    });

    test('normalizeTableState drops anything malformed', function (assert) {
        assert.deepEqual(normalizeTableState(null), emptyTableState());
        assert.deepEqual(normalizeTableState('x'), { columns: {}, order: [], density: DEFAULT_DENSITY });
        assert.deepEqual(
            normalizeTableState({
                columns: { a: { hidden: true, sticky: 'right', width: 90, junk: 1 }, b: { hidden: 'yes', sticky: 'middle', width: -3 }, c: null, d: { sticky: false, width: 'auto' } },
                order: ['a', 3, 'b'],
                density: 'compact',
            }),
            { columns: { a: { hidden: true, sticky: 'right', width: 90 }, b: {}, d: { sticky: false, width: 'auto' } }, order: ['a', 'b'], density: 'compact' }
        );
        assert.deepEqual(normalizeTableState({ columns: 'no', order: 'no', density: 'huge' }), emptyTableState());
    });

    test('orderColumns follows the saved order and keeps new columns next to their neighbours', function (assert) {
        const list = columns();
        assert.deepEqual(keys(orderColumns(list)), ['id', 'status', 'driver', 'Actions']);
        assert.notStrictEqual(orderColumns(list), list, 'always a new array');
        assert.deepEqual(keys(orderColumns(list, ['driver', 'id'])), ['driver', 'Actions', 'id', 'status'], 'a column the order leaves out follows the one it followed');
        assert.deepEqual(keys(orderColumns(list, ['status', 'driver'])), ['id', 'status', 'driver', 'Actions'], 'an unknown first column stays first');
    });

    test('applyTableState applies hidden, pins and widths, and restores what a state leaves out', function (assert) {
        const list = columns();
        const ordered = applyTableState(list, { columns: { id: { sticky: 'left', width: 200 }, status: { sticky: false }, driver: { hidden: false } }, order: ['driver', 'id', 'status'] });

        assert.deepEqual(keys(ordered), ['driver', 'Actions', 'id', 'status'], 'Actions keeps following driver');
        assert.strictEqual(list[0].sticky, 'left');
        assert.strictEqual(list[0].width, 200);
        assert.false(list[1].sticky);
        assert.false(list[2].hidden);

        applyTableState(list, {});
        assert.false(list[0].sticky, 'an unpinned original comes back unpinned');
        assert.strictEqual(list[0].width, undefined);
        assert.true(list[1].sticky, 'the original pin comes back');
        assert.true(list[2].hidden, 'the original hidden flag comes back');
        assert.strictEqual(list[2].width, 120);
    });

    test('with notify, applyTableState sets through Ember so readers update', function (assert) {
        const [column] = columns();
        applyTableState([column], {});

        let reads = 0;
        const cache = createCache(() => {
            reads++;
            // eslint-disable-next-line ember/no-get
            return get(column, 'hidden');
        });
        assert.notOk(getValue(cache));

        applyTableState([column], { columns: { id: { hidden: true } } }, { notify: true });
        assert.true(getValue(cache), 'the change invalidated what read it');
        assert.strictEqual(reads, 2);
    });

    test('updateColumnState records one change', function (assert) {
        const [column] = columns();
        let state = updateColumnState(undefined, column, { sticky: 'right' });
        state = updateColumnState(state, column, { width: 140 });
        assert.deepEqual(state.columns, { id: { sticky: 'right', width: 140 } });
    });

    test('moveColumnState moves a column among the visible ones', function (assert) {
        const list = columns();
        const status = list[1];

        assert.deepEqual(moveColumnState(undefined, list, status, 1).order, ['id', 'driver', 'Actions', 'status'], 'the hidden driver column is skipped over');
        assert.deepEqual(moveColumnState(undefined, list, status, -1).order, ['status', 'id', 'driver', 'Actions']);
        assert.deepEqual(moveColumnState(undefined, list, list[0], -1).order, [], 'the first column cannot move left');
        assert.deepEqual(moveColumnState(undefined, list, list[2], 1).order, [], 'a hidden column does not move');
    });

    test('sameTableState ignores key order and empty entries', function (assert) {
        assert.true(sameTableState({ columns: { a: { width: 1, hidden: true }, b: {} } }, { columns: { a: { hidden: true, width: 1 } } }));
        assert.false(sameTableState({ density: 'compact' }, {}));
        assert.true(sameTableState(undefined, emptyTableState()));
    });
});
