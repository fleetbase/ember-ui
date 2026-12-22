import Component from '@glimmer/component';
import { action } from '@ember/object';

/**
 * The last row of a `ModelSelect` that can make what is not in its list: "New customer", or
 * "Create “Harbour Grill”" once a name is typed. `@label`, `@onCreate(term)`, `@select`.
 */
export default class ModelSelectCreateComponent extends Component {
    get term() {
        return String(this.args.select?.searchText ?? '').trim();
    }

    @action create() {
        const { term } = this;
        this.args.select.actions.close();
        this.args.onCreate(term);
    }
}
