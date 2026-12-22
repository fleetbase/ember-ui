import { module, test } from 'qunit';
import { waitUntil } from '@ember/test-helpers';
import createThemedTileLayer, { recolorPixels, layerClasses, DARK_TILE_FILTER, CROSSFADE_TIMEOUT } from '@fleetbase/ember-ui/utils/themed-tile-layer';

const L = window.L;
// A 1×1 white PNG: a data URL loads with or without CORS and is never tainted.
const TILE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
const PALETTE = { land: [10, 10, 10], water: [0, 0, 200], road: [100, 100, 100], park: [0, 150, 0], label: [250, 250, 250] };
const source = (url, recolor = false, key = url) => ({ key: `${recolor ? 'recolor:' : ''}${key}`, url, recolor, options: { maxZoom: 19 } });

function pixel(r, g, b) {
    return recolorPixels(new Uint8ClampedArray([r, g, b, 255]), PALETTE).slice(0, 4);
}

module('Unit | Utility | themed-tile-layer', function (hooks) {
    hooks.beforeEach(function () {
        this.element = document.createElement('div');
        this.element.style.cssText = 'width:256px;height:256px';
        document.body.appendChild(this.element);
        this.map = L.map(this.element, { zoomAnimation: false, fadeAnimation: false }).setView([0, 0], 2);
    });

    hooks.afterEach(function () {
        this.map.remove();
        this.element.remove();
    });

    test('pixels map onto the dark palette', function (assert) {
        assert.deepEqual([...pixel(0, 0, 0)], [250, 250, 250, 255], 'black ink becomes the label colour');
        assert.deepEqual([...pixel(180, 180, 180)], [68, 68, 68, 255], 'mid grey sits between road and land');
        assert.deepEqual([...pixel(240, 240, 240)], [10, 10, 10, 255], 'pale land becomes land');
        assert.deepEqual([...pixel(255, 255, 255)], [100, 100, 100, 255], 'white roads become road');
        assert.deepEqual([...pixel(170, 211, 223)], [0, 0, 200, 255], 'blue water becomes water');
        assert.deepEqual([...pixel(200, 250, 204)], [0, 150, 0, 255], 'green parks become park');
    });

    test('the layer classes are made once per Leaflet', function (assert) {
        assert.strictEqual(layerClasses(L), layerClasses(L));
    });

    test('a group with no source shows nothing until it gets one', function (assert) {
        const layer = createThemedTileLayer(L);

        assert.strictEqual(layer.getTileLayer(), null);
        assert.false(layer.setSource(null));
        assert.true(layer.setSource(source(TILE)));
        assert.false(layer.setSource(source(TILE)), 'the same source changes nothing');
        assert.ok(layer.getTileLayer() instanceof L.TileLayer);
    });

    test('off the map, a new source replaces the old one at once', function (assert) {
        const layer = createThemedTileLayer(L, source(TILE), { zIndex: 3, pane: 'tilePane' });
        const first = layer.getTileLayer();

        layer.setSource(source(TILE, false, 'second'));

        assert.notOk(layer.hasLayer(first));
        assert.strictEqual(layer.getTileLayer().options.zIndex, 3, 'the shared options reach every tile layer');
        assert.notOk('crossfadeTimeout' in layer.getTileLayer().options, 'the group option does not');
    });

    test('on the map, the old tiles stay until the new ones load', async function (assert) {
        const layer = createThemedTileLayer(L, source(TILE)).addTo(this.map);
        await waitUntil(() => this.element.querySelector('img.leaflet-tile-loaded'));
        const first = layer.getTileLayer();

        layer.setSource(source(TILE, true));
        assert.ok(layer.hasLayer(first), 'still there while the new tiles load');

        await waitUntil(() => !layer.hasLayer(first), { timeout: 3000 });
        assert.dom(this.element.querySelector('canvas.leaflet-tile-loaded')).exists('the recoloured tiles took over');
        assert.strictEqual(layer.getTileLayer().options.palette, layer._palette);

        layer.setSource(source(TILE, true, 'again'));
        assert.strictEqual(layer.getTileLayer().options.palette, layer._palette, 'the palette is read once and kept');
    });

    test('a new layer that never loads still retires the old one after the timeout', async function (assert) {
        assert.strictEqual(CROSSFADE_TIMEOUT, 4000);
        const layer = createThemedTileLayer(L, source(TILE), { crossfadeTimeout: 20 }).addTo(this.map);
        const first = layer.getTileLayer();

        // A stand-in that never fires `load`.
        layer.retire(first, L.layerGroup());

        await waitUntil(() => !layer.hasLayer(first), { timeout: 1000 });
        assert.notOk(layer.hasLayer(first));
    });

    test('tiles without CORS are drawn as they are, under a CSS filter', async function (assert) {
        const { RecolorTileLayer } = layerClasses(L);
        const layer = new RecolorTileLayer(TILE, { palette: PALETTE });
        layer.loadImage = (url, cors) => (cors ? Promise.reject(new Error('cors')) : RecolorTileLayer.prototype.loadImage.call(layer, url, false));
        layer.addTo(this.map);

        await waitUntil(() => this.element.querySelector('canvas.leaflet-tile-loaded'));
        assert.strictEqual(layer.getContainer().style.filter, DARK_TILE_FILTER);
        assert.true(layer.options.cssFilter);

        layer.remove();
        layer.addTo(this.map);
        assert.strictEqual(layer.getContainer().style.filter, DARK_TILE_FILTER, 'the filter comes back with the layer');
    });

    test('a tile that loads neither way reports the error', async function (assert) {
        const { RecolorTileLayer } = layerClasses(L);
        const layer = new RecolorTileLayer('data:,not-an-image', { palette: PALETTE });
        const errors = [];
        layer.on('tileerror', () => errors.push(true));
        layer.addTo(this.map);

        await waitUntil(() => errors.length > 0, { timeout: 3000 });
        assert.ok(errors.length > 0);
    });

    test('a tile no longer wanted is not recoloured', async function (assert) {
        const { RecolorTileLayer } = layerClasses(L);
        const layer = new RecolorTileLayer(TILE, { palette: PALETTE });
        let painted = false;
        layer.paint = () => (painted = true);

        const done = await new Promise((resolve) => layer.createTile(L.point(0, 0), (error, tile) => resolve({ error, tile })));

        assert.strictEqual(done.error, null);
        assert.strictEqual(done.tile.tagName, 'CANVAS');
        assert.false(painted, 'off the map nothing asked for the tile');
    });

    test('the filter waits for a container', function (assert) {
        const { RecolorTileLayer } = layerClasses(L);
        const layer = new RecolorTileLayer(TILE, { palette: PALETTE });

        layer.useFilter();

        assert.true(layer.options.cssFilter);
    });
});
