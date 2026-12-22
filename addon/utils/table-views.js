import generateUuid from './generate-uuid';
import { normalizeTableState } from './table-state';

/**
 * Where a table's column state and saved views are kept.
 *
 * Everything is keyed by the table's registry key (`@persistKey`, else
 * `@registry`, on `Layout::Resource::Tabular`). Components talk to an adapter
 * with the shape of `OptionTableViewsAdapter` below, so the storage can be
 * swapped (`@viewsAdapter`) without touching them; the view methods are async
 * for that reason, so a server-backed adapter can drop in.
 *
 * This default adapter keeps:
 * - column state and private views as user options (`currentUser.setOption`);
 * - views shared with the team in the company's `options.table_views`, saved
 *   with the company record. That needs permission to update the company, and
 *   every shared view of every table lives in one JSON column, so it is a
 *   stopgap until there is a `table_views` table on the server.
 *
 * A view: `{ id, name, shared, owner, filters, table, sort }`, where
 * `filters` holds the set filter query params (the AND/OR tree param among
 * them), `table` a column state and `sort` the sort param.
 */

export const TABLE_STATE_OPTION = 'table-state';
export const TABLE_VIEWS_OPTION = 'table-views';
export const SHARED_TABLE_VIEWS_OPTION = 'table_views';

function plainObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

/** A stored view with anything malformed dropped; null when it has no id or name. */
export function normalizeView(view, shared = false) {
    if (!view || typeof view !== 'object' || typeof view.id !== 'string' || typeof view.name !== 'string') {
        return null;
    }

    return {
        id: view.id,
        name: view.name,
        shared,
        owner: view.owner ?? null,
        filters: { ...plainObject(view.filters) },
        table: normalizeTableState(view.table),
        sort: typeof view.sort === 'string' && view.sort ? view.sort : null,
    };
}

function normalizeViews(list, shared) {
    return (Array.isArray(list) ? list : []).map((view) => normalizeView(view, shared)).filter(Boolean);
}

function stored(view) {
    const { id, name, owner, filters, table, sort } = view;
    return { id, name, owner, filters, table, sort };
}

export class OptionTableViewsAdapter {
    /**
     * @param {Object} options
     * @param {Object} options.currentUser ember-core's `current-user` service
     */
    constructor({ currentUser } = {}) {
        this.currentUser = currentUser;
    }

    get userId() {
        return this.currentUser?.id ?? null;
    }

    get company() {
        const { currentUser } = this;
        const company = currentUser?.company;
        if (company && typeof company.save === 'function') {
            return company;
        }

        return currentUser?.store?.peekRecord?.('company', currentUser.companyId) ?? null;
    }

    /** Whether views can be shared with the team. */
    get canShare() {
        return Boolean(this.company);
    }

    #readOption(name) {
        return plainObject(this.currentUser?.getOption?.(name, {}));
    }

    #writeOption(name, key, value) {
        if (typeof this.currentUser?.setOption !== 'function') {
            return;
        }

        this.currentUser.setOption(name, { ...this.#readOption(name), [key]: value });
    }

    // ------------------------------------------------------------------------
    // Column state
    // ------------------------------------------------------------------------

    loadState(key) {
        return normalizeTableState(this.#readOption(TABLE_STATE_OPTION)[key]);
    }

    saveState(key, state) {
        this.#writeOption(TABLE_STATE_OPTION, key, normalizeTableState(state));
    }

    // ------------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------------

    #privateEntry(key) {
        const entry = plainObject(this.#readOption(TABLE_VIEWS_OPTION)[key]);
        return { views: normalizeViews(entry.views, false), defaultViewId: typeof entry.defaultViewId === 'string' ? entry.defaultViewId : null };
    }

    #writePrivate(key, views, defaultViewId) {
        this.#writeOption(TABLE_VIEWS_OPTION, key, { views: views.map(stored), defaultViewId });
    }

    #sharedViews(key) {
        const options = plainObject(this.company?.options);
        return normalizeViews(plainObject(options[SHARED_TABLE_VIEWS_OPTION])[key], true);
    }

    async #writeShared(key, views) {
        const { company } = this;
        if (!company) {
            throw new Error('Views can only be shared within a company.');
        }

        const options = plainObject(company.options);
        const tables = { ...plainObject(options[SHARED_TABLE_VIEWS_OPTION]), [key]: views.map(stored) };
        const next = { ...options, [SHARED_TABLE_VIEWS_OPTION]: tables };

        if (typeof company.set === 'function') {
            company.set('options', next);
        } else {
            company.options = next;
        }

        await company.save();
    }

    /** `{ views, defaultViewId }`: the user's own views, then the team's. */
    async loadViews(key) {
        const { views, defaultViewId } = this.#privateEntry(key);
        return { views: [...views, ...this.#sharedViews(key)], defaultViewId };
    }

    /**
     * Saves a view (new or changed) where its `shared` flag says, moving it
     * if the flag changed. Returns the saved view.
     */
    async saveView(key, view) {
        const saved = normalizeView({ ...view, id: view.id ?? generateUuid(), owner: view.owner ?? this.userId }, Boolean(view.shared));
        const own = this.#privateEntry(key);
        const shared = this.#sharedViews(key);
        const withoutSaved = (list) => list.filter((candidate) => candidate.id !== saved.id);
        const upsert = (list) => {
            const index = list.findIndex((candidate) => candidate.id === saved.id);
            return index === -1 ? [...list, saved] : list.map((candidate) => (candidate.id === saved.id ? saved : candidate));
        };

        if (saved.shared) {
            await this.#writeShared(key, upsert(shared));
            if (own.views.some((candidate) => candidate.id === saved.id)) {
                this.#writePrivate(key, withoutSaved(own.views), own.defaultViewId);
            }
        } else {
            if (shared.some((candidate) => candidate.id === saved.id)) {
                await this.#writeShared(key, withoutSaved(shared));
            }
            this.#writePrivate(key, upsert(own.views), own.defaultViewId);
        }

        return saved;
    }

    async deleteView(key, viewId) {
        const own = this.#privateEntry(key);
        const shared = this.#sharedViews(key);

        if (shared.some((view) => view.id === viewId)) {
            await this.#writeShared(
                key,
                shared.filter((view) => view.id !== viewId)
            );
        }

        this.#writePrivate(
            key,
            own.views.filter((view) => view.id !== viewId),
            own.defaultViewId === viewId ? null : own.defaultViewId
        );
    }

    /** The user's default view for a table; null clears it. */
    async setDefaultView(key, viewId) {
        const own = this.#privateEntry(key);
        this.#writePrivate(key, own.views, viewId ?? null);
    }
}

/** The default adapter for an owner, or null when there is no current user. */
export function defaultTableViewsAdapter(owner) {
    const currentUser = owner?.lookup?.('service:current-user');
    return currentUser ? new OptionTableViewsAdapter({ currentUser }) : null;
}
