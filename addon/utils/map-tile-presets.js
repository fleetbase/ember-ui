/**
 * Leaflet tile presets and how a company's map settings pick one.
 *
 * Only OpenStreetMap is keyless. It has no dark style, so its dark look is the light
 * tiles recoloured into the console's `--fb-map-*` palette (see themed-tile-layer).
 * Stadia Maps and MapTiler have their own light and dark styles, and work once the
 * organisation enters its own key. A custom preset takes the light and dark URL
 * templates the organisation typed in; without a dark one, its light tiles are
 * recoloured too.
 */

const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export const TILE_PRESETS = {
    osm: {
        light: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        dark: null,
        attribution: OSM_ATTRIBUTION,
        maxZoom: 19,
    },
    stadia: {
        light: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png',
        dark: 'https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png',
        keySetting: 'stadiaApiKey',
        keyParam: 'api_key',
        attribution: `&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ${OSM_ATTRIBUTION}`,
        maxZoom: 20,
    },
    maptiler: {
        light: 'https://api.maptiler.com/maps/dataviz/256/{z}/{x}/{y}{r}.png',
        dark: 'https://api.maptiler.com/maps/dataviz-dark/256/{z}/{x}/{y}{r}.png',
        keySetting: 'maptilerApiKey',
        keyParam: 'key',
        keyRequired: true,
        attribution: `&copy; <a href="https://www.maptiler.com/copyright/">MapTiler</a> ${OSM_ATTRIBUTION}`,
        maxZoom: 20,
    },
};

export const TILE_PRESET_NAMES = ['osm', 'stadia', 'maptiler', 'custom'];

function text(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function withKey(url, param, key) {
    return key ? `${url}?${param}=${encodeURIComponent(key)}` : url;
}

/**
 * The preset a settings object asks for. Settings saved before presets existed have
 * only a custom URL, which means 'custom'.
 *
 * @param {Object} settings
 * @return {String} one of TILE_PRESET_NAMES
 */
export function tilePresetName(settings = {}) {
    const preset = settings.leafletTilePreset;

    if (TILE_PRESET_NAMES.includes(preset)) {
        return preset;
    }

    return text(settings.leafletTileUrl) ? 'custom' : 'osm';
}

function descriptor(url, recolor, options) {
    return { key: `${recolor ? 'recolor:' : ''}${url}`, url, recolor, options };
}

/**
 * Resolve map settings and a light/dark look to the tile layer to draw.
 *
 * `source` may also be a plain https:// URL template (used as is, recoloured when
 * dark) or null for the keyless default.
 *
 * @param {Object|String|null} source map settings: leafletTilePreset, leafletTileUrl,
 *   leafletDarkTileUrl, stadiaApiKey, maptilerApiKey
 * @param {String} theme 'light' or 'dark'
 * @return {{ key: String, url: String, recolor: Boolean, options: Object }}
 */
export function resolveMapTileSource(source = null, theme = 'light') {
    const dark = theme === 'dark';
    const settings = typeof source === 'string' ? { leafletTilePreset: 'custom', leafletTileUrl: source } : (source ?? {});
    const name = tilePresetName(settings);
    const osm = TILE_PRESETS.osm;

    if (name === 'custom') {
        const light = text(settings.leafletTileUrl);
        const darkUrl = text(settings.leafletDarkTileUrl);

        if (dark && darkUrl) {
            return descriptor(darkUrl, false, { maxZoom: 20 });
        }

        if (light) {
            return descriptor(light, dark, { maxZoom: 20 });
        }

        return descriptor(osm.light, dark, { attribution: osm.attribution, maxZoom: osm.maxZoom });
    }

    const preset = TILE_PRESETS[name];
    const key = preset.keySetting ? text(settings[preset.keySetting]) : '';

    if (preset.keyRequired && !key) {
        return descriptor(osm.light, dark, { attribution: osm.attribution, maxZoom: osm.maxZoom });
    }

    const url = withKey(dark && preset.dark ? preset.dark : preset.light, preset.keyParam, key);
    return descriptor(url, dark && !preset.dark, { attribution: preset.attribution, maxZoom: preset.maxZoom });
}
