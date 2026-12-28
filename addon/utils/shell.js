/**
 * Helpers shared by the canvas shell's navigation chrome (context bar, dock,
 * top bar, command palette).
 *
 * The chrome reads services that ember-core is gaining alongside it (`dock`,
 * `context-bar`, `universe.getSearchProviders`). ember-ui must keep working
 * against an ember-core that does not have them yet, so every one of them is
 * looked up as optional and the chrome falls back to what exists today.
 */

const TONES = ['info', 'warn', 'ok', 'error', 'menu'];

/**
 * Looks a service up without asserting that it exists. `@service foo` throws
 * when `service:foo` is not registered; this returns null instead.
 *
 * @param {Object} owner
 * @param {String} name
 * @returns {Object|null}
 */
export function optionalService(owner, name) {
    return owner.lookup(`service:${name}`) || null;
}

/**
 * Whether `object[method]` can be called.
 */
export function hasMethod(object, method) {
    return Boolean(object) && typeof object[method] === 'function';
}

/**
 * Whether `route` is a `*.virtual` route: the shared route that menu items
 * registered by title render through, keyed by their slug and `view`. Every
 * ember-core menu item has a `view`, but only these routes use it.
 */
export function isVirtualRoute(route) {
    return /(^|\.)virtual$/.test(String(route));
}

/**
 * The route, models and query params a menu item, crumb or search result
 * points at. Accepts both the shell's own shape (`route`, `models`, `query`)
 * and ember-core's menu-item shape (`route`, `routeParams`, `slug`, `view`,
 * `queryParams`), where items registered by title share a `*.virtual` route
 * that takes the slug as its model and the view as a query param.
 *
 * @param {Object} item
 * @returns {{route: String, models: Array, queryParams: Object}}
 */
export function routeTarget(item) {
    let models = [];
    if (Array.isArray(item.models)) {
        models = item.models;
    } else if (Array.isArray(item.routeParams) && item.routeParams.length) {
        models = item.routeParams;
    } else if (item.slug && isVirtualRoute(item.route)) {
        models = [item.slug];
    }

    const queryParams = { ...(item.query || item.queryParams || {}) };
    if (item.view && isVirtualRoute(item.route)) {
        queryParams.view = item.view;
    }

    return { route: item.route, models, queryParams };
}

/**
 * Activates a menu item, crumb or search result: its own `action` or `onClick`
 * when it has one, otherwise a transition to its route. Items with neither do
 * nothing.
 *
 * @param {Object} router
 * @param {Object} item
 */
export function activateItem(router, item) {
    if (typeof item.action === 'function') {
        return item.action(item);
    }

    if (typeof item.onClick === 'function') {
        return item.onClick(item);
    }

    if (!item.route) {
        return;
    }

    const { route, models, queryParams } = routeTarget(item);
    return router.transitionTo(route, ...models, { queryParams });
}

/**
 * ember-core's console lock while it is on, else null: an organization kept out
 * of the console except for a few pages (its subscription has ended, say).
 *
 * @param {Object} owner
 * @returns {Object|null} the `console-lock` service
 */
export function activeLock(owner) {
    const lock = optionalService(owner, 'console-lock');
    return lock?.isLocked === true ? lock : null;
}

/**
 * Whether a menu item, crumb or search result may be opened under a console
 * lock. One without a route (an action of its own) may not: nothing says where
 * it leads.
 *
 * @param {Object|null} lock from `activeLock`
 * @param {Object} item
 */
export function isOpenUnderLock(lock, item) {
    if (!lock) {
        return true;
    }
    if (!item?.route) {
        return false;
    }
    const { route, models } = routeTarget(item);
    return lock.allows(route, models);
}

/**
 * Whether the router is on `route` or one of its children.
 */
export function isRouteActive(router, route) {
    if (!route) {
        return false;
    }

    // On the route or beneath it: `settings.accounting` is not active on `settings.accounting-sync`.
    const current = String(router.currentRouteName || '');
    return current === route || current.startsWith(`${route}.`);
}

