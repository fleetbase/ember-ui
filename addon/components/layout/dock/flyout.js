import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { modifier } from 'ember-modifier';
import { getOwner } from '@ember/application';
import { activateItem, filterGroups, isRouteActive, isVirtualRoute, modulePages, moveFocus, optionalService } from '../../../utils/shell';

/**
 * `Layout::Dock::Flyout` — a module's pages, opened from the dock.
 *
 * Pages are the menu panels and items the module registers in the
 * `engine:<id>` registry of ember-core's menu service or, until its engine
 * has booted, the module's header shortcuts (see `modulePages`); they are
 * filterable from the search field. Pinned (`@pinned`) it stays open as a rail.
 *
 * The flyout element is always rendered, `hidden` while closed, because it
 * holds `#sidebar-menu-items` — the compatibility adapter for engines that
 * still wormhole their sidebar in with `Layout::YieldSidebar`. That sidebar
 * belongs to the current route's engine, so it is shown only while the flyout
 * is open on the current module (`@showsAdapter`). Once it has content it is
 * the module's page list, with its own search, so the flyout's filter and
 * pages step aside for it.
 */
export default class LayoutDockFlyoutComponent extends Component {
    @service universe;
    @service router;
    @tracked filter = { id: null, text: '' };
    @tracked adapterHasContent = false;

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

    get abilities() {
        return optionalService(getOwner(this), 'abilities');
    }

    /** The engine's own sidebar is showing, so it lists the pages instead. */
    get adapterReplacesPages() {
        return this.args.showsAdapter && this.adapterHasContent;
    }

    get query() {
        return this.args.entry && this.filter.id === this.args.entry.id ? this.filter.text : '';
    }

    /** Rendered only while there is an `@entry`. */
    get groups() {
        const groups = filterGroups(modulePages(this.universe, this.args.entry.id, this.abilities), this.query);
        return groups.map((group) => ({
            title: group.title,
            items: group.items.map((item) => ({ item, title: item.title, icon: item.icon, isCurrent: this.isCurrent(item) })),
        }));
    }

    get label() {
        return this.args.entry ? `${this.args.entry.title} pages` : 'Module pages';
    }

    isCurrent(item) {
        if (!isRouteActive(this.router, item.route)) {
            return false;
        }

        const queryParams = (this.router.currentRoute && this.router.currentRoute.queryParams) || {};
        return !item.view || !isVirtualRoute(item.route) || queryParams.view === item.view;
    }

    @action updateFilter(event) {
        this.filter = { id: this.args.entry.id, text: event.target.value };
    }

    @action openPage(page) {
        activateItem(this.router, page.item);
        if (!this.args.pinned && typeof this.args.onClose === 'function') {
            this.args.onClose();
        }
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
}
