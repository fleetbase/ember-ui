import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { next, scheduleOnce } from '@ember/runloop';

/**
 * Tabs are keyed by `id`, but route-backed tabs are commonly declared with only a
 * `route` (and yielded/menu tabs with a `key`). Overflow bookkeeping compares these
 * identities, so a missing `id` must fall back to the next stable identifier rather
 * than collapsing every tab onto `undefined`.
 */
function tabIdentity(tab) {
    return tab?.id ?? tab?.route ?? tab?.key ?? null;
}

/**
 * A detail sheet on the canvas (B2) lists its sections in a left rail instead of a
 * row of tabs, once the sheet is wide enough to give the rail its 200px and still
 * leave the content a usable column. Narrower sheets keep the tab row.
 */
export const SHEET_RAIL_MIN_WIDTH = 600;
const SHEET_BODY_CLASS = 'resource-panel-sheet-body';

function hasBadge(badge) {
    return typeof badge === 'string' ? badge.length > 0 : !!(badge && badge > 0);
}

function badgeText(badge) {
    return typeof badge === 'string' ? badge : badge > 99 ? '99+' : String(badge || '');
}

export default class TabNavigationComponent extends Component {
    @service universe;
    /* istanbul ignore next -- the constructor assigns this before anything reads it */
    @tracked _activeTabId = null;
    @tracked visibleTabIds = null;
    @tracked overflowTabIds = [];
    @tracked autoOrientation = 'horizontal';

    _tabListElement = null;
    _tabActionsElement = null;
    _tabMeasurerElement = null;
    _resizeObserver = null;
    _sheetObserver = null;
    _isRecalculating = false;

    constructor(owner, args) {
        super(owner, args);
        this._activeTabId = args.activeTabId || tabIdentity(args.tabs?.[0]);
        next(() => {
            if (typeof this.args.contextApi === 'function') {
                this.args.contextApi(this.context);
            }
        });
    }

    context = {
        selectTabById: this.selectTabById.bind(this),
    };

    willDestroy() {
        super.willDestroy(...arguments);
        this.teardownResizeObserver();
        this.teardownSheetObserver();
    }

    get activeTab() {
        if (!this.args.tabs) return null;
        return this.args.tabs.find((tab) => tabIdentity(tab) === this._activeTabId) || null;
    }

    get style() {
        return this.args.style || 'github';
    }

    get size() {
        return this.args.size || 'md';
    }

    /**
     * `@orientation` (`horizontal` | `vertical`) wins. Without it the navigation is a
     * row of tabs, except as the body of a canvas sheet wide enough for a rail.
     */
    get orientation() {
        return this.args.orientation ?? this.autoOrientation;
    }

    get isVertical() {
        return this.orientation === 'vertical';
    }

    // Enhanced tabs with computed active/disabled states for template
    get enhancedTabs() {
        if (!this.args.tabs) return [];

        let previousGroup = null;
        return this.args.tabs.map((tab) => {
            const id = tabIdentity(tab);
            const group = tab.group ?? null;
            const groupHeading = group && group !== previousGroup ? group : null;
            previousGroup = group;
            const enhanced = {
                ...tab,
                id,
                isActive: id === this._activeTabId,
                isDisabled: !!tab.disabled,
                hasIcon: !!tab.icon,
                hasBadge: hasBadge(tab.badge),
                isClosable: !!(tab.closable && this.args.onClose),
                badgeText: badgeText(tab.badge),
                groupHeading,
            };

            if (tab._isMenuItem) {
                enhanced.model = tab.slug;
                if (tab.view) {
                    enhanced.query = { view: tab.view };
                }
            }

            return enhanced;
        });
    }

    get visibleTabs() {
        const tabs = this.enhancedTabs;
        if (!this.visibleTabIds) return tabs;

        const visibleIds = new Set(this.visibleTabIds);
        return tabs.filter((tab) => visibleIds.has(tab.id));
    }

    get overflowTabs() {
        const overflowIds = new Set(this.overflowTabIds);
        return this.enhancedTabs.filter((tab) => overflowIds.has(tab.id));
    }

    get hasOverflow() {
        return this.overflowTabs.length > 0;
    }

    get moreTabIsActive() {
        return this.overflowTabs.some((tab) => tab.isActive);
    }

    @action selectTab(tab) {
        if (tab.disabled) return;

        this._activeTabId = tab.id;
        if (this.args.onTabChange) {
            this.args.onTabChange(tab);
        }
        scheduleOnce('afterRender', this, this.recalculateOverflow);
    }

    selectTabById(tabId) {
        const tab = this.enhancedTabs.find((t) => t.id === tabId);
        if (!tab) return;
        this.selectTab(tab);
    }

