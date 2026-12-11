import { modifier } from 'ember-modifier';
import { shellState } from '../services/shell';

/**
 * Asks for a window frame (D) while the element is rendered inside the canvas
 * page's window body: `<Layout::Section::Body {{window-claim}}>`.
 *
 * Page layouts that belong in a window (tables, settings, forms) carry it; map
 * pages do not, so they stay windowless over the backdrop. The same layout
 * rendered elsewhere (in a record sheet, a split pane, the classic shell) is not
 * inside `.fb-window-body` and claims nothing, though it is still marked
 * `data-window-claim`. `{{window-claim false}}` turns it off.
 */
export default modifier(function windowClaim(element, [enabled = true]) {
    if (!enabled) {
        return;
    }

    // Marks the page as one that belongs in a window wherever it renders: a
    // split's right window (C2) looks for the mark to tell a window page from a map page.
    element.setAttribute('data-window-claim', '');
    if (!element.closest('.fb-window-body')) {
        return () => element.removeAttribute('data-window-claim');
    }

    const claim = shellState.claimWindow(element);
    return () => {
        element.removeAttribute('data-window-claim');
        shellState.releaseWindow(claim);
    };
});
