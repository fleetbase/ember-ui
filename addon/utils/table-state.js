import { set } from '@ember/object';

/**
 * A table's column state, kept per table: which columns are hidden, pinned
 * (`sticky`) and how wide, the column order, and the row density.
 *
 * `{ columns: { [key]: { hidden, sticky, width } }, order: [key], density }`,
 * where `width` is pixels or `'auto'` (fit to content).
 *
 * The state is applied over the column objects every time they are computed,
 * because a controller getter may rebuild them.
 */

export const DENSITIES = Object.freeze(['comfortable', 'compact']);
export const DEFAULT_DENSITY = 'comfortable';

/**
 * A key that survives the column objects being rebuilt.
 */
export function columnKey(column) {
    return column?.id ?? column?.valuePath ?? column?.label;
}

/** `true`/`'left'` → 'left', `'right'` → 'right', anything else → null. */
export function pinOf(column) {
    if (column?.sticky === true || column?.sticky === 'left') {
        return 'left';
    }

    return column?.sticky === 'right' ? 'right' : null;
}

export function emptyTableState() {
    return { columns: {}, order: [], density: DEFAULT_DENSITY };
}

/** A saved state, with anything malformed dropped. */
export function normalizeTableState(state) {
    const normalized = emptyTableState();

    if (!state || typeof state !== 'object') {
        return normalized;
    }

    if (state.columns && typeof state.columns === 'object') {
        for (const [key, entry] of Object.entries(state.columns)) {
            if (!entry || typeof entry !== 'object') {
                continue;
            }

            const clean = {};
            if (typeof entry.hidden === 'boolean') clean.hidden = entry.hidden;
            if (entry.sticky === 'left' || entry.sticky === 'right' || entry.sticky === false) clean.sticky = entry.sticky;
            if ((typeof entry.width === 'number' && entry.width > 0) || entry.width === 'auto') clean.width = entry.width;
            normalized.columns[key] = clean;
        }
    }

    if (Array.isArray(state.order)) {
        normalized.order = state.order.filter((key) => typeof key === 'string');
    }

    if (DENSITIES.includes(state.density)) {
        normalized.density = state.density;
    }

    return normalized;
}

/**
 * Orders columns by a saved key order. Columns the order does not mention
 * keep their place relative to their neighbours: each one follows the
 * column it followed before.
 */
export function orderColumns(columns, order = []) {
    if (!order.length) {
        return [...columns];
    }

    const known = columns.filter((column) => order.includes(columnKey(column)));
    known.sort((a, b) => order.indexOf(columnKey(a)) - order.indexOf(columnKey(b)));

    const result = [...known];
    columns.forEach((column, index) => {
        if (order.includes(columnKey(column))) {
            return;
        }

        const previous = columns[index - 1];
        const at = previous ? result.indexOf(previous) : -1;
        result.splice(at + 1, 0, column);
    });

    return result;
}

/** Each column's own `hidden`, `sticky` and `width`, before any state was applied. */
const ORIGINALS = new WeakMap();

function originalOf(column) {
    if (!ORIGINALS.has(column)) {
        ORIGINALS.set(column, { hidden: Boolean(column.hidden), sticky: column.sticky ?? false, width: column.width });
    }

    return ORIGINALS.get(column);
}

/**
 * Applies a state to the columns and returns them in its order. A column the
 * state says nothing about gets back its own `hidden`, `sticky` and `width`.
 *
 * Inside a getter (`notify: false`) the properties are assigned plainly:
 * setting a tracked value while rendering is an error. From an action
 * (`notify: true`) they are set with `set`, so cells already on screen see
 * the change.
 *
 * @param {Array} columns
 * @param {Object} state
 * @param {Object} [options]
 * @param {Boolean} [options.notify]
 * @returns {Array}
 */
export function applyTableState(columns, state, { notify = false } = {}) {
    const { columns: entries, order } = normalizeTableState(state);
    const assign = notify ? set : (column, key, value) => (column[key] = value);

    for (const column of columns) {
        const wanted = { ...originalOf(column), ...entries[columnKey(column)] };

        if (Boolean(column.hidden) !== wanted.hidden) assign(column, 'hidden', wanted.hidden);
        if (pinOf(column) !== pinOf({ sticky: wanted.sticky })) assign(column, 'sticky', wanted.sticky);
        if (column.width !== wanted.width) assign(column, 'width', wanted.width);
    }

    return orderColumns(columns, order);
}

/**
 * Records one change to a column in a state and returns the new state.
 * `change` is `{ hidden }`, `{ sticky }` (`'left'`, `'right'` or `false`) or
 * `{ width }`.
 */
export function updateColumnState(state, column, change) {
    const next = normalizeTableState(state);
    const key = columnKey(column);

    next.columns = { ...next.columns, [key]: { ...next.columns[key], ...change } };
    return next;
}

/**
 * Moves a column one place left (-1) or right (+1) among the visible columns
 * and returns the new state, with the full order recorded.
 */
export function moveColumnState(state, columns, column, direction) {
    const next = normalizeTableState(state);
    const keys = columns.map(columnKey);
    const visible = columns.filter((candidate) => !candidate.hidden).map(columnKey);
    const key = columnKey(column);
    const position = visible.indexOf(key);
    const target = visible[position + direction];

    if (position === -1 || target === undefined) {
        return next;
    }

    const from = keys.indexOf(key);
    const to = keys.indexOf(target);
    keys.splice(from, 1);
    keys.splice(to, 0, key);
    next.order = keys;
    return next;
}

/** True when two states would render the same table. */
export function sameTableState(a, b) {
    return canonical(a) === canonical(b);
}

function canonical(state) {
    const { columns, order, density } = normalizeTableState(state);
    const entries = Object.keys(columns)
        .sort()
        .map((key) => [
            key,
            Object.keys(columns[key])
                .sort()
                .map((field) => [field, columns[key][field]]),
        ])
        .filter(([, fields]) => fields.length);

    return JSON.stringify({ entries, order, density });
}
