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

const FORM_PAGE = /(^|\.)(settings|account)(\.|$)/;

/**
 * Which skeleton a window shows while `transition` brings it a new page:
 * `form` for settings and account pages, `table` (the window's full-bleed
 * table) for the rest. Null when the window keeps its page: only the query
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

    return FORM_PAGE.test(to) ? 'form' : 'table';
}
