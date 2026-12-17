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
 * @param {Boolean} [scope.ownSaveBar] Its pages keep their own save bars: the canvas shows no unsaved-changes bar for them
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

/** Whether `routeName` is in a settings scope whose pages keep their own save bars (`ownSaveBar`). */
export function hasOwnSaveBar(routeName) {
    return scopeEntry(routeName)?.scope.ownSaveBar === true;
}

/** Whether `routeName` is a settings page: it has a `settings` segment, or is in a registered settings scope. */
export function isSettingsRoute(routeName) {
    return typeof routeName === 'string' && (SETTINGS_SEGMENT.test(routeName) || scopeEntry(routeName) !== null);
}

/**
 * The settings pages among a module's page groups (`modulePages()`), in order.
 *
 * @param {Array<{items: Array}>} groups
 * @returns {Array<Object>}
 */
export function settingsPages(groups) {
    return (groups || []).flatMap((group) => group.items || []).filter((item) => isSettingsRoute(item.route));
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
