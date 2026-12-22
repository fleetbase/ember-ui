import { module, test } from 'qunit';
import { pageKeyOf, registeredWindowSkeleton, registerWindowSkeleton, windowSkeletonView } from '@fleetbase/ember-ui/utils/window-loading';
import { registerSettingsScope } from '@fleetbase/ember-ui/utils/settings-page';

const go = (from, to, extra = {}) => ({ from: from ? { name: from } : null, to: to ? { name: to } : null, ...extra });

module('Unit | Utility | window-loading', function () {
    test('pageKeyOf: a list and the sheets over it are one page', function (assert) {
        assert.strictEqual(pageKeyOf('console.fleet-ops.management.drivers.index.details.schedule'), 'console.fleet-ops.management.drivers.index');
        assert.strictEqual(pageKeyOf('console.fleet-ops.management.drivers.index.index'), 'console.fleet-ops.management.drivers.index');
        assert.strictEqual(pageKeyOf('console.fleet-ops.settings.routing'), 'console.fleet-ops.settings.routing');
        assert.strictEqual(pageKeyOf(null), '');
    });

    test('windowSkeletonView: a table for another page, the settings shape for settings, a form for the account, none for the same page or home', function (assert) {
        const isHome = (name) => name.startsWith('console.fleet-ops.operations.orders');
        assert.strictEqual(windowSkeletonView(go('console.fleet-ops.operations.orders.index', 'console.fleet-ops.management.drivers.index.index'), isHome), 'table');
        assert.strictEqual(windowSkeletonView(go(null, 'console.fleet-ops.management.drivers.index.index')), 'table', 'the first page too');
        assert.strictEqual(windowSkeletonView(go('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.settings.routing')), 'settings');
        assert.strictEqual(windowSkeletonView(go('console.home', 'console.account.index')), 'form');
        assert.strictEqual(windowSkeletonView(go('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.management.drivers.index.details')), null);
        assert.strictEqual(windowSkeletonView(go('a.index', 'b.index', { queryParamsOnly: true })), null);
        assert.strictEqual(windowSkeletonView(go('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.operations.orders.index'), isHome), null);
        assert.strictEqual(windowSkeletonView(go('a.index', null)), null);
        assert.strictEqual(windowSkeletonView(undefined), null);
    });

    test('a registered settings scope draws the settings shape', function (assert) {
        const undo = registerSettingsScope('console.account', { title: 'Account', pages: [] });
        assert.strictEqual(windowSkeletonView(go('console.home', 'console.account.index')), 'settings');
        undo();
        assert.strictEqual(windowSkeletonView(go('console.home', 'console.account.index')), 'form');
    });

    test('a page that registers a skeleton draws it, as do the routes within it; the nearest registration wins', function (assert) {
        const undoScheduler = registerWindowSkeleton('console.fleet-ops.operations.scheduler', 'timeline');
        const undoWeek = registerWindowSkeleton('console.fleet-ops.operations.scheduler.fleet-schedule', 'week');
        const undoBogus = registerWindowSkeleton('console.somewhere', 'nonsense');

        try {
            assert.strictEqual(registeredWindowSkeleton('console.fleet-ops.operations.scheduler.index'), 'timeline');
            assert.strictEqual(registeredWindowSkeleton('console.fleet-ops.operations.scheduler.fleet-schedule'), 'week');
            assert.strictEqual(registeredWindowSkeleton('console.fleet-ops.operations.schedulerx'), null, 'not a route within it');
            assert.strictEqual(registeredWindowSkeleton('console.somewhere'), null, 'an unknown view is not registered');
            assert.strictEqual(registeredWindowSkeleton(null), null);

            assert.strictEqual(windowSkeletonView(go('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.operations.scheduler.index')), 'timeline');
            assert.strictEqual(windowSkeletonView(go('console.fleet-ops.operations.scheduler.index', 'console.fleet-ops.operations.scheduler.fleet-schedule')), 'week', 'another page of it');
        } finally {
            undoScheduler();
            undoWeek();
            undoBogus();
        }

        assert.strictEqual(registeredWindowSkeleton('console.fleet-ops.operations.scheduler.index'), null, 'undone');
        assert.strictEqual(windowSkeletonView(go(null, 'console.fleet-ops.operations.scheduler.index')), 'table');
    });

    test('undoing a registration that another has replaced leaves the newer one', function (assert) {
        const undoFirst = registerWindowSkeleton('console.fleet-ops.operations.scheduler', 'timeline');
        const undoSecond = registerWindowSkeleton('console.fleet-ops.operations.scheduler', 'week');
        try {
            undoFirst();
            assert.strictEqual(registeredWindowSkeleton('console.fleet-ops.operations.scheduler.index'), 'week');
        } finally {
            undoSecond();
        }
        assert.strictEqual(registeredWindowSkeleton('console.fleet-ops.operations.scheduler.index'), null);
    });
});
