import { module, test } from 'qunit';
import {
    OPERATORS,
    VALUELESS_VALUE,
    activeQueryParams,
    conditionKey,
    countConditions,
    defaultOperatorOf,
    editorValue,
    filterKeys,
    filterLabelOf,
    filterableColumns,
    isBlankValue,
    isFlatTree,
    isGroup,
    makeCondition,
    operatorOf,
    operatorsOf,
    paramOf,
    parseTree,
    readConditions,
    sameQueryParams,
    serializeTree,
    serializeValue,
    summarizeValue,
    toQueryParams,
    treeConditions,
    treeFromConditions,
    valueLabel,
    valueList,
} from '@fleetbase/ember-ui/utils/filter-query';

const STATUS = { label: 'Status', valuePath: 'status', filterable: true, filterComponent: 'filter/multi-option', filterOperators: ['not', 'is-empty'] };
const DRIVER = { label: 'Driver', valuePath: 'driver_uuid', filterParam: 'driver', filterLabel: 'Assigned driver', filterable: true, filterComponent: 'filter/model' };
const TOTAL = { label: 'Total', valuePath: 'total', filterable: false };
const COLUMNS = [STATUS, DRIVER, TOTAL];

function inputEvent(value) {
    const input = document.createElement('input');
    input.value = value;
    let captured;
    input.addEventListener('input', (event) => (captured = event));
    input.dispatchEvent(new InputEvent('input'));
    return captured;
}

