import { module, test } from 'qunit';
import { LAYERS, layerZIndex, modalZIndex } from '@fleetbase/ember-ui/utils/layers';

module('Unit | Utility | layers', function () {
    test('the layers stack in the B4 order', function (assert) {
        const order = ['canvas', 'content', 'chrome', 'sheet', 'floating', 'overlay', 'popover', 'modal', 'toast'];
        const values = order.map((name) => layerZIndex(name));
        assert.deepEqual(
            values,
            [...values].sort((a, b) => a - b),
            'each layer is above the one before'
        );
        assert.true(layerZIndex('modal-popover') > layerZIndex('modal') + 10 * layerZIndex('modal-step'), 'a dropdown inside a stack of modals clears them');
    });

    test('the tokens match the fallbacks', function (assert) {
        for (const [name, value] of Object.entries(LAYERS)) {
            assert.strictEqual(layerZIndex(name), value, name);
        }
    });

    test('a token set on an element wins there', function (assert) {
        const element = document.createElement('div');
        element.style.setProperty('--fb-z-modal', '5000');
        document.body.appendChild(element);

        assert.strictEqual(layerZIndex('modal', element), 5000);
        element.remove();
    });

    test('an unknown or unset layer falls back', function (assert) {
        assert.strictEqual(layerZIndex('nope'), 0);

        const element = document.createElement('div');
        element.style.setProperty('--fb-z-modal', 'not-a-number');
        document.body.appendChild(element);
        assert.strictEqual(layerZIndex('modal', element), 1060);
        element.remove();
    });

    test('without getComputedStyle the fallback is used', function (assert) {
        const original = window.getComputedStyle;
        window.getComputedStyle = undefined;
        try {
            assert.strictEqual(layerZIndex('toast'), 10000);
        } finally {
            window.getComputedStyle = original;
        }
    });

    test('modalZIndex stacks each modal a step above the last', function (assert) {
        assert.strictEqual(modalZIndex(), 1060);
        assert.strictEqual(modalZIndex(0), 1060);
        assert.strictEqual(modalZIndex(2), 1080);
        assert.strictEqual(modalZIndex(-1), 1060);
    });
});
