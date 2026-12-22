import { module, test } from 'qunit';
import { TILE_PRESETS, TILE_PRESET_NAMES, tilePresetName, resolveMapTileSource } from '@fleetbase/ember-ui/utils/map-tile-presets';

const OSM = TILE_PRESETS.osm.light;

module('Unit | Utility | map-tile-presets', function () {
    test('the presets', function (assert) {
        assert.deepEqual(TILE_PRESET_NAMES, ['osm', 'stadia', 'maptiler', 'custom']);
        assert.strictEqual(OSM, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    });

    test('the preset a settings object asks for', function (assert) {
        assert.strictEqual(tilePresetName(), 'osm', 'no settings means OpenStreetMap');
        assert.strictEqual(tilePresetName({ leafletTilePreset: 'stadia' }), 'stadia');
        assert.strictEqual(tilePresetName({ leafletTilePreset: 'bogus' }), 'osm');
        assert.strictEqual(tilePresetName({ leafletTileUrl: '  https://t.test/{z}/{x}/{y}.png ' }), 'custom', 'settings saved before presets keep their custom URL');
        assert.strictEqual(tilePresetName({ leafletTileUrl: 42 }), 'osm', 'a non-string URL is no URL');
    });

    test('OpenStreetMap is keyless, and recoloured when dark', function (assert) {
        const light = resolveMapTileSource();
        assert.strictEqual(light.url, OSM);
        assert.false(light.recolor);
        assert.strictEqual(light.key, OSM);
        assert.strictEqual(light.options.maxZoom, 19);
        assert.ok(light.options.attribution.includes('OpenStreetMap'));

        const dark = resolveMapTileSource(null, 'dark');
        assert.strictEqual(dark.url, OSM);
        assert.true(dark.recolor);
        assert.strictEqual(dark.key, `recolor:${OSM}`, 'the recoloured tiles are a different source');
    });

    test('Stadia uses its own dark style, with the organisation key when there is one', function (assert) {
        const keyless = resolveMapTileSource({ leafletTilePreset: 'stadia' }, 'dark');
        assert.strictEqual(keyless.url, TILE_PRESETS.stadia.dark, 'Stadia answers keyless on localhost');
        assert.false(keyless.recolor);

        const keyed = resolveMapTileSource({ leafletTilePreset: 'stadia', stadiaApiKey: ' a b ' }, 'light');
        assert.strictEqual(keyed.url, `${TILE_PRESETS.stadia.light}?api_key=a%20b`);
        assert.ok(keyed.options.attribution.includes('Stadia Maps'));
    });

    test('MapTiler needs a key, and falls back to OpenStreetMap without one', function (assert) {
        const missing = resolveMapTileSource({ leafletTilePreset: 'maptiler' }, 'dark');
        assert.strictEqual(missing.url, OSM);
        assert.true(missing.recolor);

        const keyed = resolveMapTileSource({ leafletTilePreset: 'maptiler', maptilerApiKey: 'k' }, 'dark');
        assert.strictEqual(keyed.url, `${TILE_PRESETS.maptiler.dark}?key=k`);
        assert.false(keyed.recolor);
    });

    test('custom URLs: the dark one when set, else the light one recoloured', function (assert) {
        const settings = { leafletTilePreset: 'custom', leafletTileUrl: 'https://l.test/{z}/{x}/{y}.png', leafletDarkTileUrl: 'https://d.test/{z}/{x}/{y}.png' };

        assert.deepEqual(resolveMapTileSource(settings, 'dark'), { key: 'https://d.test/{z}/{x}/{y}.png', url: 'https://d.test/{z}/{x}/{y}.png', recolor: false, options: { maxZoom: 20 } });
        assert.strictEqual(resolveMapTileSource(settings, 'light').url, 'https://l.test/{z}/{x}/{y}.png');

        const lightOnly = resolveMapTileSource({ ...settings, leafletDarkTileUrl: '' }, 'dark');
        assert.strictEqual(lightOnly.url, 'https://l.test/{z}/{x}/{y}.png');
        assert.true(lightOnly.recolor);

        const empty = resolveMapTileSource({ leafletTilePreset: 'custom' }, 'light');
        assert.strictEqual(empty.url, OSM, 'a custom preset with no URL shows OpenStreetMap');
    });

    test('a plain URL is a custom source', function (assert) {
        const source = resolveMapTileSource('https://t.test/{z}/{x}/{y}.png', 'dark');
        assert.strictEqual(source.url, 'https://t.test/{z}/{x}/{y}.png');
        assert.true(source.recolor);
    });
});
