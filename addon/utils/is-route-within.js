/**
 * Whether `currentRouteName` is `route` or one of its child routes.
 *
 * A plain `startsWith` also matches a sibling whose name begins with the same text:
 * `console.ledger.settings.accounting-sync` starts with `console.ledger.settings.accounting`,
 * so both menu items would show as active. Matching on a whole route segment avoids that.
 *
 * @param {string} currentRouteName
 * @param {string} route
 * @return {boolean}
 */
export default function isRouteWithin(currentRouteName, route) {
    if (typeof currentRouteName !== 'string' || typeof route !== 'string' || route === '') {
        return false;
    }

    return currentRouteName === route || currentRouteName.startsWith(`${route}.`);
}