    @action closeTab(tab, event) {
        // The close button sits inside the tab button, and `{{on}}` supports only
        // capture/once/passive — the old `stopPropagation=true` was silently ignored, so
        // closing a tab also selected the tab being removed.
        event?.stopPropagation();

        /* istanbul ignore else -- the close control is only rendered when @onClose is supplied (tab-navigation.hbs gates every .tab-close on it), so closeTab cannot run without one */
        if (this.args.onClose) {
            this.args.onClose(tab);
        }
        scheduleOnce('afterRender', this, this.recalculateOverflow);
    }

    /**
     * Sitting directly in a resource panel's sheet body means this navigation is the
     * sheet's section list: watch the sheet's width and switch to the rail when it fits.
     */
    @action registerRoot(element) {
        if (!element.parentElement?.classList.contains(SHEET_BODY_CLASS)) return;

        this.updateAutoOrientation(element);
        /* istanbul ignore if -- ResizeObserver exists in every browser this suite runs in; the guard is for FastBoot/SSR */
        if (typeof ResizeObserver === 'undefined') return;

        // Switching orientation re-lays the element out, so it waits for the next turn
        // rather than resizing inside the observer's own callback (a ResizeObserver loop).
        this._sheetObserver = new ResizeObserver(() => next(this, this.updateAutoOrientation, element));
        this._sheetObserver.observe(element);
    }

    updateAutoOrientation(element) {
        /* istanbul ignore if -- a resize queued in the same turn the sheet closes; the observer is gone by then, so it cannot be staged */
        if (this.isDestroying || this.isDestroyed) return;

        const orientation = element.clientWidth >= SHEET_RAIL_MIN_WIDTH ? 'vertical' : 'horizontal';
        if (orientation === this.autoOrientation) return;

        this.autoOrientation = orientation;
        scheduleOnce('afterRender', this, this.recalculateOverflow);
    }

    teardownSheetObserver() {
        this._sheetObserver?.disconnect();
        this._sheetObserver = null;
    }

    @action registerTabList(element) {
        this._tabListElement = element;
        this.setupResizeObserver(element);
        scheduleOnce('afterRender', this, this.recalculateOverflow);
    }

    @action registerTabActions(element) {
        this._tabActionsElement = element;
        scheduleOnce('afterRender', this, this.recalculateOverflow);
    }

    @action registerTabMeasurer(element) {
        this._tabMeasurerElement = element;
        scheduleOnce('afterRender', this, this.recalculateOverflow);
    }

    @action tabsDidChange() {
        scheduleOnce('afterRender', this, this.recalculateOverflow);
    }

    @action argsDidChange() {
        const tabs = this.args.tabs ?? [];
        const hasControlledActiveTab = this.args.activeTabId !== undefined;
        const currentActiveTabExists = tabs.some((tab) => tabIdentity(tab) === this._activeTabId);
        const nextActiveTabId = hasControlledActiveTab ? this.args.activeTabId : currentActiveTabExists ? this._activeTabId : tabIdentity(tabs[0]);

        if (nextActiveTabId !== this._activeTabId) {
            this._activeTabId = nextActiveTabId;
        }
        scheduleOnce('afterRender', this, this.recalculateOverflow);
    }

    setupResizeObserver(element) {
        /* istanbul ignore if -- ResizeObserver exists in every browser this suite runs in; the guard is for FastBoot/SSR */
        if (typeof ResizeObserver === 'undefined') return;

        this.teardownResizeObserver();
        this._resizeObserver = new ResizeObserver(() => {
            if (this._isRecalculating) return;
            scheduleOnce('afterRender', this, this.recalculateOverflow);
        });
        this._resizeObserver.observe(element);
    }

    teardownResizeObserver() {
        if (this._resizeObserver) {
            this._resizeObserver.disconnect();
            this._resizeObserver = null;
        }
    }

