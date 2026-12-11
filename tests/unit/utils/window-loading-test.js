import { module, test } from 'qunit';
import { pageKeyOf, windowSkeletonView } from '@fleetbase/ember-ui/utils/window-loading';

const go = (from, to, extra = {}) => ({ from: from ? { name: from } : null, to: to ? { name: to } : null, ...extra });

module('Unit | Utility | window-loading', function () {
    test('pageKeyOf: a list and the sheets over it are one page', function (assert) {
        assert.strictEqual(pageKeyOf('console.fleet-ops.management.drivers.index.details.schedule'), 'console.fleet-ops.management.drivers.index');
        assert.strictEqual(pageKeyOf('console.fleet-ops.management.drivers.index.index'), 'console.fleet-ops.management.drivers.index');
        assert.strictEqual(pageKeyOf('console.fleet-ops.settings.routing'), 'console.fleet-ops.settings.routing');
        assert.strictEqual(pageKeyOf(null), '');
    });

    test('windowSkeletonView: a table for another page, a form for settings, none for the same page or home', function (assert) {
        const isHome = (name) => name.startsWith('console.fleet-ops.operations.orders');
        assert.strictEqual(windowSkeletonView(go('console.fleet-ops.operations.orders.index', 'console.fleet-ops.management.drivers.index.index'), isHome), 'table');
        assert.strictEqual(windowSkeletonView(go(null, 'console.fleet-ops.management.drivers.index.index')), 'table', 'the first page too');
        assert.strictEqual(windowSkeletonView(go('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.settings.routing')), 'form');
        assert.strictEqual(windowSkeletonView(go('console.home', 'console.account.index')), 'form');
        assert.strictEqual(windowSkeletonView(go('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.management.drivers.index.details')), null);
        assert.strictEqual(windowSkeletonView(go('a.index', 'b.index', { queryParamsOnly: true })), null);
        assert.strictEqual(windowSkeletonView(go('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.operations.orders.index'), isHome), null);
        assert.strictEqual(windowSkeletonView(go('a.index', null)), null);
        assert.strictEqual(windowSkeletonView(undefined), null);
    });
});
