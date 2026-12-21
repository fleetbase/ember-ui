import { isItemActive, isVirtualRoute, modulePages } from './shell';
import { getOwner } from '@ember/application';

/**
 * Settings pages (B1): the routes, the module pages that are settings, the
 * page's controller and the fields its form reports as edited.
 */

const SETTINGS_SEGMENT = /(^|\.)settings(\.|$)/;

/** Settings areas outside a module (the console's organization settings, the account), by route. */
const scopes = new Map();

/**
 * Makes the pages under `route` settings pages that belong to no dock module,
 * such as the console's organization settings or the user's account: they
 * open as settings pages (B1) and the dock shows `pages` in its settings rail.
 *
 * @param {String} route e.g. `console.account`
 * @param {Object} scope
 * @param {String} scope.title The rail's heading, e.g. "Account" ("Account settings")
 * @param {String} [scope.color] The rail's stripe
 * @param {String} [scope.heading] The rail's heading in place of "<title> settings" (System admin's is "System admin")
 * @param {Boolean} [scope.reportsDrafts] Its pages report their own edits (`Settings::Draft`): the settings bar does not watch their forms
 * @param {Function|Array} scope.pages Menu items (`title`, `route`, `icon`, `group`,
 *   and `slug`/`view` for a `*.virtual` route), or a function returning them, read on every render
 * @returns {Function} Undoes the registration
 */
export function registerSettingsScope(route, scope) {
    if (!route || !scope) {
        return () => {};
    }
    scopes.set(route, scope);
    return () => {
        if (scopes.get(route) === scope) {
            scopes.delete(route);
        }
    };
}

/** The nearest registered scope `routeName` is in, as `{route, scope}`, or null. */
function scopeEntry(routeName) {
    let found = null;
    for (const [route, scope] of scopes) {
        if ((routeName === route || String(routeName ?? '').startsWith(`${route}.`)) && (!found || route.length > found.route.length)) {
            found = { route, scope };
        }
    }
    return found;
}

/**
 * The registered settings scope `routeName` is in (the nearest one), with its
 * pages read now, or null.
 *
 * @param {String} routeName
 * @returns {{route: String, title: String, color: String, heading: String, pages: Array}|null}
 */
export function settingsScopeOf(routeName) {
    const found = scopeEntry(routeName);
    if (!found) {
        return null;
    }

    const { title = '', color = null, heading = null, pages } = found.scope;
    return { route: found.route, title, color, heading, pages: (typeof pages === 'function' ? pages() : pages) || [] };
}

/** Whether `routeName` is in a settings scope whose pages report their own edits (`reportsDrafts`). */
export function reportsDrafts(routeName) {
    return scopeEntry(routeName)?.scope.reportsDrafts === true;
}

/** Whether `routeName` is a settings page: it has a `settings` segment, or is in a registered settings scope. */
export function isSettingsRoute(routeName) {
    return typeof routeName === 'string' && (SETTINGS_SEGMENT.test(routeName) || scopeEntry(routeName) !== null);
}

/** The section an extension's own settings page is in, under a module's `virtual` route (`/settings/loconav`). */
const SETTINGS_SECTION = 'settings';

/** Whether the router is on a settings page: a settings route, or an extension's page in a module's settings section. */
export function isSettingsPage(router) {
    const routeName = router?.currentRouteName;
    return isSettingsRoute(routeName) || (isVirtualRoute(routeName) && router.currentRoute?.params?.section === SETTINGS_SECTION);
}

/**
 * The settings pages among a module's page groups (`modulePages()`), in order.
 *
 * @param {Array<{items: Array}>} groups
 * @returns {Array<Object>}
 */
export function settingsPages(groups) {
    return (groups || []).flatMap((group) => group.items || []).filter((item) => isSettingsRoute(item.route) || (isVirtualRoute(item.route) && item.section === SETTINGS_SECTION));
}

/**
 * The settings the router is in: what heads them (the current module, else the
 * registered settings scope) and their pages. Null off a settings page, and
 * where no settings pages are registered.
 *
 * @param {Object} universe
 * @param {Object} router
 * @param {Object|null} module The current module's dock entry
 * @param {Object} [abilities] hides pages the user lacks the permission for
 * @returns {{entry: Object, pages: Array<Object>}|null}
 */
export function currentSettings(universe, router, module, abilities = null) {
    if (!isSettingsPage(router)) {
        return null;
    }

    const entry = module ?? settingsScopeOf(router.currentRouteName);
    const pages = module ? settingsPages(modulePages(universe, module.id, abilities)) : (entry?.pages ?? []);
    return pages.length ? { entry, pages } : null;
}

/** What a list of settings pages is headed with: "Fleet-Ops settings", or the scope's own `heading` ("System admin"). */
export function settingsHeading(entry) {
    return entry?.heading || `${entry?.title ?? ''} settings`.trim();
}

/**
 * Settings pages as a menu lists them: those whose title contains `query`, in
 * their groups (`item.group`), in order; one untitled group when none are grouped.
 *
 * @param {Array<Object>} pages
 * @param {Object} options
 * @param {String} [options.query]
 * @param {Object} options.router Marks the current page
 * @param {Object} options.drafts The `settings-draft` service: marks pages with unsaved changes
 * @returns {Array<{title: String|null, pages: Array<{item: Object, title: String, isCurrent: Boolean, isEdited: Boolean}>}>}
 */
