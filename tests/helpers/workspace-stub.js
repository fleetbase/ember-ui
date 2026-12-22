import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';

/**
 * ember-core's `workspace` service, as the taskbar reads it. ember-core is
 * building the real one alongside the taskbar and ember-ui depends on the
 * published ember-core, so the tests register this stub (and test the
 * fallbacks by leaving it out, or by registering a reduced one).
 *
 * Contract: tracked `workspaces`, `activeWorkspace`, `tabs`, `activeTab`;
 * `openTab`, `closeTab`, `focusTab`, `moveTab`, `pinTab`, `focusNext`,
 * `focusPrev`, `switchWorkspace`, `createWorkspace`, `renameWorkspace`,
 * `deleteWorkspace`, `parkPanel`, `unparkPanel`, and the split view's
 * `openSplit`, `updateSplit`, `closeSplit`, `swapSplit`, `openSplitAsTab`, and the windows'
 * `minimizeTab` and `snapTab`, and `openRecordWindow` and `dockRecordWindow` (D). Every call is recorded in
 * `calls` as `[method, ...args]`.
 */
export const WORKSPACE_TABS = [
    { id: 'orders-map', title: 'Orders · Map', route: 'console.fleet-ops.operations.orders.index', module: 'fleet-ops', color: '#3b82f6', badge: 14, status: null },
    { id: 'order', title: 'FLE9883231951SG', route: 'console.fleet-ops.operations.orders.index.details', module: 'fleet-ops', color: '#3b82f6', badge: null, status: 'live' },
    { id: 'scheduler', title: 'Scheduler', route: 'console.fleet-ops.operations.scheduler', module: 'fleet-ops', color: '#3b82f6', badge: 3, status: null },
    { id: 'invoices', title: 'Ledger · Invoices', route: 'console.ledger.invoices', module: 'ledger', color: '#16a34a', badge: '2 overdue', status: 'warn' },
];

export const WORKSPACES = [
    { id: 'morning', name: 'Morning dispatch' },
    { id: 'night', name: 'Night shift' },
];

export class WorkspaceStub extends Service {
    @tracked workspaces = WORKSPACES.map((workspace) => ({ ...workspace }));
    @tracked activeWorkspaceId = 'morning';
    @tracked tabs = WORKSPACE_TABS.map((tab) => ({ ...tab, pinned: false, parked: [] }));
    @tracked activeTabId = 'orders-map';
    calls = [];
    nextId = 1;

    get activeWorkspace() {
        return this.workspaces.find((workspace) => workspace.id === this.activeWorkspaceId) ?? null;
    }

    get activeTab() {
        return this.tabs.find((tab) => tab.id === this.activeTabId) ?? null;
    }

    /** ember-core's signature: a route name or URL, then `{ models, query, title, background, leaveAt }`. */
    openTab(route, options = {}) {
        this.calls.push(['openTab', route, options]);
        const opened = { id: `new-${this.nextId++}`, pinned: false, parked: [], status: null, badge: null, route, title: options.title ?? route };
        this.tabs = [...this.tabs, opened];
        this.activeTabId = opened.id;
        return opened;
    }

    closeTab(id) {
        this.calls.push(['closeTab', id]);
        const open = this.tabs;
        const index = open.findIndex((tab) => tab.id === id);
        this.tabs = this.tabs.filter((tab) => tab.id !== id);
        if (this.activeTabId === id) {
            const next = open[index + 1] ?? open[index - 1];
            this.activeTabId = next ? next.id : null;
        }
    }

    focusTab(id) {
        this.calls.push(['focusTab', id]);
        this.activeTabId = id;
        this.#setWindow(id, { minimized: false });
    }

    minimizeTab(id) {
        this.calls.push(['minimizeTab', id]);
        this.#setWindow(id, { minimized: true });
    }

    snapTab(id, zone) {
        this.calls.push(['snapTab', id, zone]);
        this.#setWindow(id, { zone, minimized: false });
    }

