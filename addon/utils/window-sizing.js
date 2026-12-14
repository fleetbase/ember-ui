/**
 * Pages that size their own window. Such a page snaps its window to the zone it
 * needs (a step's column, say) and keeps it there: its window has no snap menu,
 * no double-click to fill, and its bar does not drag to another zone.
 */
const registry = new Set();

/**
 * Size the windows of `route` (and the routes under it) from the page.
 *
 * @param {String} route e.g. 'console.fleet-ops.operations.orchestrator'
 */
export function registerPageSizedWindow(route) {
    if (route) {
        registry.add(route);
    }
}

/** Forget every registration (tests). */
export function resetPageSizedWindows() {
    registry.clear();
}

/** Whether `routeName`, or a route above it, sizes its own window. */
export default function isPageSizedWindow(routeName) {
    let route = routeName ?? '';
    while (route) {
        if (registry.has(route)) {
            return true;
        }
        const dot = route.lastIndexOf('.');
        route = dot === -1 ? '' : route.slice(0, dot);
    }
    return false;
}
