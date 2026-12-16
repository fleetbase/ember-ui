import BaseLayer from 'ember-leaflet/components/base-layer';
import createThemedTileLayer from '../utils/themed-tile-layer';
import { resolveMapTileSource } from '../utils/map-tile-presets';
import { resolveMapTheme, onConsoleThemeChange } from '../utils/map-theme';

/**
 * A tile layer that follows the map theme, yielded by `<LeafletMap>` as `layers.themed-tile`.
 *
 *   <layers.themed-tile @source={{this.tileSettings}} @theme="auto" />
 *
 * `@source` is a company's map settings (preset, keys, custom URLs), an https:// URL
 * template, or nothing for the keyless OpenStreetMap tiles. `@theme` is 'auto' (follow
 * the console), 'light' or 'dark'; without it, the settings' own `mapTheme` decides.
 * A change of source, setting or console theme cross-fades to the new tiles in place.
 */
export default class LeafletThemedTileLayerComponent extends BaseLayer {
    leafletOptions = [...this.leafletOptions, 'zIndex', 'opacity'];

    leafletDescriptors = [...this.leafletDescriptors, { arg: 'source', updateFn: () => this.refresh() }, { arg: 'theme', updateFn: () => this.refresh() }];

    get tileSource() {
        const source = this.args.source ?? null;
        const setting = this.args.theme ?? (typeof source === 'object' ? source?.mapTheme : undefined);
        return resolveMapTileSource(source, resolveMapTheme(setting));
    }

    createLayer() {
        this.stopWatching = onConsoleThemeChange(() => this.refresh());
        return createThemedTileLayer(this.L, this.tileSource, this.options);
    }

    refresh() {
        this._layer.setSource(this.tileSource);
    }

    willDestroyParent() {
        this.stopWatching();
        super.willDestroyParent(...arguments);
    }
}
