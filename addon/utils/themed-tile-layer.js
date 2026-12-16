import { darkMapPalette } from './map-theme';

/**
 * A Leaflet tile layer that follows the map theme without reloading the map.
 *
 * `createThemedTileLayer(L)` returns a layer group holding one tile layer at a time.
 * `setSource(descriptor)` (see resolveMapTileSource) swaps it for another by cross-fading:
 * the new layer loads on top of the old one, which leaves once the new tiles are in, so
 * a theme flip never shows an empty map. Markers and other layers are not touched.
 *
 * When a descriptor asks for `recolor`, each light tile is drawn once into a canvas and
 * its colours mapped onto the dark `--fb-map-*` palette. That is paid once per tile, not
 * per frame. A tile server that sends no CORS headers cannot be read back, so those tiles
 * are drawn as they are and the layer falls back to a CSS filter.
 */

/** The CSS filter used when a tile server's tiles cannot be recoloured. */
export const DARK_TILE_FILTER = 'invert(1) hue-rotate(185deg) saturate(0.45) brightness(0.78) contrast(0.92)';

/** How long the old layer may stay while the new one has not finished loading. */
export const CROSSFADE_TIMEOUT = 4000;

function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * Map the pixels of a light map tile onto a dark palette, in place.
 *
 * Dark ink (labels, outlines) becomes the label colour; the pale land becomes the land
 * colour; the brightest pixels (roads) become the road colour; blue water and green parks
 * take the water and park colours.
 *
 * @param {Uint8ClampedArray} pixels RGBA pixels
 * @param {Object} palette `[r, g, b]` land, water, road, park and label
 */
export function recolorPixels(pixels, palette) {
    const { land, water, road, park, label } = palette;

    for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const l = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        let c;

        if (l < 0.6) {
            c = mix(label, land, l / 0.6);
        } else if (l < 0.9) {
            c = mix(road, land, (l - 0.6) / 0.3);
        } else if (l < 0.96) {
            c = land;
        } else {
            c = mix(land, road, (l - 0.96) / 0.04);
        }

        if (b - r > 25 && b >= g - 10) {
            c = mix(c, water, Math.min(1, (b - r - 25) / 25));
        } else if (g - r > 15 && g > b) {
            c = mix(c, park, Math.min(1, (g - r - 15) / 25));
        }

        pixels[i] = c[0];
        pixels[i + 1] = c[1];
        pixels[i + 2] = c[2];
    }

    return pixels;
}

const classes = new WeakMap();

function layerClasses(L) {
    if (classes.has(L)) {
        return classes.get(L);
    }

    const RecolorTileLayer = L.TileLayer.extend({
        createTile(coords, done) {
            const tile = document.createElement('canvas');
            const size = this.getTileSize();
            tile.width = size.x;
            tile.height = size.y;

            const url = this.getTileUrl(coords);
            const key = this._tileCoordsToKey(coords);
            const stillWanted = () => this._tiles?.[key]?.el === tile;

            this.loadImage(url, true)
                .then((image) => {
                    if (stillWanted()) {
                        this.paint(tile, image, true);
                    }
                    done(null, tile);
                })
                .catch(() =>
                    // No CORS headers: draw the tile as it is, and darken the layer with CSS.
                    this.loadImage(url, false).then(
                        (image) => {
                            this.useFilter();
                            this.paint(tile, image, false);
                            done(null, tile);
                        },
                        (error) => done(error, tile)
                    )
                );

            return tile;
        },

        loadImage(url, cors) {
            return new Promise((resolve, reject) => {
                const image = new Image();
                if (cors) {
                    image.crossOrigin = 'anonymous';
                }
                image.onload = () => resolve(image);
                image.onerror = reject;
                image.src = url;
            });
        },

        paint(tile, image, recolor) {
            const context = tile.getContext('2d', { willReadFrequently: recolor });
            context.drawImage(image, 0, 0, tile.width, tile.height);

            if (recolor) {
                const data = context.getImageData(0, 0, tile.width, tile.height);
                recolorPixels(data.data, this.options.palette);
                context.putImageData(data, 0, 0);
            }
        },

        useFilter() {
            this.options.cssFilter = true;
            if (this._container) {
                this._container.style.filter = DARK_TILE_FILTER;
            }
        },

        onAdd(map) {
            L.TileLayer.prototype.onAdd.call(this, map);
            if (this.options.cssFilter) {
                this._container.style.filter = DARK_TILE_FILTER;
            }
        },
    });

    const ThemedTileLayer = L.LayerGroup.extend({
        initialize(options) {
            L.LayerGroup.prototype.initialize.call(this, []);
            this._tileOptions = { crossfadeTimeout: CROSSFADE_TIMEOUT, ...options };
            this._source = null;
            this._current = null;
            this._palette = null;
        },

        /**
         * Show the tiles a descriptor names, cross-fading from the ones shown now.
         *
         * @param {Object} source a descriptor from resolveMapTileSource
         * @return {Boolean} whether anything changed
         */
        setSource(source) {
            if (!source || source.key === this._source?.key) {
                return false;
            }

            const { crossfadeTimeout, ...shared } = this._tileOptions; // eslint-disable-line no-unused-vars
            const options = { ...shared, ...source.options };
            if (source.recolor) {
                this._palette = this._palette ?? darkMapPalette();
                options.palette = this._palette;
            }

            const next = source.recolor ? new RecolorTileLayer(source.url, options) : L.tileLayer(source.url, options);
            const previous = this._current;
            this._source = source;
            this._current = next;
            this.addLayer(next);

            if (previous) {
                this.retire(previous, next);
            }

            return true;
        },

        retire(previous, next) {
            if (!this._map) {
                this.removeLayer(previous);
                return;
            }

            let timer;
            const finish = () => {
                clearTimeout(timer);
                next.off('load', finish);
                this.removeLayer(previous);
            };
            timer = setTimeout(finish, this._tileOptions.crossfadeTimeout);
            next.on('load', finish);
        },

        /** The tile layer showing now. */
        getTileLayer() {
            return this._current;
        },
    });

    const result = { RecolorTileLayer, ThemedTileLayer };
    classes.set(L, result);
    return result;
}

/**
 * A themed tile layer group, showing `source` if one is given.
 *
 * @param {Object} L the Leaflet namespace
 * @param {Object|null} source a descriptor from resolveMapTileSource
 * @param {Object} options tile layer options shared by every source (zIndex, opacity…)
 * @return {L.LayerGroup}
 */
export default function createThemedTileLayer(L, source = null, options = {}) {
    const { ThemedTileLayer } = layerClasses(L);
    const layer = new ThemedTileLayer(options);
    layer.setSource(source);
    return layer;
}

export { layerClasses };
