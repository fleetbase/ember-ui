import { module, test } from 'qunit';
import { clearWindowControlsSlot, setWindowControlsSlot, windowControlsSlot } from '@fleetbase/ember-ui/utils/window-controls';

module('Unit | Utility | window-controls', function () {
    test('each application instance has its own slot, and only its element clears it', function (assert) {
        const main = {};
        const pane = {};
        const a = document.createElement('div');
        const b = document.createElement('div');

        assert.strictEqual(windowControlsSlot(null), null, 'no owner, no slot');
        assert.strictEqual(windowControlsSlot(main).element, null);
        assert.strictEqual(windowControlsSlot(main), windowControlsSlot(main), 'one holder per instance');

        setWindowControlsSlot(main, a);
        setWindowControlsSlot(main, a);
        setWindowControlsSlot(null, b);
        setWindowControlsSlot(pane, b);
        assert.strictEqual(windowControlsSlot(main).element, a, 'setting the same element again, or with no owner, changes nothing');
        assert.strictEqual(windowControlsSlot(pane).element, b, 'the pane fills its own');

        clearWindowControlsSlot(main, b);
        assert.strictEqual(windowControlsSlot(main).element, a, "another's element leaves it be");
        clearWindowControlsSlot(main, a);
        assert.strictEqual(windowControlsSlot(main).element, null);
        assert.strictEqual(windowControlsSlot(pane).element, b);
    });
});
