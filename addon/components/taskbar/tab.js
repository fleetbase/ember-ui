import Component from '@glimmer/component';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { inject as service } from '@ember/service';
import { moduleForPage, moduleMark } from '../../utils/shell';

/**
 * `Taskbar::Tab` — one workspace tab in `Layout::Taskbar`.
 *
 * `@tab` is a workspace tab: `{ id, title, color, badge, status, pinned, window }`
 * (status `live`, `warn` or null). A tab is a window (D): a minimized one has
 * a dashed outline. Its module's dock icon (and a split page's) marks which
 * module the page belongs to; a page no module owns gets a dot. The module
 * colour tints the mark and, on the
 * active tab, the fill and outline. A pinned tab has no close button and
 * cannot be dragged.
 *
 * The tab only reports: `@onActivate(tab)` on click, `@onClose(tab)` from its ×
 * or a middle click, `@onKeydown(tab, event)`, and the drag events
 * `@onDragStart` / `@onDragOver` / `@onDrop` (each `(tab, event)`) and
 * `@onDragEnd()`. `@isActive`, `@isFocusable` (tabindex 0), `@isDragging` and
 * `@dropSide` (`before` / `after`) style it.
 */
export default class TaskbarTabComponent extends Component {
    @service universe;
    @service router;
    id = guidFor(this);

    /** The module the tab's page belongs to, as its mark: `{ title, icon, …, color }` or null. */
    get module() {
        // Layout::Taskbar, the only caller, always passes @tab (`title` and `badge` read it unguarded).
        /* istanbul ignore next */
        const { route, url } = this.args.tab ?? {};
        return moduleMark(moduleForPage(this.universe, this.router, { route, url }));
    }

    /** The split page's module mark, if the tab is split. */
    get splitModule() {
        const split = this.args.tab?.split;
        // Read only inside {{#if this.splitTitle}}, which needs a split.
        /* istanbul ignore next */
        return split ? moduleMark(moduleForPage(this.universe, this.router, { url: split.url })) : null;
    }

    /** The tab's own colour, else its module's (a token), else the accent (the CSS default). */
    get color() {
        return this.args.tab?.color || this.module?.color || null;
    }

    get tabId() {
        return `${this.id}-tab`;
    }

    get statusId() {
        return `${this.id}-status`;
    }

    get title() {
        return this.args.tab.title || 'Untitled';
    }

    /** The name of the page shown beside this tab's own in a split view, if any. */
    get splitTitle() {
        const split = this.args.tab?.split;
        return split ? split.title || split.url : null;
    }

    get badge() {
        const { badge } = this.args.tab;
        return badge === undefined || badge === null || badge === '' ? null : String(badge);
    }

    get isMinimized() {
        return this.args.tab.window?.minimized === true;
    }

    get isLive() {
        return this.args.tab.status === 'live';
    }

    get isWarn() {
        return this.args.tab.status === 'warn';
    }

    get statusText() {
        if (this.isLive) {
            return 'Live';
        }
        return this.isWarn ? 'Needs attention' : null;
    }

    @action activate() {
        this.args.onActivate?.(this.args.tab);
    }

    @action close(event) {
        event.stopPropagation();
        this.args.onClose?.(this.args.tab);
    }

    /** Middle click closes the tab. */
    @action onAuxClick(event) {
        if (event.button === 1) {
            event.preventDefault();
            this.args.onClose?.(this.args.tab);
        }
    }

    /** Stops the middle button's autoscroll from starting over a tab. */
    @action onMouseDown(event) {
        if (event.button === 1) {
            event.preventDefault();
        }
    }

    @action onKeydown(event) {
        this.args.onKeydown?.(this.args.tab, event);
    }

    @action onDragStart(event) {
        this.args.onDragStart?.(this.args.tab, event);
    }

    @action onDragOver(event) {
        this.args.onDragOver?.(this.args.tab, event);
    }

    @action onDrop(event) {
        this.args.onDrop?.(this.args.tab, event);
    }

    @action onDragEnd() {
        this.args.onDragEnd?.();
    }
}
