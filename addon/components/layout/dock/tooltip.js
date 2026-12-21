import Component from '@glimmer/component';
import { action } from '@ember/object';

/** Gap between a dock item and its tooltip, in px. */
export const TOOLTIP_GAP = 10;

/**
 * `Layout::Dock::Tooltip` — the module's name, ⌘ shortcut and status, shown
 * beside the hovered or focused dock item (`@anchor`), centred on it: to its
 * right, or to its left when `@side` is `'left'` (a dock on the right edge). It
 * is fixed positioned so the dock's own overflow never clips it, and the item
 * points at it with `aria-describedby`.
 *
 * It is a popover, so it shows above the module menu and the windows, which are
 * stacked over the dock.
 *
 * Where popovers are not supported, the dock's frosted glass (`backdrop-filter`) makes the dock, not the
 * viewport, the box a fixed tooltip is placed in. So the tooltip is placed,
 * measured, and moved by however far it landed from where it was meant to be.
 */
export default class LayoutDockTooltipComponent extends Component {
    get side() {
        return this.args.side === 'left' ? 'left' : 'right';
    }

    @action place(element) {
        if (!this.args.anchor) {
            return;
        }

        // Above the menu and the windows, whatever stacking context the dock is in.
        if (typeof element.showPopover === 'function' && !element.matches(':popover-open')) {
            element.showPopover();
        }

        const onLeft = this.side === 'left';
        const rect = this.args.anchor.getBoundingClientRect();
        const top = rect.top + rect.height / 2;
        // Opening to the left, `left` is where its right edge goes (the CSS shifts it back by its width).
        const left = onLeft ? rect.left - TOOLTIP_GAP : rect.right + TOOLTIP_GAP;
        element.style.setProperty('top', `${top}px`);
        element.style.setProperty('left', `${left}px`);

        // A scaled ancestor moves it by its CSS pixels times the scale, read off
        // the item: its whole-pixel size, where the tooltip's would be rounded.
        const anchor = this.args.anchor;
        const scaleX = anchor.offsetWidth ? rect.width / anchor.offsetWidth : 1;
        const scaleY = anchor.offsetHeight ? rect.height / anchor.offsetHeight : 1;
        const placed = element.getBoundingClientRect();
        const dy = placed.top + placed.height / 2 - top;
        const dx = (onLeft ? placed.right : placed.left) - left;
        if (dx !== 0 || dy !== 0) {
            element.style.setProperty('top', `${top - dy / (scaleY || 1)}px`);
            element.style.setProperty('left', `${left - dx / (scaleX || 1)}px`);
        }
    }
}
