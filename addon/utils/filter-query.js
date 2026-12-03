import { isArray } from '@ember/array';
import { format } from 'date-fns';

/**
 * The filter model behind the canvas filter bar (F5).
 *
 * A filter is a condition: a column's query param, an operator and a value.
 * Conditions are read from and written to the same query params the classic
 * `FiltersPicker` uses, so links, back/forward and engine controllers keep
 * working:
 *
 * - The default operator writes `param=value`, exactly as before.
 * - Any other operator writes `param<suffix>=value`, using the suffixes the
 *   API already reads (`_not`, `_in`, `_gt`, ... in core-api's
 *   `HasApiModelBehavior`). A column offers them only when it lists them in
 *   `filterOperators`, because the controller must declare each suffixed
 *   param as a query param too.
 * - AND/OR groups cannot be written as plain params. They are written as one
 *   extra param (the tree param) only when the table names one, because the
 *   server has to understand it; see `serializeTree`.
 */

/** Operators every filter can use. `suffix` is appended to the query param. */
export const OPERATORS = Object.freeze({
    is: { id: 'is', label: 'is', suffix: '' },
    matches: { id: 'matches', label: 'matches', suffix: '' },
    'any-of': { id: 'any-of', label: 'is any of', suffix: '' },
    within: { id: 'within', label: 'is within', suffix: '' },
    between: { id: 'between', label: 'is between', suffix: '' },
    not: { id: 'not', label: 'is not', suffix: '_not' },
    in: { id: 'in', label: 'is any of', suffix: '_in' },
    'not-in': { id: 'not-in', label: 'is none of', suffix: '_notIn' },
    gt: { id: 'gt', label: 'is greater than', suffix: '_gt' },
    gte: { id: 'gte', label: 'is at least', suffix: '_gte' },
    lt: { id: 'lt', label: 'is less than', suffix: '_lt' },
    lte: { id: 'lte', label: 'is at most', suffix: '_lte' },
    'starts-with': { id: 'starts-with', label: 'starts with', suffix: '_like' },
    'is-empty': { id: 'is-empty', label: 'is empty', suffix: '_isNull', valueless: true },
    'is-not-empty': { id: 'is-not-empty', label: 'is not empty', suffix: '_isNotNull', valueless: true },
});

/** The default operator for each built-in filter component. */
const DEFAULT_OPERATOR_BY_COMPONENT = Object.freeze({
    'filter/multi-option': 'any-of',
    'filter/model-multiple': 'any-of',
    'filter/multi-input': 'any-of',
    'filter/date': 'within',
    'filter/range': 'between',
    'filter/string': 'matches',
});

/** What a valueless operator writes as its value. */
export const VALUELESS_VALUE = '1';

/** A column's query param. */
export function paramOf(column) {
    return column?.filterParam ?? column?.valuePath;
}

/** The columns a filter can be built on. */
export function filterableColumns(columns) {
    return (columns ?? []).filter((column) => column?.filterable && paramOf(column));
}

/** The label a filter uses for its column. */
export function filterLabelOf(column) {
    return column?.filterLabel ?? column?.label ?? paramOf(column);
}

function resolveOperator(operator) {
    if (typeof operator === 'string') {
        return OPERATORS[operator] ?? null;
    }

    if (operator && typeof operator === 'object' && operator.id) {
        return { suffix: '', ...operator };
    }

    return null;
}

/**
 * The operator a column's plain param means. A column can name it with
 * `filterOperator` (an id or `{ id, label }`); otherwise its filter component
 * decides, and anything else is `is`.
 */
export function defaultOperatorOf(column) {
    const own = resolveOperator(column?.filterOperator);
    if (own) {
        return { ...own, suffix: '' };
    }

    const id = DEFAULT_OPERATOR_BY_COMPONENT[column?.filterComponent] ?? 'is';
    return OPERATORS[id];
}

/**
 * Every operator a column offers: its default first, then each one listed in
 * `filterOperators` (ids or `{ id, label, suffix, valueless }`). Unknown ids
 * and operators without a suffix are dropped, because only a suffix makes
 * them distinguishable in the URL.
 */
