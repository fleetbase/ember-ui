/**
 * The stacking layers from `styles/tokens.css` (B4), for code that has to set
 * a z-index itself rather than through CSS: modals, which stack, and anything
 * positioned inline.
 *
 * The fallbacks are the same numbers as the tokens, for a page that has not
 * loaded the stylesheet.
 */
export const LAYERS = Object.freeze({
    canvas: 0,
    content: 1,
    chrome: 2,
    sheet: 10,
    floating: 20,
    overlay: 800,
    popover: 1000,
    modal: 1060,
    'modal-step': 10,
    'modal-popover': 9999,
    toast: 10000,
});

/**
 * A layer's z-index, read from its `--fb-z-<name>` token.
 *
 * @param {String} name one of `LAYERS`
 * @param {Element} [element] where to resolve the token (default: the document root)
 * @returns {Number}
 */
export function layerZIndex(name, element) {
    const fallback = LAYERS[name] ?? 0;
    if (typeof getComputedStyle !== 'function') {
        return fallback;
    }

    const value = parseInt(getComputedStyle(element ?? document.documentElement).getPropertyValue(`--fb-z-${name}`), 10);
    return Number.isFinite(value) ? value : fallback;
}

/**
 * The z-index of the modal at a position in the stack (0 for the first).
 *
 * @param {Number} index
 * @returns {Number}
 */
export function modalZIndex(index = 0) {
    return layerZIndex('modal') + Math.max(0, index) * layerZIndex('modal-step');
}
