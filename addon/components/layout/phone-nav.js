import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { activateItem, activeLock, dockEntry, filterGroups, hasMethod, isOpenUnderLock, isRouteActive, modulePages, optionalService } from '../../utils/shell';
import { currentSettings, settingsHeading, settingsPageGroups } from '../../utils/settings-page';

/** The account page: the "Me" tab is current there, and opens it in a shell without the account menu. */
export const ACCOUNT_ROUTE = 'console.account';

const CHAT_TRIGGER = '.chat-tray-panel-trigger';
const ACCOUNT_TRIGGER = '.fb-top-bar-account-trigger';

/**
 * `Layout::PhoneNav` — the canvas shell on a phone (M1).
 *
 * The dock, taskbar and top bar give way to a tab bar along the bottom:
 *
 * - the current module, which opens the "Go to" sheet: a search field, the
 *   modules as a grid, then the chosen module's pages;
 * - Search, the command palette;
 * - Tabs, the workspace's tabs as cards (the same workspace as on a desktop);
 * - Chat, the chat inbox, with its unread count;
 * - Me, the top bar's account menu as a sheet: the organizations, language, theme and
 *   signing out, with a row for the organization menu.
 *
 * On a settings page the title in the context bar opens the settings sheet: the
 * pages the dock's settings rail lists on a wider window, with their search.
 *
 * It renders on every canvas; the stylesheet shows it only on a phone.
 * Modules come from ember-core's `dock` service, else `universe.headerMenuItems`;
 * `@items` overrides both. Tabs come from the `workspace` service.
 */
export default class LayoutPhoneNavComponent extends Component {
    @service router;
    @service universe;
    @service commandPalette;
    @service settingsDraft;

    /** The open sheet: `goto`, `settings`, `tabs` or null. */
    @tracked sheet = null;
    // Read only in the sheets with a search, whose open actions set it (and openGoto both) first, so neither
    // tracked initializer (run on first read) ever runs.
    /* istanbul ignore next */
    @tracked query = '';
    /** The module whose pages the "Go to" sheet lists; the current one until another is chosen. */
    /* istanbul ignore next */
    @tracked browsingId = null;

    /** The top bar panel that was open when a tab was pressed (see `noteOpenPanel`). */
    panelOpenOnPress = null;

    constructor() {
        super(...arguments);
        this.router.on('routeDidChange', this, this.onRouteChange);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this.router.off('routeDidChange', this, this.onRouteChange);
    }

    /** The settings sheet belongs to the page it was opened on: the phone's back button closes it. */
    onRouteChange() {
        if (this.sheet === 'settings') {
            this.closeSheet();
        }
    }

    get dock() {
        return optionalService(getOwner(this), 'dock');
    }

    get workspace() {
        return optionalService(getOwner(this), 'workspace');
    }

    get abilities() {
        return optionalService(getOwner(this), 'abilities');
    }

    /** The console lock while it is on: only the pages it leaves open can be opened. */
    get lock() {
        return activeLock(getOwner(this));
    }

    get entries() {
        const { lock } = this;
        const items = this.args.items || (this.dock && this.dock.items) || this.universe.headerMenuItems.filter((item) => !item._isShortcut);
        return items.map((item, index) => {
            const entry = dockEntry(item, index);
            entry.isActive = isRouteActive(this.router, entry.route);
            entry.isShut = !isOpenUnderLock(lock, item);
            return entry;
        });
    }

    get activeEntry() {
        return this.entries.find((entry) => entry.isActive) || null;
    }

    get browsingEntry() {
        const entries = this.entries.filter((entry) => !entry.isShut);
        return entries.find((entry) => entry.id === this.browsingId) || entries.find((entry) => entry.isActive) || entries[0] || null;
    }

    get moduleCards() {
        const browsing = this.browsingEntry;
        const needle = this.query.trim().toLowerCase();
        return this.entries
            .filter((entry) => !needle || String(entry.title).toLowerCase().includes(needle) || entry.id === browsing?.id)
            .map((entry) => ({ entry, isCurrent: entry.id === browsing?.id }));
    }

    /** Rendered only while there is a module to browse. */
    get pageGroups() {
        const { lock } = this;
        return filterGroups(modulePages(this.universe, this.browsingEntry.id, this.abilities), this.query).map((group) => ({
            title: group.title,
            pages: group.items
                .filter((item) => isOpenUnderLock(lock, item))
                .map((item) => ({ item, title: item.title, badge: item.badge ?? null, isCurrent: isRouteActive(this.router, item.route) })),
        }));
    }

