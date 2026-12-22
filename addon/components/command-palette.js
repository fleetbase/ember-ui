import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { guidFor } from '@ember/object/internals';
import { getOwner } from '@ember/application';
import { activateItem, activeLock, hasCommandModifier, hasMethod, initials, isOpenUnderLock, modifierKeyLabel, moduleColor, modulePages, optionalService } from '../utils/shell';
import { tabForItem } from '../utils/taskbar';

/** Space between a search pill outside a top bar and the palette anchored under it. */
export const PILL_GAP = 8;

/**
 * The built-in provider: modules from the header menu and the pages each one
 * lists in its dock flyout (see `modulePages`).
 */
export function navigationProvider(universe, abilities = null) {
    return {
        id: 'navigation',
        label: 'Pages',
        icon: 'compass',
        search(query) {
            const needle = query.toLowerCase();
            const results = [];
            for (const module of universe.headerMenuItems.filter((item) => !item._isShortcut)) {
                // Every result of a module wears its tile: the module's colour and initials (C2_Search).
                const tile = { color: moduleColor(module), label: initials(module.title) };
                if (String(module.title).toLowerCase().includes(needle)) {
                    results.push({ ...module, id: `module:${module.id}`, title: module.title, subtitle: 'Module', group: 'Modules', tile });
                }
                for (const group of modulePages(universe, module.id, abilities)) {
                    for (const page of group.items) {
                        if (String(page.title).toLowerCase().includes(needle)) {
                            results.push({ ...page, id: `page:${module.id}:${page.title}`, title: page.title, subtitle: module.title, group: 'Pages', tile });
                        }
                    }
                }
            }
            return results;
        },
    };
}

/**
 * `<CommandPalette />` — the global ⌘K (Ctrl+K) search and command palette.
 *
 * Mount it once in the canvas shell. It searches every provider registered with
 * ember-core (`universe.getSearchProviders()` →
 * `[{ id, label, icon, search(query) → Promise<results> }]`) plus a built-in
 * provider of modules and their pages (`@includeNavigation={{false}}` drops
 * it). `@providers` replaces the registered providers.
 *
 * A result is `{ id, title, subtitle, group, tile?, route?, models?, query?, action? }`,
 * where `tile` is `{ color, label }` for the 26px tile that leads its row.
 * Results are grouped by `group`, else by their provider's label. Choosing one
 * runs its `action`, or transitions to its route, and closes the palette.
 * Opened in new-tab mode (`commandPalette.openInNewTab()`, the taskbar's "+"),
 * a result with a route opens as a new tab of ember-core's `workspace` service
 * (`openTab`) instead; without that service it navigates as usual.
 *
 * Keyboard: ⌘K toggles; ↑/↓ move through results; Enter opens; Tab and
 * Shift+Tab move between the scope chips (All, then one per provider); Escape
 * closes. A provider that throws or rejects is skipped, and a slower, older
 * search never replaces the results of a newer one.
 *
 * While the console is locked (ember-core's `console-lock`) only pages it leaves
 * open are found, and none opens beside another or in a tab of its own.
 *
 * While a palette is mounted it owns ⌘K (see the `command-palette` service);
 * `Layout::Sidebar::Navigator` then leaves the shortcut alone.
 */
/** A result that navigates to a page, rather than running an action of its own. */
export function isPageResult(result) {
    return Boolean(result.route) && typeof result.action !== 'function' && typeof result.onClick !== 'function';
}

export default class CommandPaletteComponent extends Component {
    @service commandPalette;
    @service universe;
    @service router;

    @tracked query = '';
    @tracked results = [];
    // Set by setup() when the dialog opens; nothing reads it while there are no results.
    @tracked activeIndex;
    @tracked isSearching = false;

    id = guidFor(this);
    searchToken = 0;
    unregister = null;
    restoreFocus = null;

    constructor() {
        super(...arguments);
        this.unregister = this.commandPalette.register();
        window.addEventListener('keydown', this.onDocumentKeydown, true);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        this.unregister();
        window.removeEventListener('keydown', this.onDocumentKeydown, true);
    }

    get isOpen() {
        return this.commandPalette.isOpen;
    }

    get listboxId() {
        return `${this.id}-results`;
    }

    get providers() {
        const registered = this.args.providers || (hasMethod(this.universe, 'getSearchProviders') ? this.universe.getSearchProviders() : null) || [];
        return this.args.includeNavigation === false ? registered : [navigationProvider(this.universe, optionalService(getOwner(this), 'abilities')), ...registered];
    }

