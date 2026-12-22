import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';
import Service from '@ember/service';
import { canPopOut, popOut, isRecordOf } from '@fleetbase/ember-ui/utils/pop-out';
import { shellState } from '@fleetbase/ember-ui/services/shell';
import { SPLIT_PANE } from '@fleetbase/ember-ui/utils/split-pane';

module('Unit | Utility | pop-out', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        const calls = (this.calls = []);
        this.owner.register(
            'service:workspace',
            class extends Service {
                openSplit(url, options) {
                    calls.push(['openSplit', url, options]);
                    return { url };
                }
                openRecordWindow(url, options) {
                    calls.push(['openRecordWindow', url, options]);
                    return { id: 'record' };
                }
            }
        );
        this.owner.register(
            'service:router',
            class extends Service {
                transitionTo(url) {
                    calls.push(['transitionTo', url]);
                }
            }
        );
        shellState.reset();
    });

    hooks.afterEach(function () {
        shellState.reset();
    });

    test('a record pops out only from a framed window on the canvas', function (assert) {
        assert.false(canPopOut(this.owner), 'classic');

        shellState.explicitLayout = 'canvas';
        assert.false(canPopOut(this.owner), 'a map page has no window');

        shellState.windowClaims = 1;
        assert.true(canPopOut(this.owner));

        this.owner.register(SPLIT_PANE, { url: '/x' }, { instantiate: false });
        assert.false(canPopOut(this.owner), 'not from the right window');
    });

    test('without a workspace that splits, nothing pops out', function (assert) {
        shellState.explicitLayout = 'canvas';
        shellState.windowClaims = 1;
        this.owner.register('service:workspace', class extends Service {});
        assert.false(canPopOut(this.owner));
    });

    test('it opens the record beside and moves this window to the list', function (assert) {
        assert.deepEqual(popOut(this.owner, '/fleet-ops/manage/drivers/d1', { title: 'Mira', leaveAt: '/fleet-ops/manage/drivers' }), { url: '/fleet-ops/manage/drivers/d1' });
        assert.deepEqual(this.calls, [
            ['openSplit', '/fleet-ops/manage/drivers/d1', { title: 'Mira' }],
            ['transitionTo', '/fleet-ops/manage/drivers'],
        ]);
    });

    test('a window that is already split pops the record into a window of its own, the split kept', function (assert) {
        this.owner.lookup('service:workspace').activeTab = { split: { url: '/fleet-ops/manage/vehicles' } };
        const leaveAt = '/fleet-ops/manage/drivers';
        assert.deepEqual(popOut(this.owner, '/fleet-ops/manage/drivers/d1', { title: 'Mira', leaveAt }), { id: 'record' });
        assert.deepEqual(this.calls, [['openRecordWindow', '/fleet-ops/manage/drivers/d1', { title: 'Mira', leaveAt }]], 'no split, no transition');
    });

    test('a given router moves this window; without a list to leave for, it stays', function (assert) {
        const moved = [];
        popOut(this.owner, '/a/b', { leaveAt: '/a', router: { transitionTo: (url) => moved.push(url) } });
        popOut(this.owner, '/c/d');
        assert.deepEqual(moved, ['/a']);
        assert.deepEqual(this.calls, [
            ['openSplit', '/a/b', {}],
            ['openSplit', '/c/d', {}],
        ]);
    });

    test('a record is a page under the main window’s own', function (assert) {
        assert.true(isRecordOf('/fleet-ops/manage/drivers/d1', '/fleet-ops/manage/drivers'));
        assert.true(isRecordOf('/fleet-ops/manage/drivers/d1/schedule', '/fleet-ops/manage/drivers/?page=2'), 'its query and a trailing slash do not count');
        assert.false(isRecordOf('/fleet-ops/manage/drivers', '/fleet-ops/manage/drivers'), 'the page itself');
        assert.false(isRecordOf('/fleet-ops/manage/drivers-archive', '/fleet-ops/manage/drivers'), 'a sibling with the same start');
        assert.false(isRecordOf('/fleet-ops/scheduler', '/fleet-ops/manage/drivers'));
        assert.false(isRecordOf('/fleet-ops/management/drivers', '/fleet-ops'), 'a page of the module, not a record of its map');
        assert.false(isRecordOf('/a', null));
        assert.false(isRecordOf(undefined, '/a'));
    });
});
