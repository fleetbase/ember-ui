import Component from '@glimmer/component';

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
        return document.querySelector('.fb-canvas-center-slot');
    }
}