export function settingsPageGroups(pages, { query = '', router, drafts }) {
    const needle = query.trim().toLowerCase();
    const groups = [];
    for (const item of pages || []) {
        if (needle && !String(item.title).toLowerCase().includes(needle)) {
            continue;
        }
        const page = { item, title: item.title, isCurrent: isItemActive(router, item), isEdited: drafts.has(item.route) };
        const title = item.group ?? null;
        const last = groups[groups.length - 1];
        if (last && last.title === title) {
            last.pages.push(page);
        } else {
            groups.push({ title, pages: [page] });
        }
    }
    return groups;
}

/**
 * The controller of the current leaf route, engines included, or null. It reads
 * the router's current route infos, which the router service does not expose.
 *
 * @param {Object} router The router service
 * @returns {Object|null}
 */
export function currentRouteController(router) {
    /* eslint-disable ember/no-private-routing-service */
    const main = router && getOwner(router)?.lookup('router:main');
    const infos = main?._routerMicrolib?.currentRouteInfos;
    /* eslint-enable ember/no-private-routing-service */
    const leaf = Array.isArray(infos) && infos.length ? infos[infos.length - 1] : null;
    return leaf?.route?.controller ?? null;
}

/** An ember-concurrency task (or a function) the controller has under `name`, or null. */
function runnable(controller, name) {
    const value = controller?.[name];
    if (typeof value?.perform === 'function') {
        return () => value.perform();
    }
    return typeof value === 'function' ? () => value.call(controller) : null;
}

/**
 * Rolls back the controller's model when it is a record (`rollbackAttributes`):
 * the discard of a page that saves its model and has no discard of its own.
 */
function modelRollback(controller) {
    const model = controller?.model;
    return typeof model?.rollbackAttributes === 'function' ? () => model.rollbackAttributes() : null;
}

/**
 * What a settings controller offers the settings bar: `save` (its
 * `saveSettings` task) and `discard` (`discardSettings`, else reloading the
 * saved values with its `getSettings` task, else — on a page that saves — rolling
 * back its record model). Either may be null.
 *
 * @param {Object|null} controller
 * @returns {{save: Function|null, discard: Function|null}}
 */
export function settingsActions(controller) {
    const save = runnable(controller, 'saveSettings');
    return {
        save,
        discard: runnable(controller, 'discardSettings') ?? runnable(controller, 'getSettings') ?? (save ? modelRollback(controller) : null),
    };
}

/** Controls whose clicks change a setting: switches and choices, and any button a page marks `data-settings-edit` (a chip's ×). */
const CLICK_CONTROLS = '[role="checkbox"], [role="switch"], [role="radio"], [role="menuitemradio"], [data-settings-edit]';

/** Controls a click leaves as they are: disabled ones, and the option already chosen. */
const UNCHANGED_CONTROLS = ':disabled, [aria-disabled="true"], [data-disabled="true"], [role="radio"][aria-checked="true"], [role="menuitemradio"][aria-checked="true"]';

/** The element of the nearest `Settings::Draft` around `element`, or null. */
function draftAround(element) {
    return element?.closest?.('[data-settings-draft]') ?? null;
}

/**
 * Calls `onEdit(field)` for every setting edited in `element`'s form: typing,
 * native changes, clicks on switches and choices, and power-select picks.
 * Edits inside a `Settings::Draft` further in are that draft's, not this form's.
 *
 * Clicks are read on their way down, before the control's own handler: a page
 * may redraw the control (or its row) as it changes, and what is asked of it
 * here is its field and whether the click changes it.
 *
 * @param {Element} element
 * @param {Function} onEdit
 * @returns {Function} Stops watching
 */
export function watchSettingsEdits(element, onEdit) {
    const own = draftAround(element);
    const report = (target) => {
        const field = draftAround(target) === own ? settingsFieldOf(target) : null;
        if (field) {
            onEdit(field);
        }
    };
    const onInput = (event) => report(event.target);
    const onClick = (event) => {
        const control = event.target.closest?.(CLICK_CONTROLS);
        if (control && !control.matches(UNCHANGED_CONTROLS)) {
            report(control);
        }
    };
    // A power-select's options render outside the page: the pick belongs to the select open in it.
    const onMouseup = (event) => {
        const trigger = event.target.closest?.('.ember-power-select-option') && element.querySelector('.ember-power-select-trigger[aria-expanded="true"]');
        if (trigger) {
            report(trigger);
        }
    };

    element.addEventListener('input', onInput);
    element.addEventListener('change', onInput);
    element.addEventListener('click', onClick, true);
    document.addEventListener('mouseup', onMouseup);
    return () => {
        element.removeEventListener('input', onInput);
        element.removeEventListener('change', onInput);
        element.removeEventListener('click', onClick, true);
        document.removeEventListener('mouseup', onMouseup);
    };
}

/** Inputs whose edits are not settings: searches, and anything marked to be left out. */
function isIgnored(target) {
    return target.type === 'search' || Boolean(target.closest('[data-settings-ignore]'));
}

/**
 * The name a form control's edit counts under: its field's label, else its own
 * label, name or id. Null for edits that are not settings.
 *
 * @param {Element} target
 * @returns {String|null}
 */
export function settingsFieldOf(target) {
    if (!target || typeof target.closest !== 'function' || isIgnored(target)) {
        return null;
    }

    const field = target.closest('.fb-settings-row') ?? target.closest('.input-group');
    const label = field?.querySelector('[data-settings-label]')?.dataset.settingsLabel || field?.querySelector('label')?.textContent?.trim();
    return label || target.getAttribute('aria-label') || target.getAttribute('name') || target.id || null;
}