    get scopes() {
        const scope = this.commandPalette.scope;
        return [
            { id: null, label: 'All', isSelected: !this.scopedProvider },
            ...this.providers.map((provider) => ({ id: provider.id, label: provider.label, icon: provider.icon, isSelected: provider.id === scope })),
        ];
    }

    /** The provider the palette is scoped to, or null for all of them. */
    get scopedProvider() {
        return this.providers.find((provider) => provider.id === this.commandPalette.scope) || null;
    }

    get searchedProviders() {
        const scoped = this.scopedProvider;
        return scoped ? [scoped] : this.providers;
    }

    /** Results grouped for display; each option keeps its index in the flat list. */
    get groups() {
        const canBeside = this.canSplit && !this.isSplitMode && !this.isNewTabMode;
        const canTab = this.canOpenTab && !this.isSplitMode && !this.isNewTabMode;
        const groups = [];
        const byName = new Map();
        this.results.forEach((result, index) => {
            const name = result.group || result.provider.label;
            if (!byName.has(name)) {
                byName.set(name, { name, options: [] });
                groups.push(byName.get(name));
            }
            byName.get(name).options.push({
                result,
                index,
                id: `${this.id}-option-${index}`,
                isActive: index === this.activeIndex,
                // A result's `tile` ({ color, label }) leads its row; without one, its title's initials on a neutral tile.
                tileColor: result.tile?.color ?? null,
                tileLabel: result.tile?.label ?? initials(result.title),
                // A page can open beside the current one (C2): the row offers it to the pointer too.
                canOpenBeside: canBeside && isPageResult(result),
                // …and in a tab of its own (⌘⏎), as from the sidebar.
                canOpenTab: canTab && isPageResult(result),
            });
        });
        return groups;
    }

    get activeOptionId() {
        return this.results.length ? `${this.id}-option-${this.activeIndex}` : null;
    }

    get hasQuery() {
        return this.query.trim().length > 0;
    }

    get isEmpty() {
        return this.hasQuery && !this.isSearching && this.results.length === 0;
    }

    /**
     * ⌘K belongs to the palette alone. It listens on the window in the capture
     * phase and stops the event there, so listeners further down never see it:
     * an engine's `Layout::Sidebar::Navigator` has the engine's own instance of
     * the `command-palette` service, so it cannot tell a palette is mounted.
     */
    @action onDocumentKeydown(event) {
        // ⌘\ (Ctrl+\): pick a page to open beside this one (a split view, C2).
        if (event.key === '\\' && hasCommandModifier(event) && this.canSplit) {
            event.preventDefault();
            event.stopPropagation();
            this.restoreFocus = document.activeElement;
            this.commandPalette.openInSplit();
            return;
        }

        if (event.key.toLowerCase() === 'k' && hasCommandModifier(event)) {
            event.preventDefault();
            event.stopPropagation();
            if (this.isOpen) {
                this.close();
            } else {
                this.restoreFocus = document.activeElement;
                this.commandPalette.open();
            }
        }
    }

    /**
     * Resets the palette and focuses its field. With a top bar on screen the
     * palette opens over it, from its top right corner, as if the search pill
     * grew into it (C2_Search). A pill outside a top bar anchors it just under
     * the pill; without either it stays centred.
     */
    @action setup(element) {
        this.query = '';
        this.results = [];
        this.activeIndex = 0;

        const pill = document.querySelector('.fb-top-bar-search');
        if (pill) {
            const bar = pill.closest('.fb-top-bar');
            const rect = (bar ?? pill).getBoundingClientRect();
            element.classList.add('is-anchored');
            element.style.setProperty('--fb-palette-top', `${bar ? rect.top : rect.bottom + PILL_GAP}px`);
            element.style.setProperty('--fb-palette-right', `${Math.max(window.innerWidth - rect.right, 0)}px`);
        }

        element.querySelector('.fb-command-palette-input').focus();
    }

    @action close() {
        this.searchToken++;
        this.commandPalette.close();
        if (this.restoreFocus && document.body.contains(this.restoreFocus)) {
            this.restoreFocus.focus();
        }
        this.restoreFocus = null;
    }

    @action onInput(event) {
        this.query = event.target.value;
        return this.search();
    }

    @action selectScope(scopeId) {
        this.commandPalette.scope = scopeId;
        return this.search();
    }