export function operatorsOf(column) {
    const operators = [defaultOperatorOf(column)];

    for (const entry of column?.filterOperators ?? []) {
        const operator = resolveOperator(entry);
        if (operator?.suffix && !operators.some((known) => known.id === operator.id)) {
            operators.push(operator);
        }
    }

    return operators;
}

/** Finds a column's operator by id, falling back to its default. */
export function operatorOf(column, id) {
    return operatorsOf(column).find((operator) => operator.id === id) ?? defaultOperatorOf(column);
}

/** True for a value that means "no filter". */
export function isBlankValue(value) {
    if (value === null || value === undefined) {
        return true;
    }

    if (typeof value === 'string') {
        return value.trim() === '';
    }

    if (isArray(value)) {
        return value.every(isBlankValue);
    }

    return false;
}

/**
 * A filter component's value: `filter/string` and others may hand back the
 * input event itself.
 */
export function editorValue(value) {
    return value instanceof InputEvent ? value.target?.value : value;
}

/**
 * The value a filter component hands back, as a query param value: the same
 * serialisation ember-core's `filters` service applies (dates as
 * `yyyy-MM-dd HH:mm`, arrays joined with commas).
 */
export function serializeValue(value) {
    if (value instanceof InputEvent) {
        return serializeValue(editorValue(value));
    }

    if (value instanceof Date) {
        return format(value, 'yyyy-MM-dd HH:mm');
    }

    if (isArray(value)) {
        return value
            .filter((item) => !isBlankValue(item))
            .map(serializeValue)
            .join(',');
    }

    return value;
}

/** A query param value as a list, for chips and multi-value editors. */
export function valueList(value) {
    if (isBlankValue(value)) {
        return [];
    }

    if (isArray(value)) {
        return value.filter((item) => !isBlankValue(item)).map(String);
    }

    return String(value)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
}

/** One value's label: from the column's formatter or its options, else itself. */
export function valueLabel(column, value) {
    if (typeof column?.formatFilterValue === 'function') {
        return String(column.formatFilterValue(value));
    }

    const options = column?.filterOptions;
    if (isArray(options)) {
        const labelKey = column.filterOptionLabel ?? 'label';
        const valueKey = column.filterOptionValue ?? 'value';
        const option = options.find((candidate) => (candidate && typeof candidate === 'object' ? String(candidate[valueKey]) === value : false));
        if (option) {
            return String(option[labelKey] ?? value);
        }
    }

    return value;
}

/**
 * A chip's value text: the first two values, then "+N". F5: "Dispatched, En route +1".
 */
export function summarizeValue(column, value, limit = 2) {
    const labels = valueList(value).map((item) => valueLabel(column, item));
    if (labels.length <= limit) {
        return labels.join(', ');
    }

    return `${labels.slice(0, limit).join(', ')} +${labels.length - limit}`;
}

/** The query param a condition writes. */
export function conditionKey(condition) {
    return `${condition.param}${condition.operator?.suffix ?? ''}`;
}

/**
 * Builds a condition. `id` is its query param key, which is unique: one
 * value per param and operator, as the URL allows.
 */
export function makeCondition(column, operatorId, value, operatorsFor = operatorsOf) {
    const operator = operatorsFor(column).find((candidate) => candidate.id === operatorId) ?? defaultOperatorOf(column);
    const condition = { column, param: paramOf(column), operator, value: operator.valueless ? VALUELESS_VALUE : value };
    condition.id = conditionKey(condition);
    return condition;
}

/**
 * Reads the active conditions. `read(key)` returns the current value of a
 * query param (undefined when unset).
 *
 * @param {Array} columns
 * @param {Function} read
 * @param {Function} [operatorsFor] the operators to consider for a column (default: `operatorsOf`)
 * @returns {Array} conditions, in column order
 */
export function readConditions(columns, read, operatorsFor = operatorsOf) {
    const conditions = [];

    for (const column of filterableColumns(columns)) {
        for (const operator of operatorsFor(column)) {
            const value = read(`${paramOf(column)}${operator.suffix}`);
            if (!isBlankValue(value)) {
                conditions.push(makeCondition(column, operator.id, value, operatorsFor));
            }
        }
    }

    return conditions;
}

