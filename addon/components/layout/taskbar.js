import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { schedule } from '@ember/runloop';
import { guidFor } from '@ember/object/internals';
import { activeLock, hasMethod, isTypingTarget, moveFocus, optionalService } from '../../utils/shell';
import { taskbarState } from '../../utils/taskbar';

/** The record a page's URL is of: `/fleet-ops/order_x1?tab=a` → `order_x1`. Names a page parked before its title was kept. */
function recordInUrl(url) {
    const path = String(url ?? '').split('?')[0];
    return decodeURIComponent(path.split('/').filter(Boolean).pop() ?? '') || null;
}

/**
 * `Layout::Taskbar` — the canvas shell's bottom bar: the workspace switcher,
 * workspace tabs, "+" for a new tab, parked panels, status and the pager.
 * Mount it in `Layout::Canvas`'s `<:chrome>` block.
 *
 * ```hbs
 * <Layout::Canvas>
 *     <:chrome>
 *         <Layout::Taskbar @env="Production" />
 *     </:chrome>
 * </Layout::Canvas>
 * ```
 *
 * Tabs and workspaces come from ember-core's `workspace` service (`workspaces`,
 * `activeWorkspace`, `tabs`, `activeTab`, and `openTab` … `unparkPanel`),
 * looked up as optional. Without it the bar keeps what needs no workspace:
 * parked record panels, status and the pager.
 *
 * Arguments (all optional):
 * - `@version`: the console version for the status readout ("v0.8.3").
 * - `@live` true / false / null, `@env`, `@warnings` [{ text, tone?, title? }],
 *   `@jobs` [{ id, label, progress? }]: the status readouts. Each falls back
 *   to `taskbarState` (`utils/taskbar`), which engines report into.
 * - `@onNewTab()` replaces what "+" does (open ⌘K in new-tab mode).
 * - `@label` the bar's accessible name (default "Taskbar").
 *
 * Tabs: click or Enter/Space focuses a tab, ←/→/Home/End move between tabs,
 * Delete closes one, so do its × and a middle click; dragging reorders.
 * ⌃Tab / ⌃⇧Tab cycle the active tab from anywhere (outside text fields).
 * Tabs that do not fit scroll sideways, and an overflow menu lists the ones
 * out of view.
 *
 * Parked panels: the panels parked on the workspace's tabs (each tab's
 * `parked` list), then record panels parked from the `resource-context-panel`
 * stack that the workspace does not already list. While mounted the taskbar turns on
 * that stack's park button, since parked panels now have somewhere to go.
 */
export default class LayoutTaskbarComponent extends Component {
    @service commandPalette;
    @service resourceContextPanel;
    @service router;

    @tracked hiddenTabIds = [];
    @tracked draggingId = null;
    @tracked dropTarget = null;

