import {
    activeQueryParams,
    countConditions,
    filterLabelOf,
    filterableColumns,
    isFlatTree,
    isGroup,
    makeCondition,
    operatorsOf,
    paramOf,
    parseTree,
    serializeTree,
    summarizeValue,
    toQueryParams,
    treeConditions,
    treeFromConditions,
    readConditions,
} from './filter-query';

/**
 * The query params a controller declares, as a Set of property names. An
 * entry is a name or Ember's mapped form (`{ category: 'cat' }`), whose keys
 * are the names.
 */
export function declaredQueryParams(controller) {
    const declared = Array.isArray(controller?.queryParams) ? controller.queryParams : [];
    return new Set(declared.flatMap((entry) => (typeof entry === 'string' ? [entry] : Object.keys(entry ?? {}))));
}

/**
 * The filters of one table, read from and written to its query params.
 *
 * `Layout::Resource::Tabular` builds one for the canvas filter bar, its
 * no-results state and its saved views. Anything else that shows the same
 * records (a map, a board) can build one over the same query params, so the
 * same chips drive every view.
 *
 * @example
 *   const filters = new TableFilters({
 *       columns: () => this.columns,
 *       read: (key) => this.controller[key],
 *       write: (params) => this.controller.setProperties({ ...params, page: 1 }),
 *       canWrite: (key) => this.controller.queryParams.includes(key),
 *       treeParam: 'filters',
 *   });
 */
export default class TableFilters {
    /**
     * @param {Object} options
     * @param {Function} options.columns returns the table's columns
     * @param {Function} options.read returns a query param's current value
     * @param {Function} options.write sets query params (`null` clears one)
     * @param {Function} [options.canWrite] whether a query param can be written; operators whose param cannot are not offered
     * @param {String} [options.treeParam] the query param for AND/OR groups; without one there are no groups
     */
    constructor({ columns, read, write, canWrite, treeParam = null }) {
        this.getColumns = columns;
        this.read = read;
        this.write = write;
        this.canWrite = canWrite ?? (() => true);
        this.treeParam = treeParam && this.canWrite(treeParam) ? treeParam : null;
    }

    get columns() {
        return filterableColumns(this.getColumns());
    }

    /** Whether AND/OR groups (and "match any") can be written. */
    get supportsGroups() {
        return Boolean(this.treeParam);
    }

    /** A column's operators, limited to those whose param can be written. */
    operatorsFor = (column) => operatorsOf(column).filter((operator) => !operator.suffix || this.canWrite(`${paramOf(column)}${operator.suffix}`));

    /** The conditions the plain query params hold. */
    get conditions() {
        return readConditions(this.columns, this.read, this.operatorsFor);
    }

    /** The whole filter: the tree param when there is one, else the plain conditions. */
    get tree() {
        const tree = this.treeParam ? parseTree(this.read(this.treeParam), this.columns, this.operatorsFor) : null;
        return tree ?? treeFromConditions(this.conditions);
    }

    get count() {
        return countConditions(this.tree);
    }

    get isActive() {
        return this.count > 0;
    }

    /** The top-level conditions as chips: `{ id, label, operatorLabel, summary, condition }`. */
    get chips() {
        return treeConditions(this.tree).map((condition) => this.chipFor(condition));
    }

    /** The groups of the tree, which show as one chip each: `{ id: 'group:<index>', count, match }`. */
    get groups() {
        return this.tree.items.flatMap((item, index) => (isGroup(item) ? [{ id: `group:${index}`, count: countConditions(item), match: item.match }] : []));
    }

    chipFor(condition) {
        return {
            id: condition.id,
            label: filterLabelOf(condition.column),
            operatorLabel: condition.operator.label,
            summary: condition.operator.valueless ? '' : summarizeValue(condition.column, condition.value),
            condition,
        };
    }

    /** The set filter params, for saving in a view. */
    get queryParams() {
        return activeQueryParams(this.paramsFor(this.tree));
    }

    makeCondition(column, operatorId, value) {
        return makeCondition(column, operatorId, value, this.operatorsFor);
    }

    /**
     * The query params for a tree: every filter param (cleared unless set),
     * plus the tree param when the tree has groups or matches any.
     */
    paramsFor(tree) {
        const grouped = !isFlatTree(tree);
        // "Match any" cannot be said with plain params, which always all apply: the tree param
        // alone carries it. "Match all" with groups still writes its plain conditions.
        const plain = grouped && tree.match === 'any' ? [] : treeConditions(tree);
        const params = toQueryParams(this.columns, plain, this.operatorsFor);

        if (this.treeParam) {
            params[this.treeParam] = serializeTree(tree);
        }

        return params;
    }

    /** Replaces the whole filter. A tree with groups needs a tree param; without one only its plain conditions apply. */
    applyTree(tree) {
        this.write(this.paramsFor(this.supportsGroups ? tree : treeFromConditions(treeConditions(tree))));
    }

    /** Adds a condition, or replaces the one on the same param and operator. */
    add(condition, replacing = null) {
        const tree = this.tree;
        const items = tree.items.filter((item) => item.id !== condition.id && item.id !== replacing);
        const at = tree.items.findIndex((item) => item.id === (replacing ?? condition.id));

        if (at === -1) {
            items.push(condition);
        } else {
            items.splice(Math.min(at, items.length), 0, condition);
        }

        this.applyTree({ ...tree, items });
    }

    /** Removes a top-level condition (or group, by index as `group:<n>`). */
    remove(id) {
        const tree = this.tree;
        this.applyTree({ ...tree, items: tree.items.filter((item, index) => (item.id ?? `group:${index}`) !== id) });
    }

    clear() {
        this.applyTree({ match: 'all', items: [] });
    }

    /** Applies a view's saved params: every filter param it does not set is cleared. */
    applyQueryParams(saved = {}) {
        const params = toQueryParams(this.columns, [], this.operatorsFor);
        if (this.treeParam) {
            params[this.treeParam] = null;
        }

        for (const [key, value] of Object.entries(saved)) {
            if (key in params) {
                params[key] = value;
            }
        }

        this.write(params);
    }
}
