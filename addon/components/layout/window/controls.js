import Component from '@glimmer/component';
import { getOwner } from '@ember/application';
import { windowControlsSlot } from '../../../utils/window-controls';

/**
 * `Layout::Window::Controls` — a page's own controls in its window's bar,
 * between the title and Split, –, ▢ and × (R1). Render it anywhere in the
 * page's template; its block moves into the bar and leaves with the page:
 *
 *     <Layout::Window::Controls @label="Schedule">
 *         <button type="button" class="fb-window-tool">Today</button>
 *     </Layout::Window::Controls>
 *
 * In the split's right window the block goes to the pane header. Without a
 * window bar (the classic layout, a map page) the block renders nowhere, or in
 * place with `@inPlace`. Narrow windows hide it (window.css).
 *
 * Styles for what goes inside: `fb-window-tool` (a bordered button),
 * `fb-window-tool is-icon` (a square ghost button), `fb-window-tool is-primary`,
 * `fb-window-segment` with `fb-window-segment-option` buttons (a segmented
 * control), and `fb-window-label` (a bold label, e.g. the date).
 */
export default class LayoutWindowControlsComponent extends Component {
    get target() {
        return windowControlsSlot(getOwner(this)).element;
    }
}