    recalculateOverflow() {
        if (!this.args.tabs || !this._tabListElement || !this._tabMeasurerElement) return;

        const tabs = this.enhancedTabs;
        if (tabs.length === 0) {
            this.setOverflowState([], []);
            return;
        }

        // A rail scrolls; it never folds sections into a "more" menu.
        if (this.isVertical) {
            this.setOverflowState(
                tabs.map((tab) => tab.id),
                []
            );
            return;
        }

        const availableWidth = this.getAvailableTabWidth();
        const measuredTabs = Array.from(this._tabMeasurerElement.querySelectorAll('[data-tab-navigation-measure-item]'));

        if (availableWidth <= 0 || measuredTabs.length !== tabs.length) {
            this.setOverflowState(
                tabs.map((tab) => tab.id),
                []
            );
            return;
        }

        const tabWidths = measuredTabs.map((element) => element.offsetWidth);
        const totalTabWidth = tabWidths.reduce((sum, width) => sum + width, 0);

        if (totalTabWidth <= availableWidth) {
            this.setOverflowState(
                tabs.map((tab) => tab.id),
                []
            );
            return;
        }

        const moreButton = this._tabMeasurerElement.querySelector('[data-tab-navigation-measure-more]');
        /* istanbul ignore next -- the measurer always renders its own more-trigger, and that
           trigger holds an icon, so it never measures as missing or as zero */
        const moreButtonWidth = moreButton?.offsetWidth || 44;
        const constrainedWidth = Math.max(0, availableWidth - moreButtonWidth);
        let usedWidth = 0;
        let cutoff = 0;

        for (let index = 0; index < tabs.length; index++) {
            /* istanbul ignore next -- the guard above proves measuredTabs.length === tabs.length,
               so index is always in range, and every measured tab is a padded .tab-item */
            const width = tabWidths[index] || 0;
            if (cutoff > 0 && usedWidth + width > constrainedWidth) break;
            if (cutoff === 0 && width > constrainedWidth) {
                cutoff = 1;
                break;
            }
            usedWidth += width;
            cutoff = index + 1;
        }

        cutoff = Math.max(1, Math.min(cutoff, tabs.length));

        const visibleTabs = tabs.slice(0, cutoff);
        let overflowTabs = tabs.slice(cutoff);
        const activeOverflowTab = overflowTabs.find((tab) => tab.isActive);

        if (activeOverflowTab && visibleTabs.length > 0) {
            let swapIndex = -1;
            for (let index = visibleTabs.length - 1; index >= 0; index--) {
                /* istanbul ignore else -- reaching here means the active tab is in the overflow
                   list, and only one tab can be active, so no visible tab is */
                if (!visibleTabs[index].isActive) {
                    swapIndex = index;
                    break;
                }
            }
            /* istanbul ignore else -- see above: the loop above always finds a candidate on its
               first pass, so swapIndex is never left at -1 */
            if (swapIndex > -1) {
                const swappedTab = visibleTabs[swapIndex];
                visibleTabs[swapIndex] = activeOverflowTab;
                overflowTabs = overflowTabs.filter((tab) => tab.id !== activeOverflowTab.id);
                overflowTabs.push(swappedTab);
                overflowTabs.sort((a, b) => tabs.findIndex((tab) => tab.id === a.id) - tabs.findIndex((tab) => tab.id === b.id));
            }
        }

        this.setOverflowState(
            visibleTabs.map((tab) => tab.id),
            overflowTabs.map((tab) => tab.id)
        );
    }

    getAvailableTabWidth() {
        const tabListWidth = this._tabListElement?.clientWidth || 0;
        const actionsWidth = this._tabActionsElement?.offsetWidth || 0;
        const titleWidth = this._tabListElement?.querySelector('[data-tab-navigation-title]')?.offsetWidth || 0;
        const addButtonWidth = this._tabListElement?.querySelector('[data-tab-navigation-add]')?.offsetWidth || 0;
        return tabListWidth - actionsWidth - titleWidth - addButtonWidth;
    }

    setOverflowState(visibleTabIds, overflowTabIds) {
        const nextVisible = visibleTabIds.join(',');
        const nextOverflow = overflowTabIds.join(',');
        const currentVisible = (this.visibleTabIds || []).join(',');
        const currentOverflow = this.overflowTabIds.join(',');

        if (nextVisible === currentVisible && nextOverflow === currentOverflow) return;

        this._isRecalculating = true;
        this.visibleTabIds = visibleTabIds;
        this.overflowTabIds = overflowTabIds;
        next(() => {
            this._isRecalculating = false;
        });
    }

    /**
     * A rail is walked with up/down, a row with left/right; the other axis is ignored
     * so it can still scroll the page.
     */
    logicalKey(key) {
        const [backKey, forwardKey] = this.isVertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
        if (key === backKey) return 'previous';
        if (key === forwardKey) return 'next';
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return null;
        return key;
    }

    @action handleKeyDown(tab, event) {
        const key = this.logicalKey(event.key);
        const currentIndex = this.args.tabs.findIndex((t) => tabIdentity(t) === tabIdentity(tab));

        let targetIndex = currentIndex;

        switch (key) {
            case 'previous':
                event.preventDefault();
                targetIndex = currentIndex > 0 ? currentIndex - 1 : this.args.tabs.length - 1;
                break;
            case 'next':
                event.preventDefault();
                targetIndex = currentIndex < this.args.tabs.length - 1 ? currentIndex + 1 : 0;
                break;
            case 'Home':
                event.preventDefault();
                targetIndex = 0;
                break;
            case 'End':
                event.preventDefault();
                targetIndex = this.args.tabs.length - 1;
                break;
            case 'Enter':
            case ' ':
                event.preventDefault();
                this.selectTab(tab);
                return;
            default:
                return;
        }

        const targetTab = this.args.tabs[targetIndex];
        if (targetTab && !targetTab.disabled) {
            // Focus the target tab
            const targetElement = document.querySelector(`[data-tab-id="${tabIdentity(targetTab)}"]`);
            if (targetElement) {
                targetElement.focus();
            }
        }
    }
}
