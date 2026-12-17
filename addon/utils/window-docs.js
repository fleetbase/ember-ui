/**
 * The guide each window's 📖 opens beside it: engines register a docs slug for a route and
 * everything under it (`registerWindowDocs('console.fleet-ops.management.drivers',
 * 'fleet-ops/resources/drivers/overview')`). A route without one opens the docs home.
 * The slug may be a function of the current route (`(routeInfo) => slug`), for pages that
 * share a route and differ by a param or query param (System admin's `/admin/<group>?view=`).
 */
const registry = new Map();

/** Register the guide for `route` and the routes under it: a slug, or a function of the route returning one. */
export function registerWindowDocs(route, slug) {
    if (route && slug) {
        registry.set(route, slug);
    }
}

/** Forget every registration (tests). */
export function resetWindowDocs() {
    registry.clear();
}

/**
 * The guide for `routeName`: the registration of the route or its nearest ancestor, else null.
 * A function registration is asked with `routeInfo` (the router's current route) and may answer null.
 */
export default function windowDocsFor(routeName, routeInfo = null) {
    let route = routeName ?? '';
    while (route) {
        if (registry.has(route)) {
            const slug = registry.get(route);
            return typeof slug === 'function' ? (slug(routeInfo) ?? null) : slug;
        }
        const dot = route.lastIndexOf('.');
        route = dot === -1 ? '' : route.slice(0, dot);
    }
    return null;
}
