import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { isBlankValue, isGroup, paramOf } from '../../utils/filter-query';

let nextKey = 0;
const newKey = () => `row-${++nextKey}`;

function toRow(condition) {
    return { key: newKey(), param: condition.param, operatorId: condition.operator.id, value: condition.value };
}

function toDraft(tree) {
    return {
        match: tree.match,
        items: tree.items.map((item) => (isGroup(item) ? { key: newKey(), match: item.match, items: item.items.filter((child) => !isGroup(child)).map(toRow) } : toRow(item))),
    };
}

/**
 * The advanced AND/OR builder (F5), in a sheet. It edits a copy of the
 * filter tree and applies it on "Apply filters". Groups are one level deep.
 *
 * @argument {TableFilters} filters
 * @argument {Function} onClose
 */
export default class FiltersPickerAdvancedComponent extends Component {
    @tracked draft;

    constructor() {
        super(...arguments);
        this.draft = toDraft(this.args.filters.tree);
    }

    joinerFor = (index, match) => (index === 0 ? 'WHERE' : match === 'any' ? 'OR' : 'AND');

    #mapItems(items, key, fn) {
        return items.flatMap((item) => {
            if (item.key === key) {
                return fn(item);
            }

            return isGroup(item) ? [{ ...item, items: this.#mapItems(item.items, key, fn) }] : [item];
        });
    }

    #update(key, fn) {
        this.draft = { ...this.draft, items: this.#mapItems(this.draft.items, key, fn) };
    }

    @action setMatch(groupKey, event) {
        const match = event.target.value;
        if (groupKey) {
            this.#update(groupKey, (group) => [{ ...group, match }]);
        } else {
            this.draft = { ...this.draft, match };
        }
    }

    @action updateRow(key, changes) {
        this.#update(key, (row) => [{ ...row, ...changes }]);
    }

    @action removeItem(key) {
        this.#update(key, () => []);
    }

    @action addCondition(groupKey) {
        const row = { key: newKey(), param: null, operatorId: null, value: null };
        if (groupKey) {
            this.#update(groupKey, (group) => [{ ...group, items: [...group.items, row] }]);
        } else {
            this.draft = { ...this.draft, items: [...this.draft.items, row] };
        }
    }

    @action addGroup() {
        this.draft = { ...this.draft, items: [...this.draft.items, { key: newKey(), match: 'any', items: [{ key: newKey(), param: null, operatorId: null, value: null }] }] };
    }

    #toCondition(row) {
        const { filters } = this.args;
        const column = filters.columns.find((candidate) => paramOf(candidate) === row.param);
        if (!column) {
            return null;
        }

        const condition = filters.makeCondition(column, row.operatorId, row.value);
        return condition.operator.valueless || !isBlankValue(condition.value) ? condition : null;
    }

    #toTree(node) {
        const items = [];
        for (const item of node.items) {
            if (isGroup(item)) {
                const group = this.#toTree(item);
                if (group.items.length) items.push(group);
            } else {
                const condition = this.#toCondition(item);
                if (condition) items.push(condition);
            }
        }

        return { match: node.match, items };
    }

    @action apply() {
        this.args.filters.applyTree(this.#toTree(this.draft));
        this.args.onClose?.();
    }
}
