import { module, test } from 'qunit';
import { accessState, clearDeniedAccess, denyAccess } from '@fleetbase/ember-ui/utils/access';
import { shellState } from '@fleetbase/ember-ui/services/shell';

module('Unit | Utility | access', function (hooks) {
    hooks.afterEach(function () {
        shellState.reset();
        clearDeniedAccess();
    });

    test('in the classic layout it leaves the toast to the caller', function (assert) {
        assert.false(denyAccess({ module: 'Fleet-Ops' }));
        assert.strictEqual(accessState.denied, null);
    });

    test('in the canvas it records the module for the card', function (assert) {
        shellState.explicitLayout = 'canvas';

        assert.true(denyAccess({ module: 'Fleet-Ops' }));
        assert.deepEqual(accessState.denied, { module: 'Fleet-Ops' });

        assert.true(denyAccess());
        assert.deepEqual(accessState.denied, { module: null }, 'with no details, no module');

        clearDeniedAccess();
        assert.strictEqual(accessState.denied, null);
    });
});
