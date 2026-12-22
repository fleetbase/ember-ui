import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';
import { setOwner } from '@ember/application';
import {
    currentRouteController,
    currentSettings,
    isSettingsPage,
    settingsPageGroups,
    isSettingsRoute,
    registerSettingsScope,
    reportsDrafts,
    settingsActions,
    settingsFieldOf,
    settingsPages,
    settingsScopeOf,
} from '@fleetbase/ember-ui/utils/settings-page';

function element(html) {
    const host = document.createElement('div');
    host.innerHTML = html;
    return host;
}

module('Unit | Utility | settings-page', function (hooks) {
    setupTest(hooks);

    test('isSettingsRoute: a route with a settings segment', function (assert) {
        assert.true(isSettingsRoute('console.fleet-ops.settings.routing'));
        assert.true(isSettingsRoute('console.settings'));
        assert.true(isSettingsRoute('settings.index'));
        assert.false(isSettingsRoute('console.fleet-ops.operations.orders'));
        assert.false(isSettingsRoute('console.iam.settings-sync'), 'a segment, not a prefix');
        assert.false(isSettingsRoute(null));
        assert.false(isSettingsRoute(undefined));
    });

    test('registerSettingsScope: routes outside a module become settings pages with the scope’s pages; the nearest scope wins', function (assert) {
        const profile = { title: 'Profile', route: 'console.account.index' };
        const undoAccount = registerSettingsScope('console.account', { title: 'Account', color: '#111', pages: () => [profile] });
        const undoAuth = registerSettingsScope('console.account.auth', { title: 'Sign-in', heading: 'Sign-in and security', pages: [profile] });
        const undoEmpty = registerSettingsScope('console.empty', { pages: () => null });

        assert.true(isSettingsRoute('console.account.index'));
        assert.true(isSettingsRoute('console.account'));
        assert.false(isSettingsRoute('console.accounting'), 'a segment, not a prefix');
        assert.deepEqual(settingsScopeOf('console.account.index'), { route: 'console.account', title: 'Account', color: '#111', heading: null, pages: [profile] });
        assert.deepEqual(
            settingsScopeOf('console.account.auth'),
            { route: 'console.account.auth', title: 'Sign-in', color: null, heading: 'Sign-in and security', pages: [profile] },
            'pages may be a list; a heading names the rail'
        );
        assert.deepEqual(settingsScopeOf('console.empty.index'), { route: 'console.empty', title: '', color: null, heading: null, pages: [] });
        assert.strictEqual(settingsScopeOf('console.fleet-ops.settings'), null);
        assert.strictEqual(settingsScopeOf(null), null);

        const other = registerSettingsScope('console.account', { title: 'Other', pages: [] });
        undoAccount();
        assert.strictEqual(settingsScopeOf('console.account.index').title, 'Other', 'undoing a replaced registration leaves the new one');
        other();
        undoAuth();
        undoEmpty();
        assert.false(isSettingsRoute('console.account.index'));
        assert.strictEqual(settingsScopeOf('console.account.index'), null);

        registerSettingsScope(null, {})();
        registerSettingsScope('console.nothing')();
        assert.false(isSettingsRoute('console.nothing'), 'nothing registers without a route and a scope');
    });

    test('reportsDrafts: a scope whose pages report their own drafts, and only it', function (assert) {
        const undoAdmin = registerSettingsScope('console.admin', { title: 'System admin', reportsDrafts: true, pages: [] });
        const undoAccount = registerSettingsScope('console.account', { title: 'Account', pages: [] });

        assert.true(reportsDrafts('console.admin.virtual'));
        assert.false(reportsDrafts('console.account.index'), 'a scope without it');
        assert.false(reportsDrafts('console.fleet-ops.settings.routing'), 'a module’s settings');
        assert.false(reportsDrafts(null));

        undoAdmin();
        undoAccount();
    });

    test('settingsPages: the settings items across a module’s groups', function (assert) {
        const hub = { title: 'Settings Hub', route: 'console.fleet-ops.settings.index' };
        const routing = { title: 'Routing', route: 'console.fleet-ops.settings.routing' };
        const groups = [
            { title: 'Operations', items: [{ title: 'Orders', route: 'console.fleet-ops.operations.orders' }] },
            { title: 'Settings', items: [hub, routing] },
            { title: 'Empty' },
        ];

        assert.deepEqual(settingsPages(groups), [hub, routing]);
        assert.deepEqual(settingsPages(null), []);
    });

    test('an extension’s page in a module’s settings section is a settings page too', function (assert) {
        const virtual = (section) => ({ currentRouteName: 'console.fleet-ops.virtual', currentRoute: { params: { section, slug: 'loconav' }, queryParams: {} } });
        const loconav = { title: 'LocoNav', route: 'console.fleet-ops.virtual', section: 'settings', slug: 'loconav' };
        const drivers = { title: 'Drivers', route: 'console.fleet-ops.virtual', section: 'resources', slug: 'drivers' };

        assert.true(isSettingsPage(virtual('settings')));
        assert.false(isSettingsPage(virtual('resources')));
        assert.false(isSettingsPage({ currentRouteName: 'console.fleet-ops.virtual', currentRoute: null }));
        assert.deepEqual(settingsPages([{ items: [loconav, drivers] }]), [loconav]);

        const universe = { menuService: { getMenuItems: () => [loconav, drivers] } };
        assert.deepEqual(
            currentSettings(universe, virtual('settings'), { id: 'fleet-ops', title: 'Fleet-Ops' }),
            { entry: { id: 'fleet-ops', title: 'Fleet-Ops' }, pages: [loconav] },
            'every page, when no abilities are given'
        );
    });

    test('settingsPageGroups lists every page when no query is given', function (assert) {
        const router = { currentRouteName: 'console.fleet-ops.settings.routing', currentRoute: { params: {}, queryParams: {} } };
        const pages = [
            { title: 'Routing', route: 'console.fleet-ops.settings.routing' },
            { title: 'Payments', route: 'console.fleet-ops.settings.payments', group: 'Money' },
        ];
        const groups = settingsPageGroups(pages, { router, drafts: new Set(['console.fleet-ops.settings.payments']) });
        assert.deepEqual(
            groups.map(({ title, pages }) => [title, pages.map(({ title, isCurrent, isEdited }) => [title, isCurrent, isEdited])]),
            [
                [null, [['Routing', true, false]]],
                ['Money', [['Payments', false, true]]],
            ]
        );
    });

    /* eslint-disable ember/no-private-routing-service -- the private router is what it reads */
    test('currentRouteController: the leaf route’s controller, else null', function (assert) {
        const controller = { name: 'routing' };
        const routerFor = (main) => {
            const router = {};
            setOwner(router, { lookup: (name) => (name === 'router:main' ? main : null) });
            return router;
        };

        assert.strictEqual(currentRouteController(routerFor({ _routerMicrolib: { currentRouteInfos: [{ route: {} }, { route: { controller } }] } })), controller);
        assert.strictEqual(currentRouteController(routerFor({ _routerMicrolib: { currentRouteInfos: [] } })), null, 'no routes yet');
        assert.strictEqual(currentRouteController(routerFor({ _routerMicrolib: {} })), null);
        assert.strictEqual(currentRouteController(routerFor(null)), null);
        assert.strictEqual(currentRouteController(routerFor({ _routerMicrolib: { currentRouteInfos: [{}] } })), null, 'a route info without a route');
        assert.strictEqual(currentRouteController(null), null);
    });

    /* eslint-enable ember/no-private-routing-service */

    test('settingsActions: the controller’s save and discard', function (assert) {
        const calls = [];
        const task = (name) => ({ perform: () => calls.push(name) });

        const withTasks = settingsActions({ saveSettings: task('save'), getSettings: task('get') });
        withTasks.save();
        withTasks.discard();
        assert.deepEqual(calls, ['save', 'get'], 'getSettings reloads the saved values');

        const controller = {
            saveSettings: task('save'),
            getSettings: task('get'),
            discardSettings() {
                calls.push(this === controller ? 'discard on the controller' : 'discard elsewhere');
            },
        };
        settingsActions(controller).discard();
        assert.strictEqual(calls[calls.length - 1], 'discard on the controller', 'discardSettings wins, called on the controller');

        const model = { rollbackAttributes: () => calls.push('rollback') };
        settingsActions({ saveSettings: task('save'), model }).discard();
        assert.strictEqual(calls[calls.length - 1], 'rollback', 'a page that saves a record and has no discard rolls the record back');
        assert.strictEqual(settingsActions({ model }).discard, null, 'no rollback without a saveSettings');
        assert.strictEqual(settingsActions({ saveSettings: task('save'), model: {} }).discard, null, 'nor for a model that is not a record');

        assert.deepEqual(settingsActions({ save: task('x') }), { save: null, discard: null }, 'only saveSettings counts');
        assert.deepEqual(settingsActions(null), { save: null, discard: null });
    });

    test('settingsFieldOf: the field an edit counts under', function (assert) {
        const host = element(`
            <div class="input-group"><div class="flex"><label> Routing Service </label></div><select id="a"></select></div>
            <input aria-label="Max stops" id="b">
            <input name="unit" id="c">
            <input id="d">
            <input>
            <input type="search" aria-label="Find">
            <div data-settings-ignore><input aria-label="Ignored"></div>
            <div class="fb-settings-row"><label data-settings-label="Grace period">Grace period <span>ⓘ The minutes after pickup</span></label><input id="e"></div>
        `);
        const inputs = host.querySelectorAll('select, input');

        assert.strictEqual(settingsFieldOf(inputs[0]), 'Routing Service', 'its field’s label');
        assert.strictEqual(settingsFieldOf(inputs[1]), 'Max stops', 'its own label');
        assert.strictEqual(settingsFieldOf(inputs[2]), 'unit', 'its name');
        assert.strictEqual(settingsFieldOf(inputs[3]), 'd', 'its id');
        assert.strictEqual(settingsFieldOf(host.querySelector('#e')), 'Grace period', 'a settings row’s label, without its tooltip');
        assert.strictEqual(settingsFieldOf(inputs[4]), null, 'nothing to name it by');
        assert.strictEqual(settingsFieldOf(inputs[5]), null, 'a search is not a setting');
        assert.strictEqual(settingsFieldOf(inputs[6]), null, 'left out');
        assert.strictEqual(settingsFieldOf(null), null);
        assert.strictEqual(settingsFieldOf({}), null, 'not an element');
    });
});