    id = guidFor(this);
    scroller = null;
    resizeObserver = null;
    frame = null;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.onDocumentKeydown);
        this.resourceContextPanel.enableParking(true);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('keydown', this.onDocumentKeydown);
        this.teardownScroller();
        this.resourceContextPanel.enableParking(false);
    }

    // ── Workspace ───────────────────────────────────────────────────────

    /** The workspace service; none while the console is locked, which leaves one page at a time and no tabs. */
    get workspace() {
        const owner = getOwner(this);
        return activeLock(owner) ? null : optionalService(owner, 'workspace');
    }

    get hasWorkspace() {
        return Boolean(this.workspace);
    }

    /** Open tabs, in order, without the parked ones (they show as chips). */
    get tabs() {
        return this.workspace?.tabs ?? [];
    }

    get activeTabId() {
        return this.workspace?.activeTab?.id ?? null;
    }

    /** The tab that takes Tab focus: the active one, else the first. */
    get focusableTabId() {
        const tabs = this.tabs;
        const active = this.activeTabId;
        if (tabs.some((tab) => tab.id === active)) {
            return active;
        }
        return tabs.length ? tabs[0].id : null;
    }

    get tabEntries() {
        const { activeTabId, focusableTabId, draggingId, dropTarget } = this;
        return this.tabs.map((tab) => ({
            tab,
            id: tab.id,
            isActive: tab.id === activeTabId,
            isFocusable: tab.id === focusableTabId,
            isDragging: tab.id === draggingId,
            dropSide: dropTarget && dropTarget.id === tab.id && draggingId !== tab.id ? dropTarget.side : null,
        }));
    }

    get tablistId() {
        return `${this.id}-tabs`;
    }

    // ── Parked panels ───────────────────────────────────────────────────

    /**
     * A workspace tab's `parked` lists the panels parked on it. Each one the
     * person parked is a chip; panels the workspace parked itself when they
     * left the tab (`auto`) come back with the tab, so they get none. Parking
     * goes through the panel stack too, so its parked overlays that the
     * workspace already lists are not repeated.
     */
    get parkedChips() {
        if (activeLock(getOwner(this))) {
            return [];
        }

        const chips = [];
        const listed = new Set();

        for (const tab of this.workspace?.tabs ?? []) {
            for (const panel of tab.parked ?? []) {
                listed.add(panel.id);
                if (panel.auto) {
                    continue;
                }
                chips.push({
                    key: `panel:${panel.id}`,
                    label: panel.title || panel.resource?.id || recordInUrl(panel.url) || 'Panel',
                    color: tab.color || null,
                    source: 'workspace',
                    id: panel.id,
                });
            }
        }

        for (const overlay of this.resourceContextPanel.parked) {
            if (listed.has(overlay.id)) {
                continue;
            }
            const resource = overlay.resource ?? overlay.model;
            chips.push({
                key: `panel:${overlay.id}`,
                label: overlay.title || resource?.name || resource?.tracking || resource?.public_id || 'Panel',
                color: overlay.color || null,
                source: 'panel',
                id: overlay.id,
            });
        }

        return chips;
    }

    @action restoreParked(chip) {
        if (chip.source === 'workspace') {
            if (hasMethod(this.workspace, 'unparkPanel')) {
                return this.workspace.unparkPanel(chip.id);
            }
            return;
        }
        return this.resourceContextPanel.unpark(chip.id);
    }

    // ── Status ──────────────────────────────────────────────────────────

    get live() {
        return this.args.live !== undefined ? this.args.live : taskbarState.live;
    }

    get env() {
        return this.args.env !== undefined ? this.args.env : taskbarState.env;
    }

    get warnings() {
        return this.args.warnings ?? taskbarState.warnings;
    }

    get jobs() {
        return this.args.jobs ?? taskbarState.jobs;
    }

    // ── Tab actions ─────────────────────────────────────────────────────

    /** Focuses a tab; the active one only when it is minimized, which restores its window. */
    @action activateTab(tab) {
        if (tab.id === this.activeTabId && tab.window?.minimized !== true) {
            return;
        }
        if (hasMethod(this.workspace, 'focusTab')) {
            return this.workspace.focusTab(tab.id);
        }
    }

    @action closeTab(tab) {
        if (tab.pinned || !hasMethod(this.workspace, 'closeTab')) {
            return;
        }
        const tabs = this.tabs;
        // Focus on the tab or its × (a click focuses the button).
        const hadFocus = this.tabElement(tab.id).closest('.fb-taskbar-tab').contains(document.activeElement);
        const index = tabs.findIndex((candidate) => candidate.id === tab.id);
        const result = this.workspace.closeTab(tab.id);
        if (hadFocus) {
            // Keep the keyboard in the strip: focus the neighbour once the tab is gone.
            const neighbour = tabs[index + 1] ?? tabs[index - 1];
            schedule('afterRender', this, this.focusTabElement, neighbour?.id);
        }
        return result;
    }

    @action newTab() {
        if (typeof this.args.onNewTab === 'function') {
            return this.args.onNewTab();
        }
        return this.commandPalette.openInNewTab();
    }

    @action onTabKeydown(tab, event) {
        const steps = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity };
        if (event.key in steps) {
            event.preventDefault();
            const focused = moveFocus(this.tabElements(), steps[event.key]);
            focused.closest('.fb-taskbar-tab').scrollIntoView({ block: 'nearest', inline: 'nearest' });
            return;
        }

        switch (event.key) {
            case 'Enter':
            case ' ':
                event.preventDefault();
                return this.activateTab(tab);
            case 'Delete':
            case 'Backspace':
                event.preventDefault();
                return this.closeTab(tab);
        }
    }

    /** ⌃Tab / ⌃⇧Tab: cycle the active tab. */
    @action onDocumentKeydown(event) {
        if (event.key !== 'Tab' || !event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) {
            return;
        }
        const workspace = this.workspace;
        const method = event.shiftKey ? 'focusPrev' : 'focusNext';
        if (!hasMethod(workspace, method) || this.tabs.length < 2) {
            return;
        }
        event.preventDefault();
        const keepFocus = this.element?.contains(document.activeElement);
        workspace[method]();
        schedule('afterRender', this, this.revealActiveTab, keepFocus);
    }

    // ── Drag to reorder ─────────────────────────────────────────────────

    @action dragStart(tab, event) {
        if (tab.pinned) {
            event.preventDefault();
            return;
        }
        this.draggingId = tab.id;
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', tab.id);
        }
    }

    @action dragOver(tab, event) {
        if (this.draggingId === null) {
            return;
        }
        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'move';
        }
        const rect = event.currentTarget.getBoundingClientRect();
        const side = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
        if (this.dropTarget?.id !== tab.id || this.dropTarget?.side !== side) {
            this.dropTarget = { id: tab.id, side };
        }
    }

    @action drop(tab, event) {
        event.preventDefault();
        const draggingId = this.draggingId;
        const side = this.dropTarget?.id === tab.id ? this.dropTarget.side : 'before';
        this.dragEnd();
        if (draggingId === null || draggingId === tab.id || !hasMethod(this.workspace, 'moveTab')) {
            return;
        }

        // The index the dragged tab ends up at in `workspace.tabs`.
        const order = this.workspace.tabs.map((candidate) => candidate.id).filter((id) => id !== draggingId);
        const index = order.indexOf(tab.id) + (side === 'after' ? 1 : 0);
        return this.workspace.moveTab(draggingId, index);
    }

    @action dragEnd() {
        this.draggingId = null;
        this.dropTarget = null;
    }

    // ── Overflow ────────────────────────────────────────────────────────

    get overflowItems() {
        const hidden = this.hiddenTabIds;
        return this.tabs.filter((tab) => hidden.includes(tab.id)).map((tab) => ({ label: tab.title || 'Untitled', id: tab.id, checked: tab.id === this.activeTabId }));
    }

    get hasOverflow() {
        return this.hiddenTabIds.length > 0;
    }

    @action selectOverflow(item) {
        this.activateTab(this.tabs.find((candidate) => candidate.id === item.id));
        schedule('afterRender', this, this.focusTabElement, item.id);
    }

    @action registerElement(element) {
        this.element = element;
    }

    @action setupScroller(element) {
        this.scroller = element;
        element.addEventListener('scroll', this.measure, { passive: true });
        // Measure on the next frame, not inside the observer: showing or hiding the overflow
        // button resizes the strip, which would loop the observer.
        this.resizeObserver = new ResizeObserver(() => {
            cancelAnimationFrame(this.frame);
            this.frame = requestAnimationFrame(this.measure);
        });
        this.resizeObserver.observe(element);
        schedule('afterRender', this, this.revealActiveTab, false);
    }

    teardownScroller() {
        // No scroller without a workspace: the strip is not rendered.
        if (this.scroller) {
            this.scroller.removeEventListener('scroll', this.measure);
            this.resizeObserver.disconnect();
            cancelAnimationFrame(this.frame);
        }
    }

    /** Runs after the tabs or the active tab change. */
    @action tabsChanged() {
        schedule('afterRender', this, this.revealActiveTab, false);
    }

    /** Records which tabs are scrolled out of view, for the overflow menu. */
    @action measure() {
        const bounds = this.scroller.getBoundingClientRect();
        const hidden = this.tabElements()
            .map((element) => element.closest('.fb-taskbar-tab'))
            .filter((element) => {
                const rect = element.getBoundingClientRect();
                return rect.left < bounds.left - 1 || rect.right > bounds.right + 1;
            })
            .map((element) => element.dataset.tabId);

        if (hidden.join('\n') !== this.hiddenTabIds.join('\n')) {
            this.hiddenTabIds = hidden;
        }
    }

    revealActiveTab(focus) {
        if (this.isDestroying) {
            return;
        }
        const element = this.tabElement(this.activeTabId);
        if (element) {
            // The whole tab, close button included.
            element.closest('.fb-taskbar-tab').scrollIntoView({ block: 'nearest', inline: 'nearest' });
            if (focus) {
                element.focus();
            }
        }
        this.measure();
    }

    focusTabElement(id) {
        this.tabElement(id)?.focus();
    }

    tabElements() {
        return [...this.scroller.querySelectorAll('[role="tab"]')];
    }

    tabElement(id) {
        return this.tabElements().find((element) => element.closest('.fb-taskbar-tab').dataset.tabId === id) ?? null;
    }
}
