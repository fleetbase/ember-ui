import Component from '@glimmer/component';
import { action } from '@ember/object';
import { getOwner } from '@ember/application';
import { scheduleOnce } from '@ember/runloop';
import { optionalService } from '../../utils/shell';

/**
 * `Settings::Page` — the body of a settings page: a 680px column (`@wide` lets it
 * span the window, for a page with a preview beside it) of `Settings::Section`s,
 * 24px under the window bar and 28px apart. `@title` heads it where no window bar
 * names it (the classic layout); `<:actions>` sits beside that title. While
 * `@isLoading` it draws `Skeleton::WindowSettings` in the same geometry.
 *
 * In a window the bar names the page instead, so `@title` names the window: it
 * becomes the context bar's last crumb (which titles the window), unless the
 * route set crumbs of its own. A route named only by its path ("Two Fa", or
 * "Settings" for an index page) then reads as the rail names it.
 *
 * `@legacy` hosts content not yet built from sections (ContentPanels and
 * InputGroups, an extension's settings): on the canvas it takes the look a
 * settings route gives such content (settings.css), on any route.
 */
export default class SettingsPageComponent extends Component {
    #element = null;
    /** The crumbs this page set, which a new @title replaces. */
    #crumbs = null;

    @action nameWindow(element) {
        this.#element = element;
        scheduleOnce('afterRender', this, this.applyTitle);
    }

    @action titleChanged() {
        scheduleOnce('afterRender', this, this.applyTitle);
    }

    applyTitle() {
        const title = this.args.title;
        const element = this.#element;
        if (this.isDestroying || !title || !element?.closest('.fb-window-body') || element.closest('.fb-sheet')) {
            return;
        }

        const owner = getOwner(this);
        const contextBar = optionalService(owner, 'context-bar');
        if (typeof contextBar?.setCrumbs !== 'function') {
            return;
        }

        const crumbs = contextBar.defaultCrumbs ?? [];
        const routeName = optionalService(owner, 'router')?.currentRouteName ?? '';
        // Crumbs naming this page's route stay, its own or ones set already (those another page left behind mid-transition do not).
        const current = contextBar.crumbs;
        if (contextBar.hasCustomCrumbs && current !== this.#crumbs && (current ?? []).some((crumb) => crumb.route === routeName)) {
            return;
        }

        const last = crumbs[crumbs.length - 1];
        if (last?.label === title) {
            return;
        }
        // An index page has no crumb of its own: its title follows its parent's.
        const next = routeName.endsWith('.index') || !last ? [...crumbs, { label: title, route: routeName }] : [...crumbs.slice(0, -1), { ...last, label: title }];
        contextBar.setCrumbs(next);
        this.#crumbs = contextBar.crumbs;
    }
}
