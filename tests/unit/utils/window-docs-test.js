import { module, test } from 'qunit';
import windowDocsFor, { registerWindowDocs, resetWindowDocs } from '@fleetbase/ember-ui/utils/window-docs';

module('Unit | Utility | window-docs', function (hooks) {
    hooks.afterEach(function () {
        resetWindowDocs();
    });

    test('a route’s guide is its own registration, else its nearest ancestor’s, else none', function (assert) {
        registerWindowDocs('console.fleet-ops.management', 'fleet-ops/management');
        registerWindowDocs('console.fleet-ops.management.drivers', 'fleet-ops/resources/drivers/overview');

        assert.strictEqual(windowDocsFor('console.fleet-ops.management.drivers'), 'fleet-ops/resources/drivers/overview', 'its own');
        assert.strictEqual(windowDocsFor('console.fleet-ops.management.drivers.index.details'), 'fleet-ops/resources/drivers/overview', 'a route under it');
        assert.strictEqual(windowDocsFor('console.fleet-ops.management.vehicles.index'), 'fleet-ops/management', 'the nearest ancestor');
        assert.strictEqual(windowDocsFor('console.fleet-ops.operations.orders'), null, 'nothing registered above it');
        assert.strictEqual(windowDocsFor('console'), null, 'a top-level route');
        assert.strictEqual(windowDocsFor(''), null);
        assert.strictEqual(windowDocsFor(null), null);
        assert.strictEqual(windowDocsFor(undefined), null);
    });

    test('a registration may be a function of the current route, asked with its route info', function (assert) {
        const asked = [];
        registerWindowDocs('console.admin', (routeInfo) => {
            asked.push(routeInfo);
            return routeInfo?.queryParams?.view === 'users' ? 'platform/identity-and-access/users' : null;
        });
        const users = { name: 'console.admin.virtual', queryParams: { view: 'users' } };

        assert.strictEqual(windowDocsFor('console.admin.virtual', users), 'platform/identity-and-access/users', 'the page’s own');
        assert.strictEqual(windowDocsFor('console.admin.virtual', { queryParams: { view: 'audit-log' } }), null, 'a page without a guide');
        assert.strictEqual(windowDocsFor('console.admin.index'), null, 'no route info');
        assert.deepEqual(asked, [users, { queryParams: { view: 'audit-log' } }, null]);

        registerWindowDocs('console.admin.index', () => undefined);
        assert.strictEqual(windowDocsFor('console.admin.index'), null, 'an undefined answer is none');
    });

    test('a registration needs both a route and a slug; reset forgets them all', function (assert) {
        registerWindowDocs('console.iam', null);
        registerWindowDocs(null, 'iam/overview');
        registerWindowDocs('', 'iam/overview');
        assert.strictEqual(windowDocsFor('console.iam'), null, 'nothing was registered');

        registerWindowDocs('console.iam', 'iam/overview');
        assert.strictEqual(windowDocsFor('console.iam.users'), 'iam/overview');

        resetWindowDocs();
        assert.strictEqual(windowDocsFor('console.iam.users'), null);
    });
});
