import LeafletThemedTileLayerComponent from '../components/leaflet-themed-tile-layer';

/**
 * Make `layers.themed-tile` available inside every `<LeafletMap>` of this owner.
 * Safe to call more than once and from any owner (host, engine or component).
 *
 * @param {Object} owner
 */
export function registerThemedTileLayer(owner) {
    const emberLeaflet = owner.lookup('service:ember-leaflet');

    if (!emberLeaflet || emberLeaflet.components.some((c) => c.as === 'themed-tile')) {
        return;
    }

    emberLeaflet.registerComponent('leaflet-themed-tile-layer', {
        as: 'themed-tile',
        component: LeafletThemedTileLayerComponent,
    });
}

export function initialize(owner) {
    registerThemedTileLayer(owner);
}

export default {
    initialize,
};
