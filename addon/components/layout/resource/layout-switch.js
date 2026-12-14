import Component from '@glimmer/component';
import { getOwner } from '@ember/application';
import { action } from '@ember/object';
import { isSplitPane, renderRootOf } from '../../../utils/split-pane';
import { paneCenterSlot } from '../../../utils/pane-center-slot';

/**
 * `Layout::Resource::LayoutSwitch` — a resource page's layout choice (table,
 * grid, calendar…), declared as an action button with `layoutSwitch: true`:
 *
 * ```js
 * { id: 'more', layoutSwitch: true, selected: `${this.layout}-view`, icon: 'display', helpText: 'Change layout',
 *   items: [{ id: 'table-view', label: 'Table view', viewLabel: 'Table', icon: 'table-list', onClick }, { id: 'grid-view', … }] }
 * ```
 *
 * An item's `viewLabel` names it on the switch (its `label` names it in the dropdown).
 *
 * On the canvas it is the page's floating view switch, in the top row's centre
 * slot (as the Orders page's), not a dropdown in the table's controls. Anywhere
 * else, with no slot, or without `@enabled`, the block renders: the classic
 * dropdown.
 *
 * `@slot` overrides the element to render into (tests).
 */
export default class LayoutResourceLayoutSwitchComponent extends Component {
    get slot() {
        if (!this.args.enabled) {
            return null;
        }
        if (this.args.slot !== undefined) {
            return this.args.slot;
        }
        const owner = getOwner(this);
        // A split pane's page: the main top row, where the pane's place was lent to it.
        if (isSplitPane(owner)) {
            return paneCenterSlot(owner) ?? renderRootOf(owner)?.querySelector('.fb-canvas-center-slot') ?? null;
        }
        return renderRootOf(owner)?.querySelector('.fb-canvas-center-slot') ?? null;
    }

    get items() {
        return (this.args.button?.items ?? []).filter((item) => item && !item.separator);
    }

    get views() {
        return this.items.map((item, index) => ({ id: item.id ?? `view-${index}`, label: item.viewLabel ?? item.text ?? item.label, icon: item.icon }));
    }

    get selected() {
        return this.args.button?.selected ?? this.views[0]?.id;
    }

    get label() {
        return this.args.button?.helpText ?? this.args.button?.label;
    }

    @action select(id) {
        const index = this.views.findIndex((view) => view.id === id);
        const item = this.items[index];
        const handler = item?.fn ?? item?.onClick;
        if (typeof handler === 'function') {
            handler();
        }
    }
}
