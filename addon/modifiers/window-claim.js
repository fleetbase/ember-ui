import { modifier } from 'ember-modifier';
import { shellState } from '../services/shell';

/**
 * Asks for a window frame (D) while the element is rendered inside the canvas
 * page's window body: `<Layout::Section::Body {{window-claim}}>`.
 *
 * Page layouts that belong in a window (tables, settings, forms) carry it; map
 * pages do not, so they stay windowless over the backdrop. The same layout
 * rendered elsewhere (in a record sheet, a split pane, the classic shell) is not
 * inside `.fb-window-body` and claims nothing. `{{window-claim false}}` turns it off.
 */
export default modifier(function windowClaim(element, [enabled = true]) {
    if (!enabled || !element.closest('.fb-window-body')) {
        return;
    }

    shellState.claimWindow();
    return () => shellState.releaseWindow();
});
