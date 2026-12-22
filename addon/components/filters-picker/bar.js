import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

/**
 * The canvas filter bar (F5): one removable chip per filter, "+ Filter",
 * the advanced AND/OR builder, "Clear all" and a result count.
 *
 * @argument {TableFilters} filters
 * @argument {String} [status] e.g. "14 orders"
 */
export default class FiltersPickerBarComponent extends Component {
    @tracked advancedOpen = false;

    @action remove(id) {
        this.args.filters.remove(id);
    }

    @action clear() {
        this.args.filters.clear();
    }

    @action openAdvanced() {
        this.advancedOpen = true;
    }

    @action closeAdvanced() {
        this.advancedOpen = false;
    }
}
