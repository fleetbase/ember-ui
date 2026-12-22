import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { modifier } from 'ember-modifier';
import { getOwner } from '@ember/application';
import {
    activateItem,
    filterGroups,
    hasMethod,
    isItemActive,
    isRouteActive,
    isVirtualRoute,
    modifierKeyLabel,
    modulePages,
    moveFocus,
    optionalService,
    routeTarget,
} from '../../../utils/shell';
import stripTooltips from '../../../utils/strip-tooltips';

/** Where the flyout remembers which of a module's sections are folded. */
export const COLLAPSED_STORAGE_KEY = 'fb-dock-flyout-collapsed';

/** How long a module's record counts are reused when the server gives no `ttl`, in ms. */
export const COUNT_TTL = 60 * 1000;

/**
 * Record counts by the URL that gives them, shared by every flyout:
 * `{ counts, at, ttl, pending }`. A module answers every page's count in one
 * request (`countsUrl` on its pages, e.g. Fleet-Ops' `fleet-ops/page-counts`),
 * so opening a menu costs at most one request a minute, however many pages it shows.
 */
const COUNTS = new Map();

/** Forget the shared record counts (tests). */
export function resetFlyoutCounts() {
    COUNTS.clear();
}

function readCollapsed() {
    try {
        const stored = JSON.parse(window.localStorage.getItem(COLLAPSED_STORAGE_KEY) || '{}');
        return stored && typeof stored === 'object' ? stored : {};
    } catch {
        return {};
    }
}

function writeCollapsed(state) {
    try {
        window.localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Private mode or a full quota: folding still works for this visit.
    }
}

/**
 * `Layout::Dock::Flyout` — a module's pages, opened from the dock (C2_Nav).
 *
 * Pages are the menu panels and items the module registers in the
 * `engine:<id>` registry of ember-core's menu service or, until its engine
 * has booted, the module's header shortcuts (see `modulePages`); they are
 * filterable from the search field. Pinned (`@pinned`) it stays open as a rail.
 *
 * - Sections fold. A module's first two are open until the user folds them,
 *   as is the one holding the current page; the choice is remembered per
 *   module. Searching opens every section.
 * - A page that gives a `count`, or a `countsUrl` and the `countModel` to
 *   read there, shows how many records it lists. A module's counts come in
 *   one request to its `countsUrl` (cached by the server), shared by every
 *   flyout and reused until they expire, so reopening the menu asks for nothing.
 * - Hovering a page offers ↗ Tab and ⧉ Split, when there is a workspace to
 *   open them in. ⌘/Ctrl with Enter or a click opens it in a new tab, ⇧ in the
 *   split.
 *
 * Pinned, it collapses to a strip of icons (`@collapsed`, `@onToggleCollapsed`):
 * those of the section the current page is in, with a button for all of them. A module that still brings its own sidebar (below) has
 * no icons to show, so its menu stays whole.
 *
 * The flyout element is always rendered, `hidden` while closed, because it
 * holds `#sidebar-menu-items` — the compatibility adapter for engines that
 * still wormhole their sidebar in with `Layout::YieldSidebar`. That sidebar
 * belongs to the current route's engine, so it is shown only while the flyout
 * is open on the current module (`@showsAdapter`). Once it has content it is
 * the module's page list, with its own search, so the flyout's filter and
 * pages step aside for it.
 *
 * Beside it, `#dock-flyout-context` takes what a module wormholes in to sit
 * above its pages (Storefront's store and network switcher) while the flyout
 * still lists the pages itself. Always rendered for the same reason; shown,
 * under the header, while the flyout is open on the current module and the
 * slot has content. `#dock-flyout-section` is its counterpart below the pages,
 * above the keyboard hints, for something a module keeps at hand in its menu
 * (Fleet-Ops' Live operations).
 */
export default class LayoutDockFlyoutComponent extends Component {
    @service universe;
    @service router;
    @tracked filter = { id: null, text: '' };
    @tracked adapterHasContent = false;
    @tracked contextHasContent = false;
    @tracked collapsed = readCollapsed();
    /** The module whose collapsed menu shows every section, not only the current page's. */
    @tracked allGroupsFor = null;
    /** The section last seen current in each module, for a page that is in none (a record's own). */
    #lastGroups = new Map();
    /** Bumped when a count arrives, so the pages re-read `COUNTS`. */
    @tracked countsVersion = 0;

    /**
     * Tracks whether an engine sidebar has been wormholed into the adapter.
     * The adapter is empty when it is inserted (engines render into it
     * afterwards), so only the observer ever writes.
     */
    watchAdapter = modifier((element) => {
        const observer = new MutationObserver(() => {
            this.adapterHasContent = element.children.length > 0;
        });
        observer.observe(element, { childList: true });
        return () => observer.disconnect();
    });

    /** Collapsed, each icon's name beside it. */
    showTooltips = modifier((element) => stripTooltips(element));

