import { module, test } from 'qunit';
import { run } from '@ember/runloop';
import { TaskbarState, taskbarState, resetTaskbarState, tabForItem } from '@fleetbase/ember-ui/utils/taskbar';
import { resetShellState } from '@fleetbase/ember-ui/test-support';

module('Unit | Utility | taskbar', function (hooks) {
    hooks.beforeEach(function () {
        this.state = new TaskbarState();
    });

    test('it starts with nothing reported and no pager', function (assert) {
        const { state } = this;
        assert.false(state.hasPagerHost);
        assert.strictEqual(state.pager, null);
        assert.strictEqual(state.live, null);
        assert.strictEqual(state.env, null);
        assert.deepEqual(state.warnings, []);
        assert.deepEqual(state.jobs, []);
    });

    test('pager hosts count up and down in the actions queue, and unregistering twice counts once', function (assert) {
        const { state } = this;
        let first, second;
        run(() => {
            first = state.addPagerHost();
            second = state.addPagerHost();
            assert.false(state.hasPagerHost, 'not counted mid-render');
        });
        assert.strictEqual(state.pagerHosts, 2);

        run(() => {
            first();
            first();
        });
        assert.strictEqual(state.pagerHosts, 1);
        assert.true(state.hasPagerHost);

        run(() => second());
        assert.false(state.hasPagerHost);
    });

    test('the host count never drops below zero', function (assert) {
        const { state } = this;
        let unregister;
        run(() => (unregister = state.addPagerHost()));
        run(() => state.reset());
        run(() => unregister());
        assert.strictEqual(state.pagerHosts, 0);
    });

    test('the pager shows the newest source; unregistering falls back to the previous one', function (assert) {
        const { state } = this;
        const a = { meta: { total: 1 } };
        const b = { meta: { total: 2 } };
        let releaseA, releaseB;
        run(() => {
            releaseA = state.addPagerSource(a);
            releaseB = state.addPagerSource(b);
        });
        assert.strictEqual(state.pager, b);

        run(() => {
            releaseB();
            releaseB();
        });
        assert.strictEqual(state.pager, a);
        assert.strictEqual(state.pagerSources.length, 1);

        run(() => releaseA());
        assert.strictEqual(state.pager, null);
    });

    test('live and env', function (assert) {
        const { state } = this;
        run(() => state.setLive(1));
        assert.true(state.live);
        run(() => state.setLive(0));
        assert.false(state.live);
        run(() => state.setLive(undefined));
        assert.strictEqual(state.live, null);
        run(() => state.setLive(true));
        run(() => state.setLive(null));
        assert.strictEqual(state.live, null);

        run(() => state.setEnv('Production'));
        assert.strictEqual(state.env, 'Production');
        run(() => state.setEnv(''));
        assert.strictEqual(state.env, null);
    });

    test('warnings default to the warn tone and are replaced or removed by id', function (assert) {
        const { state } = this;
        run(() => {
            state.setWarning('gps', { text: '2 stale' });
            state.setWarning('sync', { text: 'Sync failed', tone: 'error' });
        });
        assert.deepEqual(state.warnings, [
            { id: 'gps', text: '2 stale', tone: 'warn' },
            { id: 'sync', text: 'Sync failed', tone: 'error' },
        ]);

        run(() => state.setWarning('gps', { text: '3 stale' }));
        assert.deepEqual(
            state.warnings.map((warning) => warning.text),
            ['3 stale', 'Sync failed']
        );

        run(() => state.clearWarning('gps'));
        assert.deepEqual(
            state.warnings.map((warning) => warning.id),
            ['sync']
        );
    });

    test('jobs start, update and finish; an update after finishing does nothing', function (assert) {
        const { state } = this;
        let job;
        run(() => (job = state.startJob('install', { label: 'Installing…', progress: 0 })));
        assert.strictEqual(job.id, 'install');
        assert.deepEqual(state.jobs, [{ id: 'install', label: 'Installing…', progress: 0 }]);

        run(() => job.update({ progress: 62 }));
        assert.deepEqual(state.jobs, [{ id: 'install', label: 'Installing…', progress: 62 }]);

        run(() => job.finish());
        assert.deepEqual(state.jobs, []);

        run(() => job.update({ progress: 80 }));
        assert.deepEqual(state.jobs, [], 'a finished job does not come back');

        run(() => state.startJob('export', { label: 'Exporting' }));
        run(() => state.finishJob('export'));
        assert.deepEqual(state.jobs, []);
    });

    test('the jobs panel of a group opens and closes, and closes with the last job of the group', function (assert) {
        const { state } = this;
        assert.strictEqual(state.jobPanel, null);
        run(() => {
            state.startJob('a', { label: 'A', group: 'Extension jobs' });
            state.startJob('b', { label: 'B', group: 'Extension jobs' });
            state.startJob('c', { label: 'C' });
            state.openJobPanel('Extension jobs');
        });
        assert.strictEqual(state.jobPanel, 'Extension jobs');

        run(() => state.finishJob('a'));
        assert.strictEqual(state.jobPanel, 'Extension jobs', 'it stays open while the group has a job');
        run(() => state.finishJob('c'));
        assert.strictEqual(state.jobPanel, 'Extension jobs', 'a job outside the group leaves it open');
        run(() => state.finishJob('b'));
        assert.strictEqual(state.jobPanel, null, 'the last job of the group closes it');

        run(() => {
            state.startJob('d', { label: 'D', group: 'Exports' });
            state.startJob('e', { label: 'E', group: 'Extension jobs' });
            state.openJobPanel('Exports');
            state.finishJob('e');
        });
        assert.strictEqual(state.jobPanel, 'Exports', 'the last job of another group leaves it open');

        run(() => state.closeJobPanel());
        assert.strictEqual(state.jobPanel, null);
        run(() => state.finishJob('missing'));
        assert.deepEqual(
            state.jobs.map((job) => job.id),
            ['d']
        );
    });

    test('resetTaskbarState and resetShellState clear the shared state', function (assert) {
        run(() => {
            taskbarState.setEnv('Staging');
            taskbarState.addPagerHost();
        });
        assert.true(taskbarState.hasPagerHost);
        resetTaskbarState();
        assert.false(taskbarState.hasPagerHost);
        assert.strictEqual(taskbarState.env, null);

        run(() => taskbarState.setLive(true));
        resetShellState();
        assert.strictEqual(taskbarState.live, null);
    });

    test('tabForItem builds the tab to open from an item', function (assert) {
        assert.deepEqual(tabForItem({ route: 'console.fleet-ops.orders', models: [1], query: { view: 'map' }, title: 'Orders', module: 'fleet-ops', color: '#3b82f6' }), {
            route: 'console.fleet-ops.orders',
            models: [1],
            query: { view: 'map' },
            title: 'Orders',
            module: 'fleet-ops',
            color: '#3b82f6',
        });
        assert.deepEqual(tabForItem({ route: 'console.iam', label: 'IAM' }), { route: 'console.iam', models: [], query: {}, title: 'IAM', module: null, color: null });
        assert.strictEqual(tabForItem({ route: 'console.home' }).title, 'console.home');
    });
});
