import { isSettingsRoute } from './settings-page';

/**
 * The page a route belongs to: its name up to its first `index`, so a list and
 * the records opened over it as sheets (`drivers.index`, `drivers.index.details`)
 * are one page; a route without an `index` is a page of its own.
 *
 * @param {String} routeName e.g. `console.fleet-ops.management.drivers.index.details`
 * @returns {String} e.g. `console.fleet-ops.management.drivers.index`
 */
export function pageKeyOf(routeName) {
    const parts = String(routeName ?? '').split('.');
    const index = parts.indexOf('index');
    return (index === -1 ? parts : parts.slice(0, index + 1)).join('.');
}

const FORM_PAGE = /(^|\.)account(\.|$)/;

/** The skeletons a window can draw (`Skeleton::Window`). */
export const WINDOW_SKELETONS = ['table', 'form', 'settings', 'panel', 'timeline', 'week'];

/** Pages that registered a shape of their own, by route. */
const registered = new Map();

/**
 * Give a page a skeleton of its own: while a window goes to `route` or a route
 * within it, it draws `view` instead of the table, e.g. a scheduler's timeline.
 *
 * @param {String} route e.g. `console.fleet-ops.operations.scheduler.index`
 * @param {String} view One of `WINDOW_SKELETONS`
 * @returns {Function} Undoes the registration
 */
export function registerWindowSkeleton(route, view) {
    if (!route || !WINDOW_SKELETONS.includes(view)) {
        return () => {};
    }
    registered.set(route, view);
    return () => {
        if (registered.get(route) === view) {
            registered.delete(route);
        }
    };
}

/**
 * The skeleton a route registered: its own, or the nearest route it is within.
 *
 * @param {String} routeName
 * @returns {String|null}
 */
export function registeredWindowSkeleton(routeName) {
    let best = null;
    let bestLength = 0;
    for (const [route, view] of registered) {
        if ((routeName === route || String(routeName ?? '').startsWith(`${route}.`)) && route.length > bestLength) {
            best = view;
            bestLength = route.length;
        }
    }
    return best;
}

/**
 * Which skeleton a window shows while `transition` brings it a new page: the
 * one its route registered (`registerWindowSkeleton`), else `settings` for
 * settings pages (and registered settings scopes, `registerSettingsScope`), `form` for account pages and `table` (the window's full-bleed table) for the rest. Null when the window keeps its page: only the query
 * changes, a sheet opens or closes over the same list, or the page is the home
 * page, a map behind the windows.
 *
 * @param {Transition} transition
 * @param {Function} [isHomeRoute] `(routeName) => Boolean`
 * @returns {String|null}
 */
export function windowSkeletonView(transition, isHomeRoute = () => false) {
    const to = transition?.to?.name;
    if (!to || transition.queryParamsOnly) {
        return null;
    }

    const from = transition.from?.name;
    if (from && pageKeyOf(from) === pageKeyOf(to)) {
        return null;
    }

    if (isHomeRoute(to)) {
        return null;
    }

    return registeredWindowSkeleton(to) ?? (isSettingsRoute(to) ? 'settings' : FORM_PAGE.test(to) ? 'form' : 'table');
}
