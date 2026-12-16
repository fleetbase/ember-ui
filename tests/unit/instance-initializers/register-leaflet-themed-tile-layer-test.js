import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';
import { initialize } from 'dummy/instance-initializers/register-leaflet-themed-tile-layer';
import { registerThemedTileLayer } from '@fleetbase/ember-ui/instance-initializers/register-leaflet-themed-tile-layer';
import LeafletThemedTileLayerComponent from '@fleetbase/ember-ui/components/leaflet-themed-tile-layer';

module('Unit | Instance Initializer | register-leaflet-themed-tile-layer', function (hooks) {
    setupTest(hooks);

    test('it yields the themed tile layer as layers.themed-tile, once', function (assert) {
        const emberLeaflet = this.owner.lookup('service:ember-leaflet');
        assert.true(
            emberLeaflet.components.some((c) => c.as === 'themed-tile'),
            'the app instance initializer already registered it'
        );
        emberLeaflet.components = emberLeaflet.components.filter((c) => c.as !== 'themed-tile');
        const before = emberLeaflet.components.length;

        initialize(this.owner);
        registerThemedTileLayer(this.owner);

        const added = emberLeaflet.components.filter((c) => c.as === 'themed-tile');
        assert.strictEqual(added.length, 1, 'a second call adds nothing');
        assert.strictEqual(emberLeaflet.components.length, before + 1);
        assert.strictEqual(added[0].name, 'leaflet-themed-tile-layer');
        assert.strictEqual(added[0].component, LeafletThemedTileLayerComponent);
    });

    test('an owner without ember-leaflet is left alone', function (assert) {
        registerThemedTileLayer({ lookup: () => undefined });
        assert.ok(true, 'nothing throws');
    });
});
