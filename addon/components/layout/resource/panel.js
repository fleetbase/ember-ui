import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { getOwner } from '@ember/application';
import { guidFor } from '@ember/object/internals';
import { schedule } from '@ember/runloop';
import contextComponentCallback from '@fleetbase/ember-core/utils/context-component-callback';
import applyContextComponentArguments from '@fleetbase/ember-core/utils/apply-context-component-arguments';
import { shellState } from '../../../services/shell';
import lookupResourceView, { mergeHeaderButtons } from '../../../utils/resource-view';
import { MAX_SHEETS } from '../../../services/resource-context-panel';
import { canPopOut, popOut } from '../../../utils/pop-out';

export default class LayoutResourcePanelComponent extends Component {
    @service store;
    @service fetch;
    @service intl;
    @service currentUser;
    @service notifications;
    @service hostRouter;
    @service contextPanel;
    @service resourceContextPanel;
    @tracked overlayContext;

    /**
     * In the canvas layout the panel renders as a `Sheet`; in classic as the
     * right-hand `Overlay` it always was. `@layout` (`canvas` | `classic`)
     * overrides the shell layout (`shellState`, which engines can read too).
     */
    get isCanvas() {
        if (this.args.layout) {
            return this.args.layout === 'canvas';
        }
        return shellState.isCanvas;
    }

    get sheetTitle() {
        return this.args.headerTitle ?? this.resource?.name ?? this.resource?.displayName;
    }

    /** The title its header shows, whichever component draws it; else the sheet's own. For its chip, tab or window. */
    get shownTitle() {
        const shown = this.context?.element?.querySelector?.('[data-sheet-title], .next-content-overlay-panel-title')?.textContent.trim().replace(/\s+/g, ' ');
        return shown || (this.sheetTitle ?? this.resource?.public_id ?? null);
    }

    /**
     * `@sheetWidth` (a Sheet preset or length) wins; otherwise `@width`, which in
     * the classic layout is an Overlay width such as `600px`.
     */
    get sheetWidth() {
        return this.args.sheetWidth ?? this.args.width ?? 'md';
    }

    get sheetMinWidth() {
        return parseInt(this.args.minResizeWidth, 10) || undefined;
    }

    get sheetMaxWidth() {
        return parseInt(this.args.maxResizeWidth, 10) || undefined;
    }

    // Mirror args (reactive)
    get resource() {
        return this.args.resource;
    }

    get width() {
        return this.args.width ?? '600px';
    }

    get isResizable() {
        return this.args.isResizable ?? true;
    }

    get authSchema() {
        return this.args.authSchema ?? 'fleet-ops';
    }

    /**
     * `@actionButtons` with what extensions registered under `@registry`
     * (a details prefix such as `ledger:invoice:details`) merged in: header
     * buttons from its `actions` slot and dropdown items from its `menu` slot.
     */
    get actionButtons() {
        const component = this;
        const context = {
            resource: this.resource,
            get panel() {
                return component.context;
            },
        };

        return mergeHeaderButtons(lookupResourceView(getOwner(this)), this.args.registry, this.args.actionButtons, context, { withMenu: true });
    }

    constructor() {
        super(...arguments);
        applyContextComponentArguments(this);

        if (this.isBaseSheet) {
            this.baseEntry = this.#createBaseEntry();
            schedule('afterRender', () => {
                /* istanbul ignore else -- nothing tears the sheet down between the render that built it and that render's afterRender */
                if (!this.isDestroying && !this.isDestroyed) {
                    this.resourceContextPanel.setBase(this.baseEntry);
                }
            });
        }
    }

    willDestroy() {
        super.willDestroy(...arguments);
        const entry = this.baseEntry;
        if (entry) {
            const panels = this.resourceContextPanel;
            // Not during teardown's render: the stack was read in it.
            schedule('afterRender', () => {
                if (!panels.isDestroying && !panels.isDestroyed) {
                    panels.clearBase(entry);
                }
            });
        }
    }

    // ── The sheet stack (B3) ────────────────────────────────────────────

    /**
     * A canvas panel that the resource-context-panel stack did not render is
     * the page's own record sheet (a details route): the base of the stack.
     */
    get isBaseSheet() {
        return this.isCanvas && this.args.stackId === undefined && this.args.stackIndex === undefined;
    }

    /** This sheet's id in the stack. */
    get stackId() {
        return this.args.stackId ?? this.baseEntry?.id ?? null;
    }

    get stackPosition() {
        return this.stackId ? this.resourceContextPanel.sheetIndex(this.stackId) : -1;
    }

    get stackIndex() {
        const position = this.stackPosition;
        return position === -1 ? this.args.stackIndex : position;
    }

    get stackSize() {
        return this.stackPosition === -1 ? this.args.stackSize : this.resourceContextPanel.sheets.length;
    }

    get router() {
        return this.hostRouter ?? getOwner(this).lookup('service:router');
    }

    get workspace() {
        return getOwner(this).lookup('service:workspace') ?? null;
    }

