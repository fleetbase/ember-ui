import Component from '@glimmer/component';
import { getOwner } from '@ember/application';
import { isSplitPane, renderRootOf } from '../../../utils/split-pane';
import { paneCenterSlot } from '../../../utils/pane-center-slot';

/**
 * `Layout::Canvas::CenterSlot` — renders its block in the canvas' centred top-row
 * slot (`.fb-canvas-center-slot`, level with the context bar and top bar), where
 * the mockups put a page's view switch. Outside a canvas, or when there is no
 * slot, the block renders in place.
 *
 * `@slot` overrides the element to render into (tests).
 */
export default class LayoutCanvasCenterSlotComponent extends Component {
    get target() {
        if (this.args.slot !== undefined) {
            return this.args.slot;
        }
        const owner = getOwner(this);
        // A split pane's page: the main top row, where the pane's place was lent to it.
        if (isSplitPane(owner)) {
            return paneCenterSlot(owner) ?? renderRootOf(owner).querySelector('.fb-canvas-center-slot');
        }
        return renderRootOf(owner).querySelector('.fb-canvas-center-slot');
    }
}
