import { module, test } from 'qunit';
import { OptionTableViewsAdapter, SHARED_TABLE_VIEWS_OPTION, TABLE_STATE_OPTION, TABLE_VIEWS_OPTION, defaultTableViewsAdapter, normalizeView } from '@fleetbase/ember-ui/utils/table-views';

function fakeUser({ company } = {}) {
    const options = {};
    return {
        id: 'user-1',
        companyId: 'company-1',
        options,
        company,
        getOption(key, fallback) {
            return key in options ? options[key] : fallback;
        },
        setOption(key, value) {
            options[key] = value;
        },
    };
}

function fakeCompany(options = {}) {
    return {
        options,
        saves: 0,
        set(key, value) {
            this[key] = value;
        },
        async save() {
            this.saves++;
        },
    };
}

module('Unit | Utility | table-views', function () {
    test('normalizeView keeps a well-formed view', function (assert) {
        assert.strictEqual(normalizeView(null), null);
        assert.strictEqual(normalizeView({ id: 'a' }), null, 'a view needs a name');
        assert.strictEqual(normalizeView({ id: 1, name: 'x' }), null, 'and a string id');

        const view = normalizeView({ id: 'a', name: 'Late', filters: { status: 'late' }, table: { density: 'compact' }, sort: '-eta' }, true);
        assert.deepEqual(view, { id: 'a', name: 'Late', shared: true, owner: null, filters: { status: 'late' }, table: { columns: {}, order: [], density: 'compact' }, sort: '-eta' });

        const bare = normalizeView({ id: 'b', name: 'Bare', owner: 'u', filters: [1], sort: '' });
        assert.deepEqual(bare.filters, {}, 'filters must be an object');
        assert.strictEqual(bare.sort, null);
        assert.strictEqual(bare.owner, 'u');
        assert.false(bare.shared);
    });

    test('column state is a user option per table', function (assert) {
        const user = fakeUser();
        const adapter = new OptionTableViewsAdapter({ currentUser: user });

        assert.deepEqual(adapter.loadState('fleet-ops:order'), { columns: {}, order: [], density: 'comfortable' });

        adapter.saveState('fleet-ops:order', { density: 'compact', columns: { id: { sticky: 'left' } } });
        adapter.saveState('fleet-ops:driver', { density: 'compact' });
        assert.deepEqual(Object.keys(user.options[TABLE_STATE_OPTION]), ['fleet-ops:order', 'fleet-ops:driver']);
        assert.deepEqual(adapter.loadState('fleet-ops:order'), { columns: { id: { sticky: 'left' } }, order: [], density: 'compact' });
    });

    test('private views: create, rename, set default, delete', async function (assert) {
        const user = fakeUser();
        const adapter = new OptionTableViewsAdapter({ currentUser: user });

        assert.deepEqual(await adapter.loadViews('t'), { views: [], defaultViewId: null });

        const saved = await adapter.saveView('t', { name: 'Late', filters: { status: 'late' } });
        assert.strictEqual(typeof saved.id, 'string');
        assert.strictEqual(saved.owner, 'user-1', 'the creator owns a new view');

        await adapter.saveView('t', { ...saved, name: 'Late today' });
        await adapter.setDefaultView('t', saved.id);
        let loaded = await adapter.loadViews('t');
        assert.deepEqual(
            loaded.views.map((view) => view.name),
            ['Late today']
        );
        assert.strictEqual(loaded.defaultViewId, saved.id);

        const other = await adapter.saveView('t', { name: 'Other' });
        await adapter.saveView('t', { ...other, name: 'Other renamed' });
        assert.deepEqual(
            (await adapter.loadViews('t')).views.map((view) => view.name),
            ['Late today', 'Other renamed'],
            'an update replaces only that view'
        );
        await adapter.deleteView('t', other.id);
        loaded = await adapter.loadViews('t');
        assert.strictEqual(loaded.defaultViewId, saved.id, 'deleting another view keeps the default');

        await adapter.deleteView('t', saved.id);
        loaded = await adapter.loadViews('t');
        assert.deepEqual(loaded, { views: [], defaultViewId: null }, 'deleting the default clears it');

        await adapter.setDefaultView('t', undefined);
        assert.strictEqual(user.options[TABLE_VIEWS_OPTION].t.defaultViewId, null);
    });

    test('sharing moves a view onto the company and back', async function (assert) {
        const company = fakeCompany({ other: true });
        const user = fakeUser({ company });
        const adapter = new OptionTableViewsAdapter({ currentUser: user });

        assert.true(adapter.canShare);

        const view = await adapter.saveView('t', { name: 'Team view' });
        const shared = await adapter.saveView('t', { ...view, shared: true });
        assert.true(shared.shared);
        assert.strictEqual(company.saves, 1);
        assert.true(company.options.other, 'other company options are kept');
        assert.deepEqual(
            company.options[SHARED_TABLE_VIEWS_OPTION].t.map((entry) => entry.name),
            ['Team view']
        );
        assert.deepEqual(user.options[TABLE_VIEWS_OPTION].t.views, [], 'it left the private list');

        let loaded = await adapter.loadViews('t');
        assert.deepEqual(
            loaded.views.map((entry) => [entry.name, entry.shared]),
            [['Team view', true]]
        );

        await adapter.saveView('t', { ...shared, name: 'Team view 2' });
        loaded = await adapter.loadViews('t');
        assert.strictEqual(loaded.views[0].name, 'Team view 2', 'a shared view is updated in place');

        await adapter.saveView('t', { ...shared, shared: false });
        assert.deepEqual(company.options[SHARED_TABLE_VIEWS_OPTION].t, [], 'unsharing removes it from the company');
        loaded = await adapter.loadViews('t');
        assert.deepEqual(
            loaded.views.map((entry) => [entry.name, entry.shared]),
            [['Team view', false]]
        );

        const again = await adapter.saveView('t', { name: 'Shared from the start', shared: true });
        await adapter.deleteView('t', again.id);
        assert.deepEqual(company.options[SHARED_TABLE_VIEWS_OPTION].t, [], 'a shared view is deleted from the company');
    });

    test('a company without `set` is written directly', async function (assert) {
        const company = { options: null, async save() {} };
        const adapter = new OptionTableViewsAdapter({ currentUser: fakeUser({ company }) });

        await adapter.saveView('t', { name: 'x', shared: true });
        assert.strictEqual(company.options[SHARED_TABLE_VIEWS_OPTION].t.length, 1);
    });

    test('the company record falls back to the store', function (assert) {
        const record = fakeCompany();
        const user = fakeUser({ company: { name: 'not a record' } });
        user.store = { peekRecord: (type, id) => (type === 'company' && id === 'company-1' ? record : null) };

        assert.strictEqual(new OptionTableViewsAdapter({ currentUser: user }).company, record);
        assert.strictEqual(new OptionTableViewsAdapter({ currentUser: fakeUser() }).company, null);
    });

    test('without a company, sharing fails and nothing is lost', async function (assert) {
        const user = fakeUser();
        const adapter = new OptionTableViewsAdapter({ currentUser: user });
        const view = await adapter.saveView('t', { name: 'Mine' });

        assert.false(adapter.canShare);
        await assert.rejects(adapter.saveView('t', { ...view, shared: true }), /only be shared within a company/);
        assert.strictEqual((await adapter.loadViews('t')).views.length, 1);
    });

    test('it tolerates a missing or partial current user', async function (assert) {
        const adapter = new OptionTableViewsAdapter();
        assert.strictEqual(adapter.userId, null);
        assert.deepEqual(adapter.loadState('t'), { columns: {}, order: [], density: 'comfortable' });
        adapter.saveState('t', {});
        assert.deepEqual(await adapter.loadViews('t'), { views: [], defaultViewId: null });

        const user = fakeUser();
        user.options[TABLE_VIEWS_OPTION] = { t: { views: 'nope', defaultViewId: 4 } };
        assert.deepEqual(await new OptionTableViewsAdapter({ currentUser: user }).loadViews('t'), { views: [], defaultViewId: null });
    });

    test('defaultTableViewsAdapter needs a current user', function (assert) {
        const user = fakeUser();
        const adapter = defaultTableViewsAdapter({ lookup: (name) => (name === 'service:current-user' ? user : undefined) });
        assert.true(adapter instanceof OptionTableViewsAdapter);
        assert.strictEqual(adapter.currentUser, user);
        assert.strictEqual(defaultTableViewsAdapter({ lookup: () => undefined }), null);
        assert.strictEqual(defaultTableViewsAdapter(undefined), null);
    });
});