    /**
     * The B2 header's ↗ and ▁, or null when this sheet can do neither.
     * `{ openAsTab?, park? }`.
     */
    get sheetControls() {
        if (!this.isCanvas || !this.stackId) {
            return null;
        }

        const panels = this.resourceContextPanel;
        const id = this.stackId;
        const controls = {};
        if (panels.canOpenSheetAsTab(id)) {
            controls.openAsTab = () => panels.openSheetAsTab(id);
        }
        if (panels.canParkSheet(id)) {
            controls.park = () => panels.parkSheet(id, { title: this.shownTitle });
        }
        return controls.openAsTab || controls.park ? controls : null;
    }

    /**
     * The B3 stack bar, on the top sheet of a stack of two or more.
     */
    get stackBar() {
        if (!this.isCanvas || !this.stackId) {
            return null;
        }

        const panels = this.resourceContextPanel;
        const sheets = panels.sheets;
        const id = this.stackId;
        if (sheets.length < 2 || sheets[sheets.length - 1].id !== id) {
            return null;
        }

        const previous = sheets[sheets.length - 2];
        return {
            entries: sheets.map((sheet) => ({ ...sheet, isCurrent: sheet.id === id })),
            previous,
            position: sheets.length,
            max: MAX_SHEETS,
            back: panels.closeTopSheet,
            activate: panels.bringToFront,
            close: panels.closeSheets,
            park: sheets.some((sheet) => panels.canParkSheet(sheet.id)) ? panels.parkSheets : null,
            openAsTab: panels.canOpenSheetAsTab(id) ? () => panels.openSheetAsTab(id) : null,
            opensBeside: this.opensBeside,
        };
    }

    /**
     * Where this page's sheet sits in the stack, and what its ↗ and ▁ do:
     * ▁ parks the page (its URL) on the workspace tab and closes the sheet;
     * ↗ moves the page into a tab of its own and leaves this tab on the list,
     * or, in a window, pops it out into a window beside this one (D).
     */
    #createBaseEntry() {
        const component = this;
        return {
            id: `sheet-${guidFor(this)}`,
            get title() {
                return component.sheetTitle ?? null;
            },
            close: () => this.onPressCancel(),
            get park() {
                return typeof component.workspace?.parkPanel === 'function' ? component.parkPage : null;
            },
            get openAsTab() {
                if (canPopOut(getOwner(component))) {
                    return component.popOutPage;
                }
                return typeof component.workspace?.openTab === 'function' ? component.openPageAsTab : null;
            },
        };
    }

    @action parkPage() {
        const url = this.router?.currentURL;
        if (!url) {
            return null;
        }

        const descriptor = this.workspace.parkPanel({ id: `sheet:${url}`, title: this.shownTitle, url });
        this.onPressCancel();
        return descriptor;
    }

    @action openPageAsTab() {
        const url = this.router?.currentURL;
        if (!url) {
            return null;
        }

        const options = { title: this.shownTitle };
        const leaveAt = listUrlOf(this.router);
        if (leaveAt) {
            options.leaveAt = leaveAt;
        }
        return this.workspace.openTab(url, options);
    }

    /** ↗ in a window: the page opens in a window beside this one, and this one goes back to the list. */
    @action popOutPage() {
        const url = this.router?.currentURL;
        if (!url) {
            return null;
        }

        return popOut(getOwner(this), url, { title: this.shownTitle, leaveAt: listUrlOf(this.router), router: this.router });
    }

    /** Whether ↗ pops the sheet out beside the window rather than into a tab. */
    get opensBeside() {
        return this.isCanvas && canPopOut(getOwner(this));
    }

    @action setOverlayContext(overlayContext) {
        this.context = overlayContext;
        contextComponentCallback(this, 'onLoad', ...arguments);
        contextComponentCallback(this, 'onOverlayReady', ...arguments);
    }

    /**
     * The canvas counterpart of `setOverlayContext`: the sheet's API stands in
     * for the overlay context, and the panel's onLoad/onOpen callbacks fire as
     * the sheet mounts.
     */
    @action setSheetContext(sheet) {
        this.context = sheet;
        contextComponentCallback(this, 'onLoad', sheet);
        contextComponentCallback(this, 'onOverlayReady', sheet);
        contextComponentCallback(this, 'onOpen', { resource: this.resource, panel: sheet });
    }

    @action onPressCancel() {
        return contextComponentCallback(this, 'onPressCancel', this.resource);
    }

    @action onOpen() {
        return contextComponentCallback(this, 'onOpen', { resource: this.resource, panel: this.context });
    }

    @action onToggle() {
        return contextComponentCallback(this, 'onToggle', { resource: this.resource, panel: this.context });
    }

    @action onClose() {
        return contextComponentCallback(this, 'onClose', { resource: this.resource, panel: this.context });
    }
}

/**
 * The URL of the list a record page opened from: the parent of the nearest
 * route, from the leaf up, that takes a dynamic segment (the details route),
 * with its query params. Null when there is none.
 *
 * @param {RouterService} router
 * @returns {String|null}
 */
export function listUrlOf(router) {
    let details = router?.currentRoute ?? null;
    while (details && !details.paramNames?.length) {
        details = details.parent;
    }

    const list = details?.parent;
    if (!list) {
        return null;
    }

    try {
        return router.urlFor(list.name, { queryParams: { ...(list.queryParams ?? {}) } });
    } catch (_) {
        return null;
    }
}