    /** Tracks whether a module has wormholed a context control in. */
    watchContext = modifier((element) => {
        const observer = new MutationObserver(() => {
            this.contextOwners = [...element.children].map((child) => child.dataset?.dockContextFor ?? null);
            this.contextHasContent = element.children.length > 0;
        });
        observer.observe(element, { childList: true });
        return () => observer.disconnect();
    });

    /** Tracks whether a module has wormholed a section in below its pages. */
    watchSection = modifier((element) => {
        const observer = new MutationObserver(() => {
            this.sectionOwners = [...element.children].map((child) => child.dataset?.dockContextFor ?? null);
        });
        observer.observe(element, { childList: true });
        return () => observer.disconnect();
    });

    /** Asks for the counts of a shown page's module once it is on screen. */
    loadCount = modifier((element, [page]) => {
        this.#fetchCounts(page.item.countsUrl);
    });

    get abilities() {
        return optionalService(getOwner(this), 'abilities');
    }

    get workspace() {
        return optionalService(getOwner(this), 'workspace');
    }

    get modKey() {
        return modifierKeyLabel();
    }

    get canOpenTab() {
        return hasMethod(this.workspace, 'openTab');
    }

    get canOpenSplit() {
        return hasMethod(this.workspace, 'openSplit');
    }

    /** Which module each wormholed context control names (`data-dock-context-for`, its menu route), if any. */
    // Read only once contextHasContent is true, which the observer sets together with this: the initializer never runs.
    /* istanbul ignore next */
    @tracked contextOwners = [];

    /** Which module each wormholed section names, if any. */
    @tracked sectionOwners = [];

    /** A section shows only in its own module's menu, as a context control does, and not in the icon strip. */
    get showsSection() {
        return this.args.showsAdapter && !this.isCollapsed && !this.adapterReplacesPages && this.#hasOwn(this.sectionOwners);
    }

    /** The menu shows as a strip of its pages' icons. */
    get isCollapsed() {
        return Boolean(this.args.collapsed) && !this.adapterReplacesPages;
    }

    /** Only the current module's menu stays beside the page, so only it collapses. */
    get canCollapse() {
        return typeof this.args.onToggleCollapsed === 'function' && this.args.showsAdapter && !this.adapterReplacesPages;
    }

