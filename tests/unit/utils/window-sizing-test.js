import { module, test } from 'qunit';
import isPageSizedWindow, { registerPageSizedWindow, resetPageSizedWindows } from '@fleetbase/ember-ui/utils/window-sizing';

module('Unit | Utility | window-sizing', function (hooks) {
    hooks.afterEach(function () {
        resetPageSizedWindows();
    });

    test('a route sizes its own window when it or a route above it is registered', function (assert) {
        registerPageSizedWindow('console.fleet-ops.operations.orchestrator');
        registerPageSizedWindow(null);
        registerPageSizedWindow('');

        assert.true(isPageSizedWindow('console.fleet-ops.operations.orchestrator'));
        assert.true(isPageSizedWindow('console.fleet-ops.operations.orchestrator.index'), 'a route under it');
        assert.false(isPageSizedWindow('console.fleet-ops.operations.orders'));
        assert.false(isPageSizedWindow(''));
        assert.false(isPageSizedWindow(null));

        resetPageSizedWindows();
        assert.false(isPageSizedWindow('console.fleet-ops.operations.orchestrator'), 'reset forgets them');
    });
});
