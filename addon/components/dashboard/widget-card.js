import Component from '@glimmer/component';

/**
 * Single card in the widget picker.
 *
 *   <Dashboard::WidgetCard @widget={{w}} @addedCount={{count}}
 *                          @isAdding={{adding}} @onAdd={{fn}}
 *                          @onHover={{fn}} @onUnhover={{fn}} />
 */
export default class DashboardWidgetCardComponent extends Component {
    get isAdded() {
        return (this.args.addedCount ?? 0) > 0;
    }

    get isDefault() {
        return Boolean(this.args.widget?.default);
    }

    /** Whichever icon the registry declared; falls back to a neutral puzzle. */
    get iconName() {
        return this.args.widget?.icon || 'puzzle-piece';
    }

    /** Avoid rendering an empty badge row when there's nothing to show. */
    get hasBadges() {
        return this.isDefault || this.isAdded;
    }

    /**
     * Compact inline "Added" indicator: "Added" for 1, "Added ×N" for more. Only rendered inside
     * `{{#if this.isAdded}}`, which already means addedCount is a number greater than zero — hence
     * no default here; `undefined > 1` would read "Added" anyway.
     */
    get addedShortBadge() {
        const n = this.args.addedCount;
        return n > 1 ? `Added ×${n}` : 'Added';
    }

    /** Subtle Tailwind chip colour driven by the registry `category`. */
    get iconAccent() {
        const category = (this.args.widget?.category ?? '').toLowerCase();
        switch (category) {
            case 'kpi tiles':
            case 'kpi':
                return 'bg-ok-subtle text-ok';
            case 'analytics':
                return 'bg-info-subtle text-info';
            case 'maps':
                return 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300';
            case 'legacy':
                return 'bg-warn-subtle text-warn';
            default:
                return 'bg-subtle text-muted';
        }
    }
}
