import Component from '@glimmer/component';
import { action } from '@ember/object';
import { taskbarState } from '../../utils/taskbar';

/**
 * `Taskbar::Pager` — the taskbar's pagination slot: "1–14 of 57 ‹ ›".
 *
 * While it is mounted, `Layout::Resource::Tabular` (in the canvas layout)
 * hands its pagination here through `Taskbar::PagerSource` instead of
 * paginating inside its card. The pager shows the most recently mounted
 * source and renders nothing when there is none.
 *
 * `@meta` (`{ current_page, last_page, from, to, total }`) and
 * `@onPageChange(page)` show a pager without a source.
 */
export default class TaskbarPagerComponent extends Component {
    unregister = taskbarState.addPagerHost();

    willDestroy() {
        super.willDestroy(...arguments);
        this.unregister();
    }

    get source() {
        if (this.args.meta) {
            return { meta: this.args.meta, onPageChange: this.args.onPageChange };
        }
        return taskbarState.pager;
    }

    get meta() {
        return this.source?.meta ?? null;
    }

    get page() {
        return Number(this.meta.current_page) || 1;
    }

    get lastPage() {
        return Number(this.meta.last_page) || 1;
    }

    get isFirst() {
        return this.page <= 1;
    }

    get isLast() {
        return this.page >= this.lastPage;
    }

    get rangeText() {
        const { from, to, total } = this.meta;
        if (!total) {
            return '0 results';
        }
        return `${from ?? 1}–${to ?? total} of ${total}`;
    }

    @action previous() {
        this.goTo(this.page - 1);
    }

    @action next() {
        this.goTo(this.page + 1);
    }

    goTo(page) {
        const { onPageChange } = this.source;
        if (typeof onPageChange === 'function') {
            onPageChange(page);
        }
    }
}
