import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, find, findAll, settled, triggerEvent } from '@ember/test-helpers';
import { tracked } from '@glimmer/tracking';
import { hbs } from 'ember-cli-htmlbars';

class MemoryAdapter {
    userId = 'me';
    canShare = true;
    @tracked views = [];
    defaultViewId = null;
    calls = [];
    fail = null;
    nextId = 1;

    async loadViews(key) {
        this.calls.push(['load', key]);
        return { views: [...this.views], defaultViewId: this.defaultViewId };
    }

    #check() {
        if (this.fail !== null) {
            const failure = this.fail;
            this.fail = null;
            throw failure;
        }
    }

    async saveView(key, view) {
        this.#check();
        const saved = { owner: this.userId, ...view, id: view.id ?? `v${this.nextId++}` };
        const index = this.views.findIndex((candidate) => candidate.id === saved.id);
        this.views = index === -1 ? [...this.views, saved] : this.views.map((candidate) => (candidate.id === saved.id ? saved : candidate));
        this.calls.push(['save', key, saved.name]);
        return saved;
    }

    async deleteView(key, id) {
        this.#check();
        this.views = this.views.filter((view) => view.id !== id);
        this.calls.push(['delete', key, id]);
    }

    async setDefaultView(key, id) {
        this.defaultViewId = id;
        this.calls.push(['default', key, id]);
    }
}

class Table {
    @tracked filters = {};
    @tracked table = { columns: {}, order: [], density: 'comfortable' };
    @tracked sort = null;
}

const names = () => findAll('.fb-table-view').map((row) => `${row.querySelector('.fb-table-view-name').textContent.trim()}:${row.querySelector('.fb-table-view-scope').textContent.trim()}`);

