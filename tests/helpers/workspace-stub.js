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
 * `deleteWorkspace`, `parkPanel`, `unparkPanel`. Every call is recorded in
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
    @tracked tabs = WORKSPACE_TABS.map((tab) => ({ ...tab, pinned: false, parked: false }));
    @tracked activeTabId = 'orders-map';
    calls = [];
    nextId = 1;

    get activeWorkspace() {
        return this.workspaces.find((workspace) => workspace.id === this.activeWorkspaceId) ?? null;
    }

    get activeTab() {
        return this.tabs.find((tab) => tab.id === this.activeTabId) ?? null;
    }

    get openTabs() {
        return this.tabs.filter((tab) => !tab.parked);
    }

    openTab(tab) {
        this.calls.push(['openTab', tab]);
        const opened = { id: `new-${this.nextId++}`, pinned: false, parked: false, status: null, badge: null, ...tab };
        this.tabs = [...this.tabs, opened];
        this.activeTabId = opened.id;
        return opened;
    }

    closeTab(id) {
        this.calls.push(['closeTab', id]);
        const open = this.openTabs;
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
        const open = this.openTabs;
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

    parkPanel(id) {
        this.calls.push(['parkPanel', id]);
        this.tabs = this.tabs.map((tab) => (tab.id === id ? { ...tab, parked: true } : tab));
    }

    unparkPanel(id) {
        this.calls.push(['unparkPanel', id]);
        this.tabs = this.tabs.map((tab) => (tab.id === id ? { ...tab, parked: false } : tab));
        this.activeTabId = id;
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
