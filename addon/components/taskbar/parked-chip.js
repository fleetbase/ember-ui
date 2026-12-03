import Component from '@glimmer/component';
import { action } from '@ember/object';

/**
 * `Taskbar::ParkedChip` — a parked panel in the taskbar. Clicking it calls
 * `@onRestore()`, which puts the panel back.
 *
 * `<Taskbar::ParkedChip @label="CEN-01" @color="#2563eb" @onRestore={{this.unpark}} />`
 */
export default class TaskbarParkedChipComponent extends Component {
    @action restore() {
        if (typeof this.args.onRestore === 'function') {
            this.args.onRestore();
        }
    }
}
