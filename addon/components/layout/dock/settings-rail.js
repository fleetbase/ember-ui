import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { activateItem, isRouteActive, moveFocus } from '../../../utils/shell';

/**
 * `Layout::Dock::SettingsRail` — a module's settings pages beside its settings (B1).
 *
 * The dock renders it in the pages rail's place while the current page is one
 * of the module's settings pages (`@pages`, from the module's registered pages).
 * It names the module's settings, filters the pages from its search field,
 * lists them under their groups (`group` on a page, e.g. "Operations") with
 * their icons, marks the current one and tags those with unsaved changes
 * ("Edited", from the `settings-draft` service).
 *
 * @class LayoutDockSettingsRailComponent
 */
export default class LayoutDockSettingsRailComponent extends Component {
    @service router;
    @service settingsDraft;
    @service dockPreferences;
    @tracked query = '';

    /** Collapsed to an icon strip, so the settings window gets the room. */
    get isCollapsed() {
        return this.dockPreferences.settingsRail === 'collapsed';
    }

    get title() {
        return `${this.args.entry?.title ?? ''} settings`.trim();
    }

    get pages() {
        const needle = this.query.trim().toLowerCase();
        return (this.args.pages || [])
            .filter((item) => !needle || String(item.title).toLowerCase().includes(needle))
            .map((item) => ({
                item,
                title: item.title,
                isCurrent: isRouteActive(this.router, item.route),
                isEdited: this.settingsDraft.has(item.route),
            }));
    }

    /** The pages in their groups (`item.group`), in order; one untitled group when none are grouped. */
    get groups() {
        const groups = [];
        for (const page of this.pages) {
            const title = page.item.group ?? null;
            const last = groups[groups.length - 1];
            if (last && last.title === title) {
                last.pages.push(page);
            } else {
                groups.push({ title, pages: [page] });
            }
        }
        return groups;
    }

    @action updateQuery(event) {
        this.query = event.target.value;
    }

    @action toggleCollapsed() {
        this.dockPreferences.update('settingsRail', this.isCollapsed ? 'open' : 'collapsed');
    }

    /** The module's own menu (its pages), over the rail, to leave its settings. */
    @action showModule() {
        this.args.onShowModule?.();
    }

    @action open(page) {
        activateItem(this.router, page.item);
    }

    @action onKeydown(event) {
        const steps = { ArrowDown: 1, ArrowUp: -1 };
        if (event.key in steps) {
            event.preventDefault();
            moveFocus(event.currentTarget.querySelectorAll('.fb-settings-rail-search-input, .fb-settings-rail-page'), steps[event.key]);
        }
    }
}