module('Unit | Utility | filter-query', function () {
    module('columns', function () {
        test('paramOf prefers filterParam over valuePath', function (assert) {
            assert.strictEqual(paramOf(DRIVER), 'driver');
            assert.strictEqual(paramOf(STATUS), 'status');
            assert.strictEqual(paramOf(undefined), undefined);
        });

        test('filterableColumns keeps filterable columns that have a param', function (assert) {
            assert.deepEqual(filterableColumns([...COLUMNS, null, { filterable: true }]), [STATUS, DRIVER]);
            assert.deepEqual(filterableColumns(null), []);
        });

        test('filterLabelOf falls back from filterLabel to label to the param', function (assert) {
            assert.strictEqual(filterLabelOf(DRIVER), 'Assigned driver');
            assert.strictEqual(filterLabelOf(STATUS), 'Status');
            assert.strictEqual(filterLabelOf({ valuePath: 'zone' }), 'zone');
            assert.strictEqual(filterLabelOf(undefined), undefined);
        });
    });

    module('operators', function () {
        test('the default operator comes from the column, then its filter component, then "is"', function (assert) {
            assert.strictEqual(defaultOperatorOf({ filterOperator: 'within', filterComponent: 'filter/string' }).id, 'within');
            assert.deepEqual(
                defaultOperatorOf({ filterOperator: { id: 'near', label: 'is near', suffix: '_x' } }),
                { id: 'near', label: 'is near', suffix: '' },
                'an own default never writes a suffix'
            );
            assert.strictEqual(defaultOperatorOf({ filterOperator: 'nope', filterComponent: 'filter/string' }).id, 'matches');
            assert.strictEqual(defaultOperatorOf({ filterOperator: { label: 'no id' }, filterComponent: 'filter/date' }).id, 'within');
            assert.strictEqual(defaultOperatorOf({ filterOperator: 7, filterComponent: 'filter/range' }).id, 'between');
            assert.strictEqual(defaultOperatorOf({ filterComponent: 'filter/multi-option' }).id, 'any-of');
            assert.strictEqual(defaultOperatorOf({ filterComponent: 'acme/filter' }).id, 'is');
            assert.strictEqual(defaultOperatorOf(undefined).id, 'is');
        });

        test('operatorsOf lists the default, then each declared operator that has a suffix, once', function (assert) {
            const column = { filterOperators: ['not', 'not', 'is', 'unknown', { id: 'near', label: 'is near', suffix: '_near' }, { id: 'bare', label: 'no suffix' }] };
            assert.deepEqual(
                operatorsOf(column).map((operator) => operator.id),
                ['is', 'not', 'near']
            );
            assert.deepEqual(
                operatorsOf({}).map((operator) => operator.id),
                ['is']
            );
        });

        test('operatorOf finds an operator or falls back to the default', function (assert) {
            assert.strictEqual(operatorOf(STATUS, 'not'), OPERATORS.not);
            assert.strictEqual(operatorOf(STATUS, 'gt').id, 'any-of');
        });
    });

    module('values', function () {
        test('isBlankValue', function (assert) {
            assert.true(isBlankValue(null));
            assert.true(isBlankValue(undefined));
            assert.true(isBlankValue('  '));
            assert.true(isBlankValue(['', null]));
            assert.false(isBlankValue('a'));
            assert.false(isBlankValue(['', 'a']));
            assert.false(isBlankValue(0));
        });

        test('editorValue unwraps an input event', function (assert) {
            assert.strictEqual(editorValue(inputEvent('typed')), 'typed');
            assert.strictEqual(editorValue(new InputEvent('input')), undefined, 'an event that was never dispatched has no target');
            assert.strictEqual(editorValue('plain'), 'plain');
        });

        test('serializeValue matches the filters service', function (assert) {
            assert.strictEqual(serializeValue(new Date(2026, 11, 3, 9, 5)), '2026-12-03 09:05');
            assert.strictEqual(serializeValue(['a', '', null, 'b']), 'a,b');
            assert.strictEqual(serializeValue(inputEvent('x')), 'x');
            assert.strictEqual(serializeValue('plain'), 'plain');
        });

        test('valueList splits a value into its parts', function (assert) {
            assert.deepEqual(valueList(null), []);
            assert.deepEqual(valueList(['a', '', 2]), ['a', '2']);
            assert.deepEqual(valueList('a, b,,c'), ['a', 'b', 'c']);
        });

        test('valueLabel uses a formatter, then the options, then the value', function (assert) {
            assert.strictEqual(valueLabel({ formatFilterValue: (value) => value.toUpperCase() }, 'x'), 'X');

            const options = [{ label: 'Dispatched', value: 'dispatched' }, 'loose', { value: 'nolabel' }];
            assert.strictEqual(valueLabel({ filterOptions: options }, 'dispatched'), 'Dispatched');
            assert.strictEqual(valueLabel({ filterOptions: options }, 'nolabel'), 'nolabel');
            assert.strictEqual(valueLabel({ filterOptions: options }, 'missing'), 'missing');
            assert.strictEqual(valueLabel({ filterOptions: [{ name: 'Kallang', id: 'z1' }], filterOptionLabel: 'name', filterOptionValue: 'id' }, 'z1'), 'Kallang');
            assert.strictEqual(valueLabel({}, 'raw'), 'raw');
        });

        test('summarizeValue shows two values then a count', function (assert) {
            assert.strictEqual(summarizeValue({}, 'a,b'), 'a, b');
            assert.strictEqual(summarizeValue({}, 'Dispatched,En route,Picked up'), 'Dispatched, En route +1');
            assert.strictEqual(summarizeValue({}, 'a,b,c', 1), 'a +2');
        });
    });

    module('conditions and query params', function () {
        test('makeCondition keys a condition by its param and operator suffix', function (assert) {
            const plain = makeCondition(STATUS, 'any-of', 'a,b');
            assert.strictEqual(plain.id, 'status');
            assert.strictEqual(plain.param, 'status');

            const negated = makeCondition(STATUS, 'not', 'a');
            assert.strictEqual(negated.id, 'status_not');

            const empty = makeCondition(STATUS, 'is-empty', 'ignored');
            assert.strictEqual(empty.value, VALUELESS_VALUE, 'a valueless operator writes a fixed value');

            const unknown = makeCondition(STATUS, 'gt', 'x', () => []);
            assert.strictEqual(unknown.operator.id, 'any-of', 'an operator the column does not offer falls back to the default');
        });

        test('conditionKey tolerates a missing operator', function (assert) {
            assert.strictEqual(conditionKey({ param: 'a' }), 'a');
            assert.strictEqual(conditionKey({ param: 'a', operator: { suffix: '_gt' } }), 'a_gt');
        });

        test('readConditions reads every operator param of every filterable column', function (assert) {
            const params = { status: 'a,b', status_not: 'c', status_isNull: '', driver: 'drv_1', total: '9' };
            const conditions = readConditions(COLUMNS, (key) => params[key]);

            assert.deepEqual(
                conditions.map((condition) => [condition.id, condition.value]),
                [
                    ['status', 'a,b'],
                    ['status_not', 'c'],
                    ['driver', 'drv_1'],
                ]
            );

            const limited = readConditions(
                COLUMNS,
                (key) => params[key],
                () => [OPERATORS.is]
            );
            assert.deepEqual(
                limited.map((condition) => condition.id),
                ['status', 'driver'],
                'the operator list decides which params are read'
            );
        });

        test('filterKeys lists every param the filters can write', function (assert) {
            assert.deepEqual(filterKeys(COLUMNS), ['status', 'status_not', 'status_isNull', 'driver']);
        });

        test('toQueryParams clears every filter param it does not set', function (assert) {
            const params = toQueryParams(COLUMNS, [makeCondition(STATUS, 'not', ['a', 'b']), makeCondition(DRIVER, 'is', [])]);
            assert.deepEqual(params, { status: null, status_not: 'a,b', status_isNull: null, driver: null });
        });

        test('activeQueryParams and sameQueryParams', function (assert) {
            assert.deepEqual(activeQueryParams({ a: '1', b: null, c: '' }), { a: '1' });
            assert.deepEqual(activeQueryParams(undefined), {});
            assert.true(sameQueryParams({ a: 1, b: null }, { a: '1' }));
            assert.false(sameQueryParams({ a: '1' }, { a: '2' }));
            assert.false(sameQueryParams({ a: '1' }, { a: '1', b: '2' }));
        });
    });

    module('trees', function () {
        const status = makeCondition(STATUS, 'any-of', 'a');
        const driver = makeCondition(DRIVER, 'is', 'drv_1');

        test('a flat "all" tree is what plain params hold', function (assert) {
            const tree = treeFromConditions([status, driver]);
            assert.true(isFlatTree(tree));
            assert.true(isFlatTree(undefined));
            assert.false(isFlatTree({ match: 'any', items: [status] }));
            assert.false(isFlatTree({ match: 'all', items: [status, { match: 'any', items: [driver] }] }));
            assert.false(isGroup(null));
            assert.deepEqual(treeConditions({ match: 'all', items: [status, { match: 'any', items: [driver] }] }), [status]);
            assert.deepEqual(treeConditions(undefined), []);
        });

        test('serializeTree writes only trees that need it, and parseTree reads them back', function (assert) {
            assert.strictEqual(serializeTree(null), null);
            assert.strictEqual(serializeTree(treeFromConditions([status])), null);

            const tree = { match: 'all', items: [status, { match: 'any', items: [driver, makeCondition(STATUS, 'not', ['x', 'y'])] }] };
            const value = serializeTree(tree);
            assert.strictEqual(value, '{"m":"all","c":[["status","any-of","a"],{"m":"any","c":[["driver","is","drv_1"],["status","not","x,y"]]}]}');

            const parsed = parseTree(value, COLUMNS);
            assert.strictEqual(parsed.match, 'all');
            assert.strictEqual(parsed.items[0].id, 'status');
            assert.strictEqual(parsed.items[1].match, 'any');
            assert.deepEqual(
                parsed.items[1].items.map((item) => item.id),
                ['driver', 'status_not']
            );
            assert.strictEqual(countConditions(parsed), 3);
        });

        test('parseTree skips what it cannot read', function (assert) {
            assert.strictEqual(parseTree(undefined, COLUMNS), null);
            assert.strictEqual(parseTree('  ', COLUMNS), null);
            assert.strictEqual(parseTree('{not json', COLUMNS), null);
            assert.deepEqual(parseTree('{"m":"any"}', COLUMNS), { match: 'any', items: [] });

            const parsed = parseTree('{"c":[["unknown","is","x"],5,null,["driver","is","d"]]}', COLUMNS);
            assert.strictEqual(parsed.match, 'all');
            assert.deepEqual(
                parsed.items.map((item) => item.id),
                ['driver']
            );
            assert.strictEqual(countConditions(undefined), 0);
        });
    });
});