    #setWindow(id, changes) {
        this.tabs = this.tabs.map((tab) => (tab.id === id ? { ...tab, window: { zone: null, minimized: false, ...tab.window, ...changes } } : tab));
    }

    moveTab(id, index) {
        this.calls.push(['moveTab', id, index]);
        const tab = this.tabs.find((candidate) => candidate.id === id);
        const rest = this.tabs.filter((candidate) => candidate.id !== id);
        rest.splice(index, 0, tab);
        this.tabs = rest;
    }

    pinTab(id, pinned = true) {
        this.calls.push(['pinTab', id, pinned]);
        this.tabs = this.tabs.map((tab) => (tab.id === id ? { ...tab, pinned } : tab));
    }

    focusNext() {
        this.calls.push(['focusNext']);
        this.step(1);
    }

    focusPrev() {
        this.calls.push(['focusPrev']);
        this.step(-1);
    }

    step(by) {
        const open = this.tabs;
        const index = open.findIndex((tab) => tab.id === this.activeTabId);
        this.activeTabId = open[(index + by + open.length) % open.length].id;
    }

    switchWorkspace(id) {
        this.calls.push(['switchWorkspace', id]);
        this.activeWorkspaceId = id;
    }

    createWorkspace(name) {
        this.calls.push(['createWorkspace', name]);
        const workspace = { id: `ws-${this.nextId++}`, name };
        this.workspaces = [...this.workspaces, workspace];
        this.activeWorkspaceId = workspace.id;
        return workspace;
    }

    renameWorkspace(id, name) {
        this.calls.push(['renameWorkspace', id, name]);
        this.workspaces = this.workspaces.map((workspace) => (workspace.id === id ? { ...workspace, name } : workspace));
    }

    deleteWorkspace(id) {
        this.calls.push(['deleteWorkspace', id]);
        this.workspaces = this.workspaces.filter((workspace) => workspace.id !== id);
        this.activeWorkspaceId = this.workspaces[0].id;
    }

    /** Shows `url` beside the active tab's page (C2), as ember-core does. */
    openSplit(url, { title, ratio } = {}) {
        this.calls.push(['openSplit', url, { title }]);
        const split = { url, title: title ?? null, ratio: ratio ?? this.activeTab?.split?.ratio ?? 0.6, focus: 'split' };
        this.setSplit(split);
        return split;
    }

    updateSplit(changes = {}) {
        this.calls.push(['updateSplit', changes]);
        const split = this.activeTab?.split;
        if (!split) return null;
        const next = { ...split, ...changes };
        this.setSplit(next);
        return next;
    }

    closeSplit() {
        this.calls.push(['closeSplit']);
        const had = Boolean(this.activeTab?.split);
        this.setSplit(null);
        return had;
    }

    swapSplit() {
        this.calls.push(['swapSplit']);
        return this.activeTab?.split ?? null;
    }

    openSplitAsTab() {
        this.calls.push(['openSplitAsTab']);
        return null;
    }

    /** A record popped out into a window of its own (D), as ember-core does. */
    openRecordWindow(url, options = {}) {
        this.calls.push(['openRecordWindow', url, options]);
        return this.openTab(url, options);
    }

    dockRecordWindow(id) {
        this.calls.push(['dockRecordWindow', id]);
        return true;
    }

    /** Marks the active tab a record window, as `openRecordWindow` would. */
    makeRecordWindow() {
        this.#setWindow(this.activeTabId, { record: true });
    }

    setSplit(split) {
        this.tabs = this.tabs.map((tab) => (tab.id === this.activeTabId ? { ...tab, split } : tab));
    }

    /** Parks a panel (`{ id, title, ... }`) on the active tab, as ember-core does. */
    parkPanel(panel) {
        this.calls.push(['parkPanel', panel.id]);
        this.tabs = this.tabs.map((tab) => (tab.id === this.activeTabId ? { ...tab, parked: [...tab.parked, panel] } : tab));
        return panel;
    }

    /** Brings a parked panel back, focusing the tab it was parked on. */
    unparkPanel(id) {
        this.calls.push(['unparkPanel', id]);
        const owner = this.tabs.find((tab) => tab.parked.some((panel) => panel.id === id));
        if (!owner) {
            return null;
        }
        this.activeTabId = owner.id;
        this.tabs = this.tabs.map((tab) => (tab === owner ? { ...tab, parked: tab.parked.filter((panel) => panel.id !== id) } : tab));
        return owner;
    }
}

/**
 * Registers `WorkspaceStub` (or `stub`, a subclass or a reduced class) as
 * `service:workspace` and exposes it as `this.workspace`.
 */
export function setupWorkspaceStub(hooks, stub = WorkspaceStub) {
    hooks.beforeEach(function () {
        this.owner.register('service:workspace', stub);
        this.workspace = this.owner.lookup('service:workspace');
    });
}
