import Component from '@glimmer/component';
import { taskbarState } from '../../utils/taskbar';

/**
 * `Taskbar::PagerSource` — renders nothing; hands `@meta` and
 * `@onPageChange` to the taskbar's `Taskbar::Pager` while it is mounted.
 * `Layout::Resource::Tabular` renders one in the canvas layout.
 *
 * The registered source reads the arguments live, so the pager follows the
 * table without re-registering.
 */
export default class TaskbarPagerSourceComponent extends Component {
    constructor() {
        super(...arguments);
        const args = this.args;
        this.unregister = taskbarState.addPagerSource({
            get meta() {
                return args.meta ?? null;
            },
            onPageChange(page) {
                if (typeof args.onPageChange === 'function') {
                    args.onPageChange(page);
                }
            },
        });
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this.unregister();
    }
}
