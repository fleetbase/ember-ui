import Component from '@glimmer/component';
import { getOwner } from '@ember/application';
import { action } from '@ember/object';
import { optionalService } from '../../../utils/shell';

/** How many actions show on the bar when none is marked `inline`. */
export const DEFAULT_INLINE = 2;

/** At most this many records open as tabs at once. */
export const MAX_TABS = 10;

/**
 * `Layout::Resource::SelectionBar` — the dark "3 selected" bar a canvas table's
 * header shows while rows are checked (S1).
 *
 * The bulk actions marked `inline: true` (else the first two) are buttons on the
 * bar; the rest sit under "More". "Open as N tabs" opens each selected record in
 * a background workspace tab, through the first column that links to a route.
 * × clears the selection.
 *
 * Arguments:
 * - `@table` — the `Table` instance (`selectedRows`, `untoggleSelected`).
 * - `@actions` — the bulk actions: `{ label | text, fn, permission?, inline?, separator? }`.
 * - `@columns` — the table columns; the first with a `route` opens tabs.
 */
export default class LayoutResourceSelectionBarComponent extends Component {
    get owner() {
        return getOwner(this);
    }

    get selectedRows() {
        return this.args.table?.selectedRows ?? [];
    }

    get count() {
        return this.selectedRows.length;
    }

    get availableActions() {
        return (this.args.actions ?? []).filter((item) => item && !item.separator);
    }

    allowed(item) {
        if (!item.permission) {
            return true;
        }
        const abilities = optionalService(this.owner, 'abilities');
        return abilities ? abilities.can(item.permission) !== false : true;
    }

    get inlineActions() {
        const actions = this.availableActions;
        const marked = actions.filter((item) => item.inline === true);
        const chosen = marked.length ? marked : actions.slice(0, DEFAULT_INLINE);
        return chosen.map((item) => ({ item, label: item.label ?? item.text, disabled: !this.allowed(item) }));
    }

    get moreActions() {
        const inline = this.inlineActions.map((entry) => entry.item);
        return this.availableActions
            .filter((item) => !inline.includes(item))
            .map((item) => ({ label: item.label ?? item.text, disabled: !this.allowed(item), action: () => this.run(item) }));
    }

    get linkColumn() {
        return (this.args.columns ?? []).find((column) => typeof column.route === 'string' && column.route) ?? null;
    }

    get workspace() {
        return optionalService(this.owner, 'workspace');
    }

    get canOpenTabs() {
        return Boolean(this.linkColumn && typeof this.workspace?.openTab === 'function' && this.count <= MAX_TABS);
    }

    @action run(item) {
        if (typeof item.fn === 'function') {
            return item.fn();
        }
    }

    @action openAsTabs() {
        const { route, valuePath } = this.linkColumn;
        for (const row of this.selectedRows) {
            const title = valuePath ? row[valuePath] : undefined;
            this.workspace.openTab(route, { models: [row], title, background: true });
        }
    }

    @action clear() {
        // The bar only renders with a selection, so there is a table.
        this.args.table.untoggleSelected?.();
    }
}
