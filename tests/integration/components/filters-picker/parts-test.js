import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, find, findAll, select } from '@ember/test-helpers';
import { tracked } from '@glimmer/tracking';
import { hbs } from 'ember-cli-htmlbars';
import TableFilters from '@fleetbase/ember-ui/utils/table-filters';

const STATUS = { label: 'Status', valuePath: 'status', filterable: true, filterOperators: ['not', 'is-empty'] };
const DRIVER = { label: 'Driver', valuePath: 'driver_uuid', filterParam: 'driver', filterable: true };
const NOTES = { label: 'Notes', valuePath: 'notes', filterable: true, filterComponent: 'filter/string', filterLabel: 'Note text' };
const COLUMNS = [STATUS, DRIVER, NOTES];

class Params {
    @tracked values = {};
}

function makeFilters({ params = {}, treeParam } = {}) {
    const store = new Params();
    store.values = { ...params };
    const writes = [];
    const filters = new TableFilters({
        columns: () => COLUMNS,
        read: (key) => store.values[key],
        write: (changes) => {
            writes.push(changes);
            store.values = { ...store.values, ...changes };
        },
        treeParam,
    });
    return { filters, writes, store };
}

const chipText = () => findAll('.fb-filter-bar > .fb-filter-chip').map((chip) => chip.textContent.replace(/\s+/g, ' ').trim());