module('Integration | Component | filters-picker/views', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.adapter = new MemoryAdapter();
        this.tableState = new Table();
        this.applied = [];
        this.snapshot = () => ({ filters: this.tableState.filters, table: this.tableState.table, sort: this.tableState.sort });
        this.onApply = (view) => {
            this.applied.push(view?.id ?? null);
            if (view) {
                this.tableState.filters = view.filters;
                this.tableState.table = view.table;
                this.tableState.sort = view.sort;
            } else {
                this.tableState.filters = {};
            }
        };
        this.filtersState = { isActive: false };
    });

    const VIEWS = hbs`<FiltersPicker::Views @adapter={{this.adapter}} @key="orders" @snapshot={{this.snapshot}} @onApply={{this.onApply}} @applyDefault={{this.applyDefault}} @filters={{this.filtersState}} @allLabel={{this.allLabel}} />`;

    test('save the current table as a view, then pick it and "All records"', async function (assert) {
        this.tableState.filters = { status: 'late' };
        this.filtersState = { isActive: true };
        await render(VIEWS);

        assert.dom('.fb-table-views-trigger').hasAttribute('aria-label', 'Saved views: All records');
        assert.dom('.fb-table-views-save-new').exists('filters without a view can be saved');
        assert.dom('.fb-table-views-modified').doesNotExist();

        await click('.fb-table-views-save-new');
        assert.dom('form[aria-label="New view"]').exists('the menu opens ready to name it');
        await triggerEvent('form[aria-label="New view"]', 'submit');
        assert.strictEqual(this.adapter.views.length, 0, 'a blank name saves nothing');

        await fillIn('form[aria-label="New view"] input', '  Late orders ');
        await triggerEvent('form[aria-label="New view"]', 'submit');
        assert.deepEqual(this.adapter.calls.at(-2), ['save', 'orders', 'Late orders']);
        assert.deepEqual(this.adapter.views[0].filters, { status: 'late' });
        assert.false(this.adapter.views[0].shared);
        assert.dom('form[aria-label="New view"]').doesNotExist();
        assert.deepEqual(names(), ['Late orders:yours']);
        assert.dom('.fb-table-view').hasClass('is-active');
        assert.dom('.fb-table-views-trigger').hasText('Late orders');
        assert.dom('.fb-table-views-save-new').doesNotExist();

        await click('.fb-table-view-all');
        assert.deepEqual(this.applied, [null]);
        assert.dom('.fb-table-views-menu').doesNotExist('picking closes the menu');
        assert.dom('.fb-table-views-trigger').hasText('All records');

        await click('.fb-table-views-trigger');
        await click('.fb-table-view .fb-table-view-select');
        assert.deepEqual(this.applied, [null, 'v1']);
        assert.dom('.fb-table-views-trigger').hasText('Late orders');
    });

    test('a changed table is marked modified; update saves it or save it as new', async function (assert) {
        this.adapter.views = [{ id: 'a', name: 'Mine', filters: { status: 'a' }, table: undefined, sort: null, owner: 'me' }];
        await render(VIEWS);
        await click('.fb-table-views-trigger');
        await click('.fb-table-view-select:not(.fb-table-view-all)');

        this.tableState.filters = { status: 'b' };
        await settled();
        assert.dom('.fb-table-views-modified').hasText('● modified');
        assert.dom('.fb-table-views-update').hasText('Update “Mine”');
        assert.dom('.fb-table-views-save-new').exists();

        await click('.fb-table-views-update');
        assert.deepEqual(this.adapter.views[0].filters, { status: 'b' });
        assert.dom('.fb-table-views-modified').doesNotExist();
    });

    test('a shared view owned by someone else cannot be changed, only picked or made default', async function (assert) {
        this.adapter.views = [{ id: 't', name: 'Team', filters: { a: '1' }, shared: true, owner: 'them' }];
        await render(VIEWS);
        await click('.fb-table-views-trigger');

        assert.deepEqual(names(), ['Team:team']);
        assert.dom('.fb-table-view-rename').doesNotExist();
        assert.dom('.fb-table-view-delete').doesNotExist();

        await click('.fb-table-view-select:not(.fb-table-view-all)');
        this.tableState.filters = { a: '2' };
        await settled();
        assert.dom('.fb-table-views-modified').exists();
        assert.dom('.fb-table-views-update').doesNotExist('no update for a view you cannot edit');
    });

    test('rename, share, default and delete', async function (assert) {
        this.adapter.views = [
            { id: 'a', name: 'First', filters: {}, owner: 'me' },
            { id: 'b', name: 'Second', filters: { x: '1' }, shared: true },
        ];
        await render(VIEWS);
        await click('.fb-table-views-trigger');
        assert.deepEqual(names(), ['First:yours', 'Second:team'], 'a shared view without an owner can be edited');
        assert.dom('[data-view="a"]').hasClass('is-active', 'the view the table matches is active');
        assert.dom('.fb-table-views-trigger').hasText('First');

        await click('[aria-label="Rename First"]');
        assert.dom('form[aria-label="Rename view"] input').hasValue('First');
        await fillIn('form[aria-label="Rename view"] input', 'Renamed');
        await triggerEvent('form[aria-label="Rename view"]', 'submit');
        assert.deepEqual(names(), ['Renamed:yours', 'Second:team']);

        await click('[data-view="a"] [aria-label="Share with team"]');
        assert.true(this.adapter.views[0].shared);
        assert.dom('[data-view="a"] .fb-table-view-share').hasAttribute('aria-pressed', 'true').hasAttribute('aria-label', 'Stop sharing with team');

        await click('[data-view="b"] [aria-label="Make default"]');
        assert.strictEqual(this.adapter.defaultViewId, 'b');
        assert.deepEqual(names(), ['Renamed:team', 'Second:default']);
        await click('[data-view="b"] [aria-label="Stop using as default"]');
        assert.strictEqual(this.adapter.defaultViewId, null);

        await click('[data-view="b"] .fb-table-view-select');
        await click('.fb-table-views-trigger');
        await click('[aria-label="Delete Second"]');
        assert.deepEqual(names(), ['Renamed:team']);
        assert.dom('.fb-table-views-trigger').hasText('All records', 'the deleted view is no longer chosen');

        await click('[aria-label="Delete Renamed"]');
        assert.deepEqual(names(), []);
    });

    test('without sharing there is no share button; closing the menu drops a half-typed name', async function (assert) {
        this.adapter.canShare = false;
        this.adapter.views = [{ id: 'a', name: 'First', filters: { q: '1' }, owner: 'me' }];
        this.allLabel = 'Every order';
        await render(VIEWS);
        assert.dom('.fb-table-views-trigger').hasText('Every order');

        await click('.fb-table-views-trigger');
        assert.dom('.fb-table-view-share').doesNotExist();
        await click('.fb-table-view-create');
        await fillIn('form[aria-label="New view"] input', 'Half');
        await click('.fb-table-views-trigger');
        await click('.fb-table-views-trigger');
        assert.dom('form[aria-label="New view"]').doesNotExist();
        assert.dom('.fb-table-view-create').exists();
    });

    test('a failed save says so in the menu', async function (assert) {
        this.adapter.views = [{ id: 'a', name: 'First', filters: {}, owner: 'me' }];
        await render(VIEWS);
        await click('.fb-table-views-trigger');

        this.adapter.fail = new Error('Views can only be shared within a company.');
        await click('[aria-label="Share with team"]');
        assert.dom('.fb-table-views-error[role="alert"]').hasText('Views can only be shared within a company.');

        this.adapter.fail = undefined;
        await click('[aria-label="Delete First"]');
        assert.dom('.fb-table-views-error').hasText('The view could not be saved.');

        await click('.fb-table-view-create');
        await fillIn('form[aria-label="New view"] input', 'X');
        this.adapter.fail = new Error('Nope');
        await triggerEvent('form[aria-label="New view"]', 'submit');
        assert.dom('.fb-table-views-error').hasText('Nope');
        assert.dom('[data-view="a"]').hasClass('is-active', 'a failed create selects nothing');
    });

    test('with applyDefault the default view is applied once loaded', async function (assert) {
        this.adapter.views = [{ id: 'd', name: 'Default', filters: { s: '1' } }];
        this.adapter.defaultViewId = 'd';
        this.applyDefault = true;
        await render(VIEWS);
        assert.deepEqual(this.applied, ['d']);
        assert.dom('.fb-table-views-trigger').hasText('Default');

        this.adapter.defaultViewId = null;
        this.applied = [];
        await render(VIEWS);
        assert.deepEqual(this.applied, [], 'no default, nothing applied');
        assert.ok(find('.fb-table-views'));
    });
});
