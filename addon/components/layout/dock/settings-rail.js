import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { modifier } from 'ember-modifier';
import { activateItem, isItemActive, moveFocus } from '../../../utils/shell';
import stripTooltips from '../../../utils/strip-tooltips';

/**
 * `Layout::Dock::SettingsRail` — a module's settings pages beside its settings (B1).
 *
 * The dock renders it in the pages rail's place while the current page is one
 * of the module's settings pages (`@pages`, from the module's registered pages).
 * It names the module's settings, filters the pages from its search field,
 * lists them under their groups (`group` on a page, e.g. "Operations") with
 * their icons, marks the current one and tags those with unsaved changes
 * ("Edited", from the `settings-draft` service). A page may carry a badge
 * (`badge: { count, tone?: 'info'|'warn'|'crit', title? }`): a count, or "!" for a problem.
 *
 * Settings outside a module (`registerSettingsScope`, e.g. the account) come
 * without `@onShowModule`: the rail has no way back to a module menu then.
 *
 * @class LayoutDockSettingsRailComponent
 */
export default class LayoutDockSettingsRailComponent extends Component {
    @service router;
    @service settingsDraft;
    @service dockPreferences;
    @tracked query = '';

    /** Collapsed, each icon's name beside it. */
    showTooltips = modifier((element) => stripTooltips(element));

    /** Collapsed to an icon strip, so the settings window gets the room. */
    get isCollapsed() {
        return this.dockPreferences.settingsRail === 'collapsed';
    }

    /** "Fleet-Ops settings"; a settings scope may name its rail itself (`heading`, e.g. "System admin"). */
    get title() {
        return this.args.entry?.heading || `${this.args.entry?.title ?? ''} settings`.trim();
    }

    get pages() {
        const needle = this.query.trim().toLowerCase();
        return (this.args.pages || [])
            .filter((item) => !needle || String(item.title).toLowerCase().includes(needle))
            .map((item) => ({
                item,
                title: item.title,
                isCurrent: isItemActive(this.router, item),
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

    /** Settings that belong to a module lead back to its menu; a settings scope (`registerSettingsScope`) has none. */
    get hasModule() {
        return typeof this.args.onShowModule === 'function';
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
