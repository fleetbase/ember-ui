import Component from '@glimmer/component';
import { getOwner } from '@ember/application';
import { renderRootOf } from '../../../utils/split-pane';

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
        // The canvas of this page's own application instance: a split pane has its own.
        return renderRootOf(getOwner(this)).querySelector('.fb-canvas-center-slot');
    }
}