module('Integration | Component | filters-picker (canvas parts)', function (hooks) {
    setupRenderingTest(hooks);

    module('value-editor', function () {
        test('it renders the column’s own control, or a string filter', async function (assert) {
            const changes = [];
            this.set('column', NOTES);
            this.set('onChange', (filter, value) => changes.push([filter.label, value]));
            await render(hbs`<FiltersPicker::ValueEditor @column={{this.column}} @value="abc" @onChange={{this.onChange}} />`);

            assert.dom('.filter-string input').hasValue('abc');
            assert.dom('.filter-string input').hasAttribute('placeholder', 'Note text');
            await fillIn('.filter-string input', 'xyz');
            assert.deepEqual(changes, [['Notes', 'xyz']]);

            this.set('column', { label: 'Plain', valuePath: 'plain' });
            assert.dom('.filter-string input').hasAttribute('placeholder', 'Plain', 'no filterComponent means a string filter');
        });
    });

    module('add-filter', function (hooks) {
        hooks.beforeEach(function () {
            this.done = 0;
            this.onDone = () => this.done++;
        });

        test('find a field, pick an operator and a value, then add it', async function (assert) {
            const { filters, writes } = makeFilters();
            this.set('filters', filters);
            await render(hbs`<FiltersPicker::AddFilter @filters={{this.filters}} @onDone={{this.onDone}} />`);

            assert.dom('[role="dialog"]').hasAttribute('aria-label', 'Add filter');
            assert.dom('.fb-filter-editor-hint').exists();
            assert.dom('.fb-filter-editor-apply').isDisabled();
            assert.deepEqual(
                findAll('[role="option"]').map((option) => option.textContent.trim()),
                ['Status', 'Driver', 'Note text']
            );

            await fillIn('[aria-label="Find a field"]', 'driv');
            assert.deepEqual(
                findAll('[role="option"]').map((option) => option.textContent.trim()),
                ['Driver']
            );
            await fillIn('[aria-label="Find a field"]', 'zzz');
            assert.dom('.fb-filter-editor-empty').hasText('No fields match “zzz”');
            await fillIn('[aria-label="Find a field"]', '');

            await click(findAll('[role="option"]')[0]);
            assert.dom('[role="option"].is-selected').hasAttribute('aria-selected', 'true');
            assert.dom('.fb-filter-editor-title').hasText('Status');
            assert.deepEqual(
                findAll('.fb-filter-editor-operator option').map((option) => option.value),
                ['is', 'not', 'is-empty']
            );

            await fillIn('.fb-filter-editor-control input', 'active');
            assert.dom('.fb-filter-editor-apply').isNotDisabled();
            await click('.fb-filter-editor-apply');
            assert.strictEqual(writes.at(-1).status, 'active');
            assert.strictEqual(this.done, 1);
        });

        test('picking another field resets the operator and value, and the same one keeps them', async function (assert) {
            const { filters } = makeFilters();
            this.set('filters', filters);
            await render(hbs`<FiltersPicker::AddFilter @filters={{this.filters}} />`);

            await click(findAll('[role="option"]')[0]);
            await select('.fb-filter-editor-operator', 'not');
            await fillIn('.fb-filter-editor-control input', 'x');
            await click(findAll('[role="option"]')[0]);
            assert.dom('.fb-filter-editor-operator').hasValue('not', 'the same field keeps its operator');
            assert.dom('.fb-filter-editor-control input').hasValue('x');

            await click(findAll('[role="option"]')[1]);
            assert.dom('.fb-filter-editor-title').hasText('Driver');
            assert.dom('.fb-filter-editor-control input').hasValue('', 'a new field starts empty');
            assert.dom('.fb-filter-editor-apply').isDisabled();
        });

        test('a valueless operator needs no value, and clearing a value disables apply', async function (assert) {
            const { filters, writes } = makeFilters();
            this.set('filters', filters);
            await render(hbs`<FiltersPicker::AddFilter @filters={{this.filters}} />`);

            await click(findAll('[role="option"]')[0]);
            await fillIn('.fb-filter-editor-control input', 'x');
            await click('.fb-filter-editor-control .clear-button');
            assert.dom('.fb-filter-editor-apply').isDisabled('cleared');

            await select('.fb-filter-editor-operator', 'is-empty');
            assert.dom('.fb-filter-editor-control').doesNotExist();
            await click('.fb-filter-editor-apply');
            assert.strictEqual(writes.at(-1).status_isNull, '1', 'without onDone it still applies');
        });

        test('editing a filter starts from it and replaces it', async function (assert) {
            const { filters, writes } = makeFilters({ params: { status_not: 'x' } });
            this.set('filters', filters);
            this.set('editing', filters.chips[0].condition);
            await render(hbs`<FiltersPicker::AddFilter @filters={{this.filters}} @editing={{this.editing}} @onDone={{this.onDone}} />`);

            assert.dom('[role="dialog"]').hasAttribute('aria-label', 'Edit filter');
            assert.dom('[role="listbox"]').doesNotExist('the field is fixed');
            assert.dom('.fb-filter-editor-operator').hasValue('not');
            assert.dom('.fb-filter-editor-control input').hasValue('x');
            assert.dom('.fb-filter-editor-apply').hasText('Update filter');

            await select('.fb-filter-editor-operator', 'is');
            await click('.fb-filter-editor-apply');
            assert.strictEqual(writes.at(-1).status_not, null);
            assert.strictEqual(writes.at(-1).status, 'x');

            await click('.fb-filter-editor-cancel');
            assert.strictEqual(this.done, 2);
        });

        test('cancel without onDone, and apply while it cannot, do nothing', async function (assert) {
            const { filters, writes } = makeFilters();
            this.set('filters', filters);
            await render(hbs`<FiltersPicker::AddFilter @filters={{this.filters}} />`);

            await click('.fb-filter-editor-cancel');
            find('.fb-filter-editor-apply').disabled = false;
            await click('.fb-filter-editor-apply');
            assert.deepEqual(writes, []);
        });
    });

    module('chip', function () {
        test('it shows the filter, edits it in a popover and removes it', async function (assert) {
            const { filters } = makeFilters({ params: { status: 'active', status_isNull: '1' } });
            const removed = [];
            this.set('filters', filters);
            this.set('chip', filters.chips[0]);
            this.set('valueless', filters.chips[1]);
            this.set('onRemove', (id) => removed.push(id));
            await render(hbs`
                <FiltersPicker::Chip @chip={{this.chip}} @filters={{this.filters}} @onRemove={{this.onRemove}} class="one" />
                <FiltersPicker::Chip @chip={{this.valueless}} @filters={{this.filters}} class="two" />
            `);

            assert.dom('.one').hasAttribute('data-filter', 'status');
            assert.dom('.one .fb-filter-chip-value').hasText('active');
            assert.dom('.two .fb-filter-chip-value').doesNotExist('a valueless filter shows no value');

            await click('.one .fb-filter-chip-body');
            assert.dom('.fb-filter-popover [role="dialog"]').hasAttribute('aria-label', 'Edit filter');
            await click('.fb-filter-popover .fb-filter-editor-cancel');
            assert.dom('.fb-filter-popover').doesNotExist('done closes it');

            await click('.one .fb-filter-chip-remove');
            await click('.two .fb-filter-chip-remove');
            assert.deepEqual(removed, ['status']);
        });
    });

    module('condition-row', function () {
        test('it edits a field, operator and value through onChange', async function (assert) {
            const { filters } = makeFilters();
            const changes = [];
            let removed = 0;
            this.set('filters', filters);
            this.set('row', { key: 'r1', param: null, operatorId: null, value: null });
            this.set('onChange', (change) => {
                changes.push(change);
                this.set('row', { ...this.row, ...change });
            });
            this.set('onRemove', () => removed++);
            await render(hbs`<FiltersPicker::ConditionRow @row={{this.row}} @filters={{this.filters}} @joiner="WHERE" @onChange={{this.onChange}} @onRemove={{this.onRemove}} />`);

            assert.dom('.fb-filter-condition-joiner').hasText('WHERE');
            assert.dom('[aria-label="Operator"]').isDisabled('no operator before a field');
            assert.dom('.fb-filter-condition-value input').doesNotExist();

            await select('[aria-label="Field"]', 'status');
            assert.deepEqual(changes.at(-1), { param: 'status', operatorId: null, value: null });
            assert.dom('[aria-label="Operator"]').isNotDisabled().hasValue('is');

            await fillIn('.fb-filter-condition-value input', 'a');
            assert.deepEqual(changes.at(-1), { value: 'a' });
            await click('.fb-filter-condition-value .clear-button');
            assert.deepEqual(changes.at(-1), { value: null });

            await select('[aria-label="Operator"]', 'is-empty');
            assert.deepEqual(changes.at(-1), { operatorId: 'is-empty' });
            assert.dom('.fb-filter-condition-value input').doesNotExist('valueless');

            await select('[aria-label="Field"]', '');
            assert.deepEqual(changes.at(-1), { param: null, operatorId: null, value: null });

            await click('.fb-filter-condition-remove');
            assert.strictEqual(removed, 1);
        });

        test('remove without a handler does nothing', async function (assert) {
            const { filters } = makeFilters();
            this.set('filters', filters);
            this.set('row', { key: 'r1', param: 'driver', operatorId: 'nope', value: 'd' });
            await render(hbs`<FiltersPicker::ConditionRow @row={{this.row}} @filters={{this.filters}} @joiner="AND" />`);

            assert.dom('[aria-label="Operator"]').hasValue('is', 'an unknown operator falls back to the first');
            await click('.fb-filter-condition-remove');
            assert.dom('.fb-filter-condition').exists();
        });
    });

    module('bar', function () {
        test('chips, add, clear and status', async function (assert) {
            const { filters } = makeFilters({ params: { status: 'active', driver: 'd1' } });
            this.set('filters', filters);
            await render(hbs`<FiltersPicker::Bar @filters={{this.filters}} @status="14 orders" />`);

            assert.dom('.fb-filter-bar').hasAttribute('role', 'group');
            assert.deepEqual(chipText(), ['Status is active', 'Driver is d1']);
            assert.dom('[role="status"]').hasText('14 orders');

            await click('.fb-filter-bar [aria-label="Remove Status filter"]');
            assert.deepEqual(chipText(), ['Driver is d1']);

            await click('.fb-filter-add');
            await click(findAll('.fb-filter-popover [role="option"]')[2]);
            await fillIn('.fb-filter-popover .fb-filter-editor-control input', 'late');
            await click('.fb-filter-popover .fb-filter-editor-apply');
            assert.dom('.fb-filter-popover').doesNotExist();
            assert.deepEqual(chipText(), ['Driver is d1', 'Note text matches late']);

            await click('.fb-filter-clear');
            assert.deepEqual(chipText(), []);
            assert.dom('.fb-filter-clear').doesNotExist();
        });

        test('without a status there is none; groups open the builder and can be removed', async function (assert) {
            const { filters } = makeFilters({ treeParam: 'filters' });
            filters.applyTree({
                match: 'all',
                items: [
                    filters.makeCondition(STATUS, 'is', 'a'),
                    { match: 'any', items: [filters.makeCondition(DRIVER, 'is', 'd')] },
                    { match: 'all', items: [filters.makeCondition(DRIVER, 'is', 'e'), filters.makeCondition(NOTES, 'matches', 'n')] },
                ],
            });
            this.set('filters', filters);
            await render(hbs`<FiltersPicker::Bar @filters={{this.filters}} />`);

            assert.dom('[role="status"]').doesNotExist();
            const groups = findAll('.fb-filter-chip.is-group');
            assert.strictEqual(groups.length, 2);
            assert.dom(groups[0]).hasText('Group match any 1 condition');
            assert.dom(groups[1]).hasText('Group match all 2 conditions');

            await click(groups[0].querySelector('.fb-filter-chip-body'));
            assert.dom('.fb-filter-advanced-sheet').exists();
            await click('.fb-filter-advanced-cancel');
            assert.dom('.fb-filter-advanced-sheet').doesNotExist();

            await click(findAll('.fb-filter-chip.is-group [aria-label="Remove group"]')[0]);
            assert.strictEqual(findAll('.fb-filter-chip.is-group').length, 1);
        });
    });

    module('advanced', function () {
        test('without group support it builds an all-of list', async function (assert) {
            const { filters, writes } = makeFilters({ params: { status: 'a' } });
            let closed = 0;
            this.set('filters', filters);
            this.set('onClose', () => closed++);
            await render(hbs`<FiltersPicker::Advanced @filters={{this.filters}} @onClose={{this.onClose}} />`);

            assert.dom('[aria-label="Match"]').isDisabled();
            assert.dom('.fb-filter-advanced-note').exists();
            assert.dom(findAll('.fb-filter-advanced-buttons button')[1]).isDisabled('no groups');
            assert.strictEqual(findAll('.fb-filter-condition').length, 1);
            assert.dom('.fb-filter-condition [aria-label="Field"]').hasValue('status');

            await click('.fb-filter-advanced-buttons .fb-filter-advanced-add');
            const rows = findAll('.fb-filter-condition');
            assert.dom(rows[1].querySelector('.fb-filter-condition-joiner')).hasText('AND');
            await select(rows[1].querySelector('[aria-label="Field"]'), 'driver');
            await fillIn(rows[1].querySelector('.fb-filter-condition-value input'), 'd');

            await click('.fb-filter-advanced-buttons .fb-filter-advanced-add');
            await click('.fb-filter-advanced-apply');
            assert.deepEqual(writes.at(-1), { status: 'a', status_not: null, status_isNull: null, driver: 'd', notes: null }, 'blank rows are skipped');
            assert.strictEqual(closed, 1);
        });

        test('with group support it builds groups and "match any"', async function (assert) {
            const { filters, writes } = makeFilters({ treeParam: 'filters' });
            this.set('filters', filters);
            await render(hbs`<FiltersPicker::Advanced @filters={{this.filters}} />`);

            assert.dom('.fb-filter-advanced-empty').hasText('No conditions yet.');
            assert.dom('.fb-filter-advanced-note').doesNotExist();
            await select('[aria-label="Match"]', 'any');

            await click('.fb-filter-advanced-buttons .fb-filter-advanced-add');
            await select('.fb-filter-condition [aria-label="Field"]', 'status');
            await select('.fb-filter-condition [aria-label="Operator"]', 'is-empty');

            await click('.fb-filter-advanced-buttons .fb-filter-advanced-add');
            assert.dom(findAll('.fb-filter-condition-joiner')[1]).hasText('OR', 'match any joins with OR');
            await select(findAll('.fb-filter-condition [aria-label="Field"]')[1], 'driver');

            await click(findAll('.fb-filter-advanced-buttons button')[1]);
            const group = find('.fb-filter-group');
            assert.dom(group.querySelector('.fb-filter-condition-joiner')).hasText('WHERE');
            await select(group.querySelector('[aria-label="Group match"]'), 'all');
            await select(group.querySelector('[aria-label="Field"]'), 'driver');
            await fillIn(group.querySelector('.fb-filter-condition-value input'), 'd');
            await click(group.querySelector('.fb-filter-advanced-add'));
            assert.dom(findAll('.fb-filter-group .fb-filter-condition-joiner')[1]).hasText('AND');
            await click(findAll('.fb-filter-group .fb-filter-condition-remove')[1]);

            await click(findAll('.fb-filter-advanced-buttons button')[1]);
            await click(findAll('.fb-filter-group-remove')[1]);
            await click(findAll('.fb-filter-advanced-buttons button')[1]);

            await click('.fb-filter-advanced-apply');
            assert.strictEqual(
                writes.at(-1).filters,
                '{"m":"any","c":[["status","is-empty","1"],{"m":"all","c":[["driver","is","d"]]}]}',
                'a row without a value and an empty group are dropped'
            );
        });

        test('it starts from the current tree, groups included', async function (assert) {
            const { filters } = makeFilters({ treeParam: 'filters' });
            filters.applyTree({ match: 'any', items: [filters.makeCondition(STATUS, 'is', 'a'), { match: 'all', items: [filters.makeCondition(DRIVER, 'is', 'd')] }] });
            this.set('filters', filters);
            await render(hbs`<FiltersPicker::Advanced @filters={{this.filters}} />`);

            assert.dom('[aria-label="Match"]').hasValue('any');
            assert.dom(findAll('.fb-filter-condition-joiner')[0]).hasText('WHERE');
            assert.dom('.fb-filter-group [aria-label="Group match"]').hasValue('all');
            assert.dom('.fb-filter-group [aria-label="Field"]').hasValue('driver');
        });
    });
});
