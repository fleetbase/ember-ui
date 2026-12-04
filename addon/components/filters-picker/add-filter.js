import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { editorValue, filterLabelOf, isBlankValue, paramOf } from '../../utils/filter-query';

/**
 * The add-filter popover (F5): find a field, pick an operator and a value.
 * With `@editing` (a condition) it edits that filter in place instead.
 *
 * @argument {TableFilters} filters
 * @argument {Object} [editing] the condition being edited
 * @argument {Function} [onDone] called after applying or cancelling
 */
export default class FiltersPickerAddFilterComponent extends Component {
    @tracked query = '';
    @tracked selectedColumn = null;
    // Both are set before they are read: by the constructor when editing, else by selectColumn.
    @tracked operatorId;
    @tracked value;

    constructor() {
        super(...arguments);

        const { editing } = this.args;
        if (editing) {
            this.selectedColumn = editing.column;
            this.operatorId = editing.operator.id;
            this.value = editing.value;
        }
    }

    labelOf = (column) => filterLabelOf(column);

    get fields() {
        const query = this.query.trim().toLowerCase();
        const columns = this.args.filters.columns;
        return query ? columns.filter((column) => `${filterLabelOf(column)} ${paramOf(column)}`.toLowerCase().includes(query)) : columns;
    }

    get operators() {
        return this.args.filters.operatorsFor(this.selectedColumn);
    }

    get operator() {
        return this.operators.find((operator) => operator.id === this.operatorId) ?? this.operators[0];
    }

    /** One entry per selected column, so the value control is rebuilt when the column changes. */
    get editorColumns() {
        return [this.selectedColumn];
    }

    get canApply() {
        return Boolean(this.selectedColumn) && (this.operator.valueless || !isBlankValue(this.value));
    }

    @action search(event) {
        this.query = event.target.value;
    }

    @action selectColumn(column) {
        if (column === this.selectedColumn) {
            return;
        }

        this.selectedColumn = column;
        this.operatorId = null;
        this.value = null;
    }

    @action selectOperator(event) {
        this.operatorId = event.target.value;
    }

    @action setValue(_filter, value) {
        this.value = editorValue(value);
    }

    @action clearValue() {
        this.value = null;
    }

    /** Only reachable while `canApply`: the button is disabled otherwise. */
    @action apply() {
        const { filters, editing, onDone } = this.args;
        filters.add(filters.makeCondition(this.selectedColumn, this.operator.id, this.value), editing?.id ?? null);
        onDone?.();
    }

    @action cancel() {
        this.args.onDone?.();
    }
}
