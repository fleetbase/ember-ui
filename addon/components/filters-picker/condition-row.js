import Component from '@glimmer/component';
import { action } from '@ember/object';
import { editorValue, filterLabelOf, paramOf } from '../../utils/filter-query';

/**
 * One condition in the advanced builder: field, operator and value.
 *
 * @argument {Object} row `{ key, param, operatorId, value }`
 * @argument {TableFilters} filters
 * @argument {String} joiner WHERE, AND or OR
 * @argument {Function} onChange called with the changed fields
 * @argument {Function} onRemove
 */
export default class FiltersPickerConditionRowComponent extends Component {
    paramOf = (column) => paramOf(column);
    labelOf = (column) => filterLabelOf(column);

    get column() {
        return this.args.filters.columns.find((column) => paramOf(column) === this.args.row.param) ?? null;
    }

    get operators() {
        return this.column ? this.args.filters.operatorsFor(this.column) : [];
    }

    get operator() {
        return this.operators.find((operator) => operator.id === this.args.row.operatorId) ?? this.operators[0] ?? null;
    }

    get editorColumns() {
        return this.column ? [this.column] : [];
    }

    @action selectField(event) {
        this.args.onChange({ param: event.target.value || null, operatorId: null, value: null });
    }

    @action selectOperator(event) {
        this.args.onChange({ operatorId: event.target.value });
    }

    @action setValue(_filter, value) {
        this.args.onChange({ value: editorValue(value) });
    }

    @action clearValue() {
        this.args.onChange({ value: null });
    }
}