    /**
     * Runs the query against the providers in scope. Returns a promise that
     * settles once these results are shown (or discarded as stale).
     */
    async search() {
        const token = ++this.searchToken;
        const query = this.query.trim();
        if (!query) {
            this.results = [];
            this.isSearching = false;
            return;
        }

        const providers = this.searchedProviders;
        this.isSearching = true;
        const settled = await Promise.allSettled(providers.map((provider) => Promise.resolve().then(() => provider.search(query))));
        if (token !== this.searchToken) {
            return;
        }

        const lock = activeLock(getOwner(this));
        this.results = settled.flatMap((outcome, index) => {
            if (outcome.status !== 'fulfilled' || !Array.isArray(outcome.value)) {
                return [];
            }
            return outcome.value.filter((result) => !lock || (isPageResult(result) && isOpenUnderLock(lock, result))).map((result) => ({ ...result, provider: providers[index] }));
        });
        this.activeIndex = 0;
        this.isSearching = false;
    }

    get isNewTabMode() {
        return this.commandPalette.isNewTabMode;
    }

    get isSplitMode() {
        return this.commandPalette.isSplitMode;
    }

    get dialogLabel() {
        if (this.isSplitMode) return 'Open beside this page';
        return this.isNewTabMode ? 'Open in a new tab' : 'Search Fleetbase';
    }

    get placeholder() {
        if (this.isSplitMode) return 'Open beside this page…';
        return this.isNewTabMode ? 'Open in a new tab…' : 'Go to, search or run…';
    }

    /** Whether the workspace can show pages beside the current one. */
    get canSplit() {
        return !activeLock(getOwner(this)) && hasMethod(optionalService(getOwner(this), 'workspace'), 'openSplit');
    }

    /** Whether the workspace can open a page in a tab of its own. */
    get canOpenTab() {
        return !activeLock(getOwner(this)) && hasMethod(optionalService(getOwner(this), 'workspace'), 'openTab');
    }

    get modKey() {
        return modifierKeyLabel();
    }

    /**
     * "Open beside" on a row: the page opens in a split view, not over this one.
     */
    @action openBeside(result, event) {
        event.stopPropagation();
        return this.activate(result, { beside: true });
    }

    /** "Open in a new tab" on a row: the page opens in a tab of its own. */
    @action openInTab(result, event) {
        event.stopPropagation();
        return this.activate(result, { tab: true });
    }

    /**
     * Run a result. A page result opens in a new tab in new-tab mode or with
     * `tab` (⌘/Ctrl+Enter), and beside the current page in split mode or with
     * `beside` (Shift+Enter); results with their own action run it.
     *
     * @param {Object} result
     * @param {Object} [options]
     * @param {Boolean} [options.beside] Open the page in a split view
     * @param {Boolean} [options.tab] Open the page in a new tab
     */
    // Every caller passes a second argument: the key handlers their options, a row's click its event.
    @action activate(result, /* istanbul ignore next */ { beside = false, tab = false } = {}) {
        const { provider, ...item } = result;
        const mode = beside || this.isSplitMode ? 'split' : tab || this.isNewTabMode ? 'new-tab' : null;
        this.close();

        const workspace = mode ? optionalService(getOwner(this), 'workspace') : null;
        const isPage = isPageResult(item);
        if (isPage && mode === 'split' && hasMethod(workspace, 'openSplit')) {
            const tab = tabForItem(item);
            const url = this.urlForTab(tab);
            if (url) {
                return workspace.openSplit(url, { title: tab.title });
            }
        }

        if (isPage && mode === 'new-tab' && hasMethod(workspace, 'openTab')) {
            const { route, models, query, title } = tabForItem(item);
            return workspace.openTab(route, { models, query, title });
        }

        return activateItem(this.router, { ...item, providerId: provider.id });
    }

    /** The URL of a page result, or null when the router does not know its route. */
    urlForTab({ route, models, query }) {
        try {
            return this.router.urlFor(route, ...models, { queryParams: query });
        } catch {
            return null;
        }
    }

    @action highlight(index) {
        this.activeIndex = index;
    }

    cycleScope(step) {
        const scopes = this.scopes;
        const current = scopes.findIndex((scope) => scope.isSelected);
        return this.selectScope(scopes[(current + step + scopes.length) % scopes.length].id);
    }

    @action onKeydown(event) {
        const count = this.results.length;
        switch (event.key) {
            case 'Escape':
                event.preventDefault();
                event.stopPropagation();
                this.close();
                break;
            case 'ArrowDown':
            case 'ArrowUp':
                event.preventDefault();
                if (count) {
                    this.activeIndex = (this.activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + count) % count;
                }
                break;
            case 'Enter':
                event.preventDefault();
                if (count) {
                    this.activate(this.results[this.activeIndex], { beside: event.shiftKey && this.canSplit, tab: hasCommandModifier(event) && this.canOpenTab });
                }
                break;
            case 'Tab':
                event.preventDefault();
                this.cycleScope(event.shiftKey ? -1 : 1);
                break;
        }
    }
}