/**
 * Whether the router is on a menu item's page. Items that share a `*.virtual`
 * route are told apart by their slug (and `view`, when the item has one);
 * other items are active on their route or beneath it (`isRouteActive`).
 *
 * @param {Object} router
 * @param {Object} item
 */
export function isItemActive(router, item) {
    if (!item?.slug || !isVirtualRoute(item.route)) {
        return isRouteActive(router, item?.route);
    }

    const current = router.currentRoute;
    if (router.currentRouteName !== item.route || !current) {
        return false;
    }

    const { slug, section } = current.params ?? {};
    return slug === item.slug && (!item.view || current.queryParams?.view === item.view) && (!section || !item.section || section === item.section);
}

/**
 * The modifier-key symbol for shortcut hints: ⌘ on Apple platforms, Ctrl
 * elsewhere.
 *
 * @param {String} [platform] defaults to the browser's platform
 */
export function modifierKeyLabel(platform = window.navigator.platform) {
    return /mac|iphone|ipad/i.test(platform) ? '⌘' : 'Ctrl ';
}

/**
 * Whether a keyboard event carries the platform's command modifier.
 */
export function hasCommandModifier(event) {
    return event.metaKey || event.ctrlKey;
}

/**
 * Whether a keyboard event comes from somewhere the user is typing.
 */
export function isTypingTarget(target) {
    if (!target || !target.tagName) {
        return false;
    }

    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable === true;
}

/**
 * A known tone, or `info` for anything else.
 */
export function normalizeTone(tone) {
    return TONES.includes(tone) ? tone : 'info';
}

/**
 * The dock's view of a header menu item. ember-core's menu items gain the
 * optional `color`, `status`, `badge`, `shortcut` and `group`; every one of
 * them has a default here so an item registered before they existed still
 * renders.
 *
 * @param {Object} item a header menu item
 * @param {Number} index its position in the dock
 * @param {Object} [options]
 * @param {Array} [options.lockedIds]
 * @param {String} [options.modifierKey]
 */
/**
 * The colour token of each first-party module, used when its menu item declares
 * no `color`. Values are theme-aware tokens from `styles/tokens.css`.
 */
export const MODULE_COLOR_TOKENS = {
    'fleet-ops': 'fleet-ops',
    storefront: 'storefront',
    ledger: 'ledger',
    pallet: 'pallet',
    iam: 'iam',
    developers: 'developers',
    'registry-bridge': 'extensions',
};

/** The module's declared colour, else its token, else null (the accent). */
export function moduleColor(item) {
    if (item.color) {
        return item.color;
    }
    const token = MODULE_COLOR_TOKENS[item.id];
    return token ? `var(--fb-mod-${token})` : null;
}

/**
 * The module (a header menu item) a page belongs to: the item whose route is the
 * page's route or an ancestor of it, else whose URL starts the page's URL (a split
 * pane knows only its URL). The longest match wins, so a nested module beats its parent.
 * Shortcuts are skipped. Null when no module owns the page.
 */