    #hasOwn(owners) {
        const route = this.args.entry?.route;
        return owners.some((owner) => owner === null || owner === route);
    }

    /**
     * A context control shows only in its own module's flyout: one that names
     * its module (Storefront's switcher names `console.storefront`) stays out
     * of another's, even while it lingers in the slot after leaving its module.
     */
    get showsContext() {
        if (!this.args.showsAdapter || !this.contextHasContent || this.isCollapsed) {
            return false;
        }
        return this.#hasOwn(this.contextOwners);
    }

    /** The engine's own sidebar is showing, so it lists the pages instead. */
    get adapterReplacesPages() {
        return this.args.showsAdapter && this.adapterHasContent;
    }

    get query() {
        return !this.isCollapsed && this.args.entry && this.filter.id === this.args.entry.id ? this.filter.text : '';
    }

    /** Rendered only while there is an `@entry`. */
    get groups() {
        // Re-read when a count arrives.
        this.countsVersion;
        const moduleId = this.args.entry.id;
        const folded = this.collapsed[moduleId] || {};
        const searching = Boolean(this.query.trim());
        const groups = filterGroups(modulePages(this.universe, moduleId, this.abilities), this.query);

        return groups.map((group, index) => {
            const items = group.items.map((item) => ({
                item,
                title: item.title,
                icon: item.icon,
                isCurrent: this.isCurrent(item),
                count: this.countOf(item),
                // Only a console page opens in a tab or the split; an `external` one (another site) opens on its own.
                isExternal: Boolean(item.external),
                opensElsewhere: Boolean(item.route) && !item.external,
            }));
            const key = group.title || `#${index}`;
            // Every section starts open; one the user folds (or opens again) stays that way for the module.
            const foldedByUser = Boolean(folded[key]);
            return { key, title: group.title, items, isOpen: searching || this.isCollapsed || !group.title || !foldedByUser };
        });
    }

    get showsAllGroups() {
        return this.allGroupsFor === this.args.entry.id;
    }

    get hasMoreGroups() {
        return this.groups.length > 1;
    }

    /** The section a collapsed menu stands for: the current page's, else the last one that was, else the first. */
    get currentGroup() {
        const { groups } = this;
        const moduleId = this.args.entry.id;
        const current = groups.find(({ items }) => items.some(({ isCurrent }) => isCurrent));
        if (current) {
            return this.#remember(moduleId, current);
        }
        return groups.find(({ key }) => key === this.#lastGroups.get(moduleId)) ?? groups[0];
    }

    #remember(moduleId, group) {
        this.#lastGroups.set(moduleId, group.key);
        return group;
    }

    get stripGroups() {
        return this.showsAllGroups ? this.groups : [this.currentGroup].filter(Boolean);
    }

    get moreLabel() {
        if (!this.showsAllGroups) {
            return 'Show every section';
        }
        return this.currentGroup.title ? `Show only ${this.currentGroup.title}` : 'Show fewer';
    }

    @action toggleAllGroups() {
        this.allGroupsFor = this.showsAllGroups ? null : this.args.entry.id;
    }

    get label() {
        return this.args.entry ? `${this.args.entry.title} pages` : 'Module pages';
    }

    isCurrent(item) {
        // A page whose route alone cannot say (pages that share a dynamic route) says itself.
        if (typeof item.activeWhen === 'function') {
            return Boolean(item.activeWhen(item));
        }

        // Extension pages share their module's `*.virtual` route: only the one whose section and slug are open is current.
        if (item.slug && isVirtualRoute(item.route)) {
            return isItemActive(this.router, item);
        }

        if (!isRouteActive(this.router, item.route)) {
            return false;
        }

        const queryParams = (this.router.currentRoute && this.router.currentRoute.queryParams) || {};
        return !item.view || !isVirtualRoute(item.route) || queryParams.view === item.view;
    }

    /** A page's record count: its own `count`, else its model's in its module's counts, once known. */
    countOf(item) {
        const count = typeof item.count === 'function' ? item.count(item) : item.count;
        if (typeof count === 'number' || typeof count === 'string') {
            return count;
        }

        const known = item.countsUrl && item.countModel ? COUNTS.get(item.countsUrl) : null;
        const value = known?.counts?.[item.countModel];
        return typeof value === 'number' ? value : null;
    }

    #fetchCounts(url) {
        if (!url) {
            return;
        }

        const known = COUNTS.get(url);
        if (known && (known.pending || Date.now() - known.at < known.ttl)) {
            return;
        }

        const fetch = optionalService(getOwner(this), 'fetch');
        if (!hasMethod(fetch, 'get')) {
            return;
        }

        COUNTS.set(url, { ...known, pending: true });
        Promise.resolve(fetch.get(url))
            .then((response) => {
                const counts = response && typeof response.counts === 'object' ? response.counts : null;
                const ttl = Number(response?.ttl) > 0 ? Number(response.ttl) * 1000 : COUNT_TTL;
                COUNTS.set(url, { counts: counts ?? known?.counts, at: Date.now(), ttl, pending: false });
            })
            .catch(() => COUNTS.set(url, { counts: known?.counts, at: Date.now(), ttl: COUNT_TTL, pending: false }))
            .finally(() => {
                if (!this.isDestroying && !this.isDestroyed) {
                    this.countsVersion++;
                }
            });
    }

    @action toggleGroup(group) {
        const moduleId = this.args.entry.id;
        const folded = { ...(this.collapsed[moduleId] || {}), [group.key]: group.isOpen };
        this.collapsed = { ...this.collapsed, [moduleId]: folded };
        writeCollapsed(this.collapsed);
    }

    @action updateFilter(event) {
        this.filter = { id: this.args.entry.id, text: event.target.value };
    }

    /** A click opens the page here; with ⌘/Ctrl in a new tab, with ⇧ in the split. */
    @action onPageClick(page, event) {
        this.openPage(page, this.#placeFor(event));
    }

    @action openPage(page, where) {
        if (!page.opensElsewhere) {
            where = 'here';
        }

        if (where === 'tab' && this.canOpenTab) {
            const { route, models, queryParams } = routeTarget(page.item);
            this.workspace.openTab(route, { models, query: queryParams, title: page.title });
        } else if (where === 'split' && this.canOpenSplit) {
            const { route, models, queryParams } = routeTarget(page.item);
            this.workspace.openSplit(this.router.urlFor(route, ...models, { queryParams }), { title: page.title });
        } else {
            activateItem(this.router, page.item);
        }

        if (!this.args.pinned && typeof this.args.onClose === 'function') {
            this.args.onClose();
        }
    }

    @action openPageIn(page, where, event) {
        event.preventDefault();
        event.stopPropagation();
        this.openPage(page, where);
    }

    #placeFor(event) {
        if (event && (event.metaKey || event.ctrlKey)) {
            return 'tab';
        }
        if (event && event.shiftKey) {
            return 'split';
        }
        return 'here';
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            if (typeof this.args.onClose === 'function') {
                this.args.onClose();
            }
            return;
        }

        const steps = { ArrowDown: 1, ArrowUp: -1 };
        if (event.key in steps) {
            event.preventDefault();
            moveFocus(event.currentTarget.querySelectorAll('.fb-dock-flyout-filter-input, .fb-dock-flyout-page'), steps[event.key]);
        }
    }

    /** ⌘/Ctrl+Enter and ⇧+Enter on a page; a plain Enter is the button's own click. */
    @action onPageKeydown(page, event) {
        if (event.key !== 'Enter') {
            return;
        }

        const where = this.#placeFor(event);
        if (where !== 'here') {
            event.preventDefault();
            this.openPage(page, where);
        }
    }
}
