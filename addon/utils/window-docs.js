/**
 * The guide each window's 📖 opens beside it: engines register a docs slug for a route and
 * everything under it (`registerWindowDocs('console.fleet-ops.management.drivers',
 * 'fleet-ops/resources/drivers/overview')`). A route without one opens the docs home.
 */
const registry = new Map();

/** Register the guide for `route` and the routes under it. */
export function registerWindowDocs(route, slug) {
    if (route && slug) {
        registry.set(route, slug);
    }
}

/** Forget every registration (tests). */
export function resetWindowDocs() {
    registry.clear();
}

/** The guide for `routeName`: the registration of the route or its nearest ancestor, else null. */
export default function windowDocsFor(routeName) {
    let route = routeName ?? '';
    while (route) {
        if (registry.has(route)) {
            return registry.get(route);
        }
        const dot = route.lastIndexOf('.');
        route = dot === -1 ? '' : route.slice(0, dot);
    }
    return null;
}
