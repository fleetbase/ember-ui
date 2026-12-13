import { module, test } from 'qunit';
import { fieldTypeIcon, fieldPreviewKind, groupColumns, fieldSpan, nextFieldSpan } from '@fleetbase/ember-ui/utils/custom-field-layout';

module('Unit | Utility | custom-field-layout', function () {
    test('fieldTypeIcon: an icon per field type, a square for any other', function (assert) {
        assert.strictEqual(fieldTypeIcon('input'), 'font');
        assert.strictEqual(fieldTypeIcon('date-picker'), 'calendar');
        assert.strictEqual(fieldTypeIcon('signature-pad'), 'signature');
        assert.strictEqual(fieldTypeIcon('hologram'), 'square');
        assert.strictEqual(fieldTypeIcon(undefined), 'square');
    });

    test('fieldPreviewKind: the stand-in control per type, text for the rest', function (assert) {
        assert.strictEqual(fieldPreviewKind('date-time-input'), 'date');
        assert.strictEqual(fieldPreviewKind('radio-button'), 'choice');
        assert.strictEqual(fieldPreviewKind('select'), 'select');
        assert.strictEqual(fieldPreviewKind('file-upload'), 'file');
        assert.strictEqual(fieldPreviewKind('signature-pad'), 'signature');
        assert.strictEqual(fieldPreviewKind('input'), 'text');
    });

    test('groupColumns: the stored grid size from 1 to 3, else 1', function (assert) {
        assert.strictEqual(groupColumns({ meta: { grid_size: 2 } }), 2);
        assert.strictEqual(groupColumns({ meta: { grid_size: '3' } }), 3, 'a stored string');
        assert.strictEqual(groupColumns({ meta: { grid_size: 2.5 } }), 2, 'rounded down');
        assert.strictEqual(groupColumns({ meta: { grid_size: 4 } }), 1, 'too many');
        assert.strictEqual(groupColumns({ meta: { grid_size: 0 } }), 1, 'too few');
        assert.strictEqual(groupColumns({ meta: null }), 1);
        assert.strictEqual(groupColumns({}), 1);
        assert.strictEqual(groupColumns(null), 1);
    });

    test('fieldSpan: the stored colSpan, at least 1 and at most the row', function (assert) {
        assert.strictEqual(fieldSpan({ meta: { colSpan: 2 } }, 3), 2);
        assert.strictEqual(fieldSpan({ meta: { colSpan: 3 } }, 2), 2, 'capped at the columns');
        assert.strictEqual(fieldSpan({ meta: { colSpan: 2.7 } }, 3), 2, 'rounded down');
        assert.strictEqual(fieldSpan({ meta: { colSpan: 0 } }, 3), 1, 'too few');
        assert.strictEqual(fieldSpan({ meta: { colSpan: 'wide' } }, 3), 1, 'not a number');
        assert.strictEqual(fieldSpan({ meta: {} }, 3), 1, 'not stored');
        assert.strictEqual(fieldSpan(null, 3), 1);
    });

    test('nextFieldSpan: one more column, round to one from a full row', function (assert) {
        assert.strictEqual(nextFieldSpan(1, 3), 2);
        assert.strictEqual(nextFieldSpan(2, 3), 3);
        assert.strictEqual(nextFieldSpan(3, 3), 1);
        assert.strictEqual(nextFieldSpan(1, 1), 1);
        assert.strictEqual(nextFieldSpan(4, 3), 1);
    });
});
