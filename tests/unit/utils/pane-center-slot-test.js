import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';
import { paneCenterSlot, setPaneCenterSlot } from '@fleetbase/ember-ui/utils/pane-center-slot';

module('Unit | Utility | pane-center-slot', function (hooks) {
    setupTest(hooks);

    test('an instance has no slot until one is lent, and gives it back with null', function (assert) {
        assert.strictEqual(paneCenterSlot(this.owner), null, 'nothing lent yet');

        const element = document.createElement('div');
        setPaneCenterSlot(this.owner, element);
        assert.strictEqual(paneCenterSlot(this.owner), element);

        setPaneCenterSlot(this.owner, element);
        assert.strictEqual(paneCenterSlot(this.owner), element, 'lending the same element again changes nothing');

        setPaneCenterSlot(this.owner, null);
        assert.strictEqual(paneCenterSlot(this.owner), null, 'taken back');
    });

    test('each instance has its own slot', function (assert) {
        const other = {};
        const element = document.createElement('div');
        setPaneCenterSlot(other, element);

        assert.strictEqual(paneCenterSlot(other), element);
        assert.strictEqual(paneCenterSlot(this.owner), null);
    });

    test('without an owner there is no slot, and lending one does nothing', function (assert) {
        assert.strictEqual(paneCenterSlot(null), null);
        assert.strictEqual(paneCenterSlot(undefined), null);
        assert.strictEqual(paneCenterSlot('not an owner'), null, 'nor for something that cannot key a WeakMap');
        setPaneCenterSlot(null, document.createElement('div'));
        assert.strictEqual(paneCenterSlot(null), null);
    });
});