    /** The settings the current page is in (`{entry, pages}`), or null. */
    get settings() {
        return currentSettings(this.universe, this.router, this.activeEntry, this.abilities);
    }

    get settingsTitle() {
        return settingsHeading(this.settings.entry);
    }

    get settingsGroups() {
        return settingsPageGroups(this.settings.pages, { query: this.query, router: this.router, drafts: this.settingsDraft });
    }

    get isSettingsOpen() {
        return this.sheet === 'settings' && this.settings !== null;
    }

    get tabs() {
        const activeId = this.workspace?.activeTab?.id ?? null;
        return (this.workspace?.tabs ?? []).map((tab) => ({
            tab,
            id: tab.id,
            title: tab.title || 'Untitled',
            isActive: tab.id === activeId,
            isLive: tab.status === 'live',
            isWarn: tab.status === 'warn',
            canClose: !tab.pinned && hasMethod(this.workspace, 'closeTab'),
        }));
    }

    get workspaceName() {
        return this.workspace?.activeWorkspace?.name || null;
    }

    get moduleLabel() {
        return this.activeEntry?.title || 'Apps';
    }

    get isAccount() {
        return isRouteActive(this.router, ACCOUNT_ROUTE);
    }

    /** The module tab is current with its sheet open, or with no sheet open anywhere but the account. */
    get isModuleCurrent() {
        return this.sheet === 'goto' || (!this.sheet && !this.isAccount);
    }

    get isAccountCurrent() {
        return !this.sheet && this.isAccount;
    }

    @action openGoto() {
        this.query = '';
        this.browsingId = null;
        this.sheet = this.sheet === 'goto' ? null : 'goto';
    }

    @action openSettings() {
        this.query = '';
        this.sheet = this.sheet === 'settings' ? null : 'settings';
    }

    @action openTabs() {
        this.sheet = this.sheet === 'tabs' ? null : 'tabs';
    }

    @action closeSheet() {
        this.sheet = null;
    }

    @action onSheetKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            this.closeSheet();
        }
    }

    @action search() {
        this.closeSheet();
        this.commandPalette.open();
    }

    /**
     * The top bar's panels close on a press outside them, which a press on a tab is. Its click
     * comes after, so the press notes the panel that was open: the tab then closes it, instead
     * of opening it again.
     */
    @action noteOpenPanel() {
        this.panelOpenOnPress = [CHAT_TRIGGER, ACCOUNT_TRIGGER].find((selector) => document.querySelector(selector)?.getAttribute('aria-expanded') === 'true') ?? null;
    }

    /** Opens a top bar panel through its own trigger, which owns it. Returns false when there is none. */
    openPanel(selector) {
        const wasOpen = this.panelOpenOnPress === selector;
        this.panelOpenOnPress = null;
        this.closeSheet();
        const trigger = document.querySelector(selector);
        if (trigger && !wasOpen) {
            trigger.click();
        }
        return trigger !== null;
    }

    @action openChat() {
        this.openPanel(CHAT_TRIGGER);
    }

    @action openAccount() {
        if (!this.openPanel(ACCOUNT_TRIGGER)) {
            return this.router.transitionTo(ACCOUNT_ROUTE);
        }
    }

    @action updateQuery(event) {
        this.query = event.target.value;
    }

    /** Lists a module's pages; a module without pages opens straight away. */
    @action chooseModule(entry) {
        if (modulePages(this.universe, entry.id, this.abilities).length === 0) {
            this.closeSheet();
            return activateItem(this.router, entry.item);
        }
        this.browsingId = entry.id;
    }

    @action openModule() {
        const entry = this.browsingEntry;
        this.closeSheet();
        return activateItem(this.router, entry.item);
    }

    @action choosePage(page) {
        this.closeSheet();
        return activateItem(this.router, page.item);
    }

    @action activateTab(entry) {
        this.closeSheet();
        if (!entry.isActive) {
            return this.workspace.focusTab(entry.id);
        }
    }

    /** Offered only on tabs that can close. */
    @action closeTab(entry) {
        return this.workspace.closeTab(entry.id);
    }

    @action newTab() {
        this.closeSheet();
        return this.commandPalette.openInNewTab();
    }
}
