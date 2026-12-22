import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { modifier } from 'ember-modifier';
import { activateItem, moveFocus } from '../../../utils/shell';
import { settingsHeading, settingsPageGroups } from '../../../utils/settings-page';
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
        return settingsHeading(this.args.entry);
    }

    /** The pages in their groups (`item.group`), filtered by the search field. */
    get groups() {
        return settingsPageGroups(this.args.pages, { query: this.query, router: this.router, drafts: this.settingsDraft });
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
