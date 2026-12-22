import Component from '@glimmer/component';
import { shellState } from '../../services/shell';

/**
 * `Layout::OverlaySheet` — a form or record panel that is a `Sheet` on the canvas and the
 * right-hand `Overlay` in the classic layout, for pages that open their own panel rather
 * than a `Layout::Resource::Panel`.
 *
 * ```hbs
 * <Layout::OverlaySheet @title={{this.title}} @width="lg" @classicWidth="600px" @resizable={{true}} @onClose={{this.close}}>
 *     <:header>identity: avatar, title, meta</:header>
 *     <:actions>header buttons</:actions>
 *     <:body>…</:body>
 *     <:footer>…</:footer>
 * </Layout::OverlaySheet>
 * ```
 *
 * - `@title` the sheet's accessible name and spine label (the `:header` block shows the heading)
 * - `@width` a `Sheet` width (`sm` | `md` | `lg` | `xl` | px | CSS length) on the canvas;
 *   `@classicWidth` the Overlay width in the classic layout (falls back to `@width`)
 * - `@resizable`, `@minWidth`, `@maxWidth` as on `Sheet` (`@minWidth` also bounds the Overlay)
 * - `@onClose` the close (×) button and Escape
 * - `@bodyClass` on the body wrapper in both layouts; `@headerClass` on the header row
 * - `@backdrop` the classic Overlay dims the page behind it; `@overlayClass` on the classic Overlay
 * - `:footer` sits in the sheet's footer row, which brings its padding (as the classic footer does)
 * - `@layout` (`canvas` | `classic`) overrides the shell layout (tests)
 */
export default class LayoutOverlaySheetComponent extends Component {
    get isCanvas() {
        if (this.args.layout) {
            return this.args.layout === 'canvas';
        }
        return shellState.isCanvas;
    }

    get classicWidth() {
        return this.args.classicWidth ?? this.args.width ?? '600px';
    }
}
