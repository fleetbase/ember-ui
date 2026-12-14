import isRouteWithin from 'dummy/utils/is-route-within';
import { module, test } from 'qunit';

module('Unit | Utility | is-route-within', function () {
    test('the route itself and its child routes', function (assert) {
        assert.true(isRouteWithin('console.orders', 'console.orders'));
        assert.true(isRouteWithin('console.orders.index', 'console.orders'));
        assert.true(isRouteWithin('console.orders.index.details', 'console.orders'));
    });

    test('a sibling whose name starts with the same text is not within', function (assert) {
        assert.false(isRouteWithin('console.ledger.settings.accounting-sync', 'console.ledger.settings.accounting'));
        assert.false(isRouteWithin('console.orders-archive', 'console.orders'));
        assert.false(isRouteWithin('console.drivers.index', 'console.orders'));
    });

    test('missing values', function (assert) {
        assert.false(isRouteWithin(undefined, 'console.orders'));
        assert.false(isRouteWithin(null, 'console.orders'));
        assert.false(isRouteWithin('console.orders', undefined));
        assert.false(isRouteWithin('console.orders', ''));
    });
});