export function moduleForPage(universe, router, { route, url } = {}) {
    const path = typeof url === 'string' ? url.split(/[?#]/)[0] : null;
    let best = null;
    let bestLength = 0;
    for (const item of universe?.headerMenuItems ?? []) {
        if (!item?.route || item._isShortcut) {
            continue;
        }
        let length = 0;
        if (typeof route === 'string' && (route === item.route || route.startsWith(`${item.route}.`))) {
            length = item.route.length;
        } else if (path && !route) {
            const prefix = moduleUrl(router, item.route);
            if (prefix && (path === prefix || path.startsWith(`${prefix}/`))) {
                length = prefix.length;
            }
        }
        if (length > bestLength) {
            best = item;
            bestLength = length;
        }
    }
    return best;
}

function moduleUrl(router, route) {
    try {
        return router?.urlFor?.(route) ?? null;
    } catch (_) {
        return null;
    }
}

/** What a taskbar tab shows for its module: its dock icon, tinted with its colour. */
export function moduleMark(item) {
    if (!item) {
        return null;
    }
    return {
        title: item.title,
        icon: item.icon || 'circle-dot',
        iconPrefix: item.iconPrefix,
        iconComponent: item.iconComponent,
        iconComponentOptions: item.iconComponentOptions,
        color: moduleColor(item),
    };
}

export function dockEntry(item, index, { lockedIds = [], modifierKey = modifierKeyLabel() } = {}) {
    const status = item.status ? { tone: normalizeTone(item.status.tone), text: item.status.text } : null;
    const shortcut = item.shortcut || (index < 9 ? `${modifierKey}${index + 1}` : null);

    return {
        item,
        id: item.id,
        title: item.title,
        icon: item.icon || 'circle-dot',
        iconPrefix: item.iconPrefix,
        iconComponent: item.iconComponent,
        iconComponentOptions: item.iconComponentOptions,
        color: moduleColor(item),
        status,
        badge: item.badge === undefined || item.badge === null ? null : String(item.badge),
        shortcut,
        keyShortcuts: index < 9 ? `Meta+${index + 1} Control+${index + 1}` : null,
        group: item.group || null,
        route: item.route,
        locked: lockedIds.includes(item.id),
        label: status ? `${item.title}, ${status.text}` : item.title,
    };
}

/**
 * Modules that always sit at the bottom of the dock, below every other, and
 * cannot be reordered: Extensions (registry-bridge), where new modules come from.
 */
export const DOCK_PINNED_LAST = Object.freeze(['registry-bridge']);

export function isDockPinned(id) {
    return DOCK_PINNED_LAST.includes(id);
}

/**
 * The same list with the pinned modules moved to its end (in `DOCK_PINNED_LAST`
 * order). `idOf` reads an element's id; by default the element is the id.
 */
export function pinDockLast(list, idOf = (element) => element) {
    const pinned = DOCK_PINNED_LAST.map((id) => list.find((element) => idOf(element) === id)).filter((element) => element !== undefined);
    return [...list.filter((element) => !isDockPinned(idOf(element))), ...pinned];
}

/**
 * Whether a page or panel is shown: its `visible` flag, or what its `visible` function returns (read on each
 * render, so it may follow tracked state, e.g. Storefront's store or network context). Shown when it has neither.
 */
export function isShown(entry) {
    const visible = entry?.visible;
    if (typeof visible === 'function') {
        try {
            return visible(entry) !== false;
        } catch (_) {
            return true;
        }
    }
    return visible !== false;
}

/**
 * Whether the user may see a menu item: items without a `permission` always,
 * otherwise as `abilities` says. An ability that is not defined (it throws)
 * counts as allowed, as in the classic header.
 */
export function isPermitted(abilities, item) {
    if (!item.permission || !hasMethod(abilities, 'can')) {
        return true;
    }

    try {
        return abilities.can(item.permission) !== false;
    } catch (_) {
        return true;
    }
}

/** Sections by the names extensions still register under, in Fleet-Ops: what is now Resources was Management. */
const FORMER_SECTIONS = Object.freeze({ management: 'resources' });

/** The panel a loose item's `section` names: its slug is the section's (`settings`), with the module's id before it or not. */
function sectionGroup(sections, moduleId, section) {
    if (!section) {
        return null;
    }
    const find = (name) => sections.find(({ slug, group }) => slug === name || slug === `${moduleId}-${name}` || group.items.some((item) => item._isPanelItem && item.section === name));
    return (find(section) ?? find(FORMER_SECTIONS[section]))?.group ?? null;
}

/**
 * A menu item an extension registered with only a component is a page of the module's `virtual` route
 * (`/:section/:slug`), as the classic sidebar opened it.
 */
function withPage(universe, moduleId, item) {
    if (item.route || !item.component || !item.slug || typeof item.onClick === 'function' || typeof item.action === 'function') {
        return item;
    }
    const module = (universe.headerMenuItems || []).find((entry) => entry.id === moduleId && !entry._isShortcut);
    return { ...item, route: `${module?.route ?? `console.${moduleId}`}.virtual`, routeParams: item.section ? [item.section, item.slug] : [item.slug] };
}

/**
 * The pages a module registers for its dock flyout: each menu panel of the
 * `engine:<id>` registry as a titled group, then any loose menu items as an
 * untitled one. A loose item naming a `section` that is one of those groups (an
 * extension's settings page, say) goes at the end of that group instead.
 *
 * Engines fill that registry when they boot, which is after the user first
 * opens them; until then (and for engines that never use it) the pages are
 * the module's header shortcuts, registered at console boot with the header
 * item itself. Returns an empty list when there are neither.
 *
 * @param {Object} universe
 * @param {String} moduleId
 * @param {Object} [abilities] hides shortcuts the user lacks the permission for
 * @returns {Array<{title: String|null, items: Array}>}
 */
export function modulePages(universe, moduleId, abilities = null) {
    const menuService = universe.menuService;
    const registry = `engine:${moduleId}`;
    const groups = [];
    const sections = [];
    const shown = (items) => (items || []).filter((item) => isShown(item) && isPermitted(abilities, item));

    if (hasMethod(menuService, 'getMenuPanels')) {
        for (const panel of menuService.getMenuPanels(registry) || []) {
            if (!isShown(panel)) {
                continue;
            }
            const items = shown(panel.items);
            if (items.length) {
                groups.push({ title: panel.title || null, items });
                sections.push({ slug: String(panel.slug ?? ''), group: groups[groups.length - 1] });
            }
        }
    }

    if (hasMethod(menuService, 'getMenuItems')) {
        const registered = shown((menuService.getMenuItems(registry) || []).filter((item) => !item._isPanelItem)).map((item) => withPage(universe, moduleId, item));
        const loose = registered.filter((item) => {
            const home = sectionGroup(sections, moduleId, item.section);
            home?.items.push(item);
            return !home;
        });
        if (loose.length) {
            groups.push({ title: null, items: loose });
        }
    }

    if (!groups.length) {
        const shortcuts = (universe.headerMenuItems || []).filter((item) => item._isShortcut && item._parentId === moduleId && isPermitted(abilities, item));
        if (shortcuts.length) {
            groups.push({ title: null, items: shortcuts });
        }
    }

    return groups;
}

/**
 * Keeps only the groups' items whose title contains `query` (case-insensitive),
 * dropping groups left empty. An empty query returns the groups unchanged.
 */
export function filterGroups(groups, query) {
    const needle = String(query || '')
        .trim()
        .toLowerCase();
    if (!needle) {
        return groups;
    }

    return groups.map((group) => ({ ...group, items: group.items.filter((item) => String(item.title).toLowerCase().includes(needle)) })).filter((group) => group.items.length > 0);
}

/**
 * Moves focus within `elements` by `step` from whichever one has it, wrapping
 * at both ends. With no focused element it focuses the first (step > 0) or the
 * last (step < 0). `Infinity` / `-Infinity` jump to the end / start. An element that
 * is not shown (a row for phones only) cannot take focus, and is passed over.
 *
 * @returns {HTMLElement|null} the element focused
 */
export function moveFocus(elements, step) {
    const list = [...elements].filter((element) => element.getClientRects().length > 0);
    if (!list.length) {
        return null;
    }

    let next;
    if (step === Infinity) {
        next = list.length - 1;
    } else if (step === -Infinity) {
        next = 0;
    } else {
        const current = list.indexOf(document.activeElement);
        if (current === -1) {
            next = step > 0 ? 0 : list.length - 1;
        } else {
            next = (current + step + list.length) % list.length;
        }
    }

    list[next].focus();
    return list[next];
}

/**
 * Initials for an avatar: the first letter of the first two words.
 */
export function initials(name) {
    return String(name || '')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word.charAt(0).toUpperCase())
        .join('');
}