/** Every query param key the columns' filters can write. */
export function filterKeys(columns, operatorsFor = operatorsOf) {
    return filterableColumns(columns).flatMap((column) => operatorsFor(column).map((operator) => `${paramOf(column)}${operator.suffix}`));
}

/**
 * The query params for a set of conditions: every filter key is present, so
 * a filter that was removed is cleared (`null`) rather than left behind.
 *
 * @param {Array} columns
 * @param {Array} conditions
 * @param {Function} [operatorsFor]
 * @returns {Object}
 */
export function toQueryParams(columns, conditions, operatorsFor = operatorsOf) {
    const params = {};

    for (const key of filterKeys(columns, operatorsFor)) {
        params[key] = null;
    }

    for (const condition of conditions) {
        const value = serializeValue(condition.value);
        if (!isBlankValue(value)) {
            params[conditionKey(condition)] = value;
        }
    }

    return params;
}

/** Only the params that are set, for saving a view. */
export function activeQueryParams(params) {
    return Object.fromEntries(Object.entries(params ?? {}).filter(([, value]) => !isBlankValue(value)));
}

/** Whether two sets of params set the same filters. */
export function sameQueryParams(a, b) {
    const left = activeQueryParams(a);
    const right = activeQueryParams(b);
    const keys = Object.keys(left);

    return keys.length === Object.keys(right).length && keys.every((key) => String(left[key]) === String(right[key]));
}

// ----------------------------------------------------------------------------
// AND/OR groups
// ----------------------------------------------------------------------------

/**
 * A filter tree: `{ match: 'all' | 'any', items: [condition | tree] }`.
 * The advanced builder edits one; plain params can only hold its flat "all"
 * form, so `isFlatTree` says whether the plain params are enough.
 */
export function treeFromConditions(conditions) {
    return { match: 'all', items: [...conditions] };
}

export function isGroup(item) {
    return Boolean(item && isArray(item.items));
}

/** True when a tree is "match all" of plain conditions, the shape plain params hold. */
export function isFlatTree(tree) {
    return tree?.match !== 'any' && (tree?.items ?? []).every((item) => !isGroup(item));
}

/** The top-level conditions of a tree, in order: what the plain params carry. */
export function treeConditions(tree) {
    return (tree?.items ?? []).filter((item) => !isGroup(item));
}

function compactTree(tree) {
    return {
        m: tree.match === 'any' ? 'any' : 'all',
        c: (tree.items ?? []).map((item) => (isGroup(item) ? compactTree(item) : [item.param, item.operator.id, serializeValue(item.value)])),
    };
}

/**
 * The tree as a query param value (compact JSON), or null when the plain
 * params already say everything.
 */
export function serializeTree(tree) {
    if (!tree || isFlatTree(tree)) {
        return null;
    }

    return JSON.stringify(compactTree(tree));
}

function expandTree(node, columns, operatorsFor) {
    const items = [];

    for (const entry of isArray(node?.c) ? node.c : []) {
        if (isArray(entry)) {
            const [param, operatorId, value] = entry;
            const column = filterableColumns(columns).find((candidate) => paramOf(candidate) === param);
            if (column) {
                items.push(makeCondition(column, operatorId, value, operatorsFor));
            }
        } else if (entry && typeof entry === 'object') {
            items.push(expandTree(entry, columns, operatorsFor));
        }
    }

    return { match: node?.m === 'any' ? 'any' : 'all', items };
}

/** Reads a tree param value back. Anything unreadable is null. */
export function parseTree(value, columns, operatorsFor = operatorsOf) {
    if (typeof value !== 'string' || !value.trim()) {
        return null;
    }

    try {
        return expandTree(JSON.parse(value), columns, operatorsFor);
    } catch {
        return null;
    }
}

/** Counts the conditions in a tree, groups included. */
export function countConditions(tree) {
    return (tree?.items ?? []).reduce((count, item) => count + (isGroup(item) ? countConditions(item) : 1), 0);
}
