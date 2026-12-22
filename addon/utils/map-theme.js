/**
 * The light or dark look of a map, and the console theme it follows.
 *
 * The console theme lives on `body[data-theme]` (set by the theme service), so a map
 * anywhere (the host, an engine, the storefront) can follow it without a service: one
 * shared MutationObserver tells every subscriber when it flips.
 */

/** The map theme settings: follow the console, or keep one look. */
export const MAP_THEMES = ['auto', 'light', 'dark'];

/**
 * The dark map palette, used when the `--fb-map-*` tokens cannot be read
 * (a page without the console's stylesheet). Matches the dark tokens.
 */
export const FALLBACK_DARK_PALETTE = {
    land: '#1b2333',
    water: '#13233a',
    road: '#2b3750',
    park: '#1a2a2a',
    label: '#9aa7bd',
    halo: '#0f1726',
    border: '#2a3852',
};

const PALETTE_TOKENS = {
    land: '--fb-map-land',
    water: '--fb-map-water',
    road: '--fb-map-road',
    label: '--fb-muted',
    halo: '--fb-surface',
    border: '--fb-border',
};

/**
 * The console theme now: 'dark' when the body says so, else 'light'.
 *
 * @return {String}
 */
export function consoleTheme() {
    return document.body.dataset.theme === 'dark' ? 'dark' : 'light';
}

/**
 * The look a map should have for a theme setting.
 *
 * @param {String} setting 'auto', 'light' or 'dark'; anything else means 'auto'
 * @return {String} 'light' or 'dark'
 */
export function resolveMapTheme(setting = 'auto') {
    if (setting === 'light' || setting === 'dark') {
        return setting;
    }

    return consoleTheme();
}

const subscribers = new Set();
let observer = null;
let lastTheme = null;

function notify() {
    const theme = consoleTheme();

    if (theme === lastTheme) {
        return;
    }

    lastTheme = theme;
    for (const callback of [...subscribers]) {
        callback(theme);
    }
}

/**
 * Call `callback(theme)` each time the console theme flips between light and dark.
 *
 * @param {Function} callback
 * @return {Function} stops the callback
 */
export function onConsoleThemeChange(callback) {
    subscribers.add(callback);

    if (!observer) {
        lastTheme = consoleTheme();
        observer = new MutationObserver(notify);
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
    }

    return () => {
        subscribers.delete(callback);

        if (subscribers.size === 0 && observer) {
            observer.disconnect();
            observer = null;
        }
    };
}

/**
 * Turn any CSS colour into `[r, g, b]`, or null when it is not one.
 *
 * @param {String} color
 * @return {Array<Number>|null}
 */
export function parseColor(color) {
    const value = String(color ?? '').trim();
    const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);

    if (hex) {
        const digits = hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join('') : hex[1];
        return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16));
    }

    const rgb = value.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    return rgb ? rgb.slice(1, 4).map(Number) : null;
}

/**
 * The dark map palette from the `--fb-map-*` tokens, as `[r, g, b]` triples.
 *
 * It reads the tokens under `[data-theme='dark']` whatever the console theme is, so a
 * map set to dark in a light console still gets the dark colours.
 *
 * @return {Object} land, water, road, park, label, halo and border
 */
export function darkMapPalette() {
    const probe = document.createElement('div');
    probe.dataset.theme = 'dark';
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const style = getComputedStyle(probe);
    const palette = {};

    for (const [name, fallback] of Object.entries(FALLBACK_DARK_PALETTE)) {
        const token = PALETTE_TOKENS[name];
        palette[name] = (token && parseColor(style.getPropertyValue(token))) || parseColor(fallback);
    }

    probe.remove();
    return palette;
}

/**
 * A palette entry as a `#rrggbb` string.
 *
 * @param {Array<Number>} rgb
 * @return {String}
 */
export function toHex([r, g, b]) {
    return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}
