import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, fillIn, findAll, render, select } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | metadata-table', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.sent = [];
        this.change = (metadata) => {
            this.sent.push(metadata);
            this.set('value', metadata);
        };
    });

    test('a key the record already had is kept however it is written; a typed one has rules', async function (assert) {
        this.value = { PONumber: 'A-17', ref: 'R1', count: 3, paid: true, address: { city: 'Singapore' } };
        await render(hbs`<MetadataTable @value={{this.value}} @onChange={{this.change}} />`);

        assert.dom('[data-test-metadata-row]').exists({ count: 4 }, 'the nested one is not a row');
        assert.dom('.has-error').doesNotExist('PONumber came with the record');

        await click('[data-test-metadata-add] button, button[data-test-metadata-add]');
        assert.dom('[data-test-metadata-row]').exists({ count: 5 });
        assert.dom('[role="alert"]').doesNotExist('a row just added is not a mistake yet');

        const keys = () => findAll('input.is-key');
        await fillIn(keys()[4], 'ref');
        assert.dom('[role="alert"]').exists({ count: 2 }, 'twice is a mistake on both, the known one too');

        await fillIn(keys()[4], 'Due Date');
        assert.dom(keys()[4]).hasValue('due_date');
        assert.dom('[role="alert"]').doesNotExist();
        assert.deepEqual(this.sent[this.sent.length - 1], { address: { city: 'Singapore' }, PONumber: 'A-17', ref: 'R1', count: 3, paid: true, due_date: '' });
    });

    test('a yes or no is chosen from a list', async function (assert) {
        this.value = { paid: true };
        await render(hbs`<MetadataTable @value={{this.value}} @onChange={{this.change}} />`);

        await select('[data-test-metadata-row] select[aria-label="Value"]', '');
        assert.deepEqual(this.sent.pop(), { paid: false });
        await select('[data-test-metadata-row] select[aria-label="Value"]', 'true');
        assert.deepEqual(this.sent.pop(), { paid: true });
    });

    test('it starts again only when something else changed the metadata', async function (assert) {
        this.value = { note: 'one' };
        await render(hbs`<MetadataTable @value={{this.value}} @onChange={{this.change}} />`);

        await fillIn('[data-test-metadata-row] input[aria-label="Value"]', 'typed');
        assert.dom('[data-test-metadata-row] input[aria-label="Value"]').hasValue('typed', 'its own change comes back without a reset');

        this.set('value', { other: 'two', more: 'three' });
        assert.dom('[data-test-metadata-row]').exists({ count: 2 });
        assert.dom('input.is-key').hasValue('other');
    });

    test('a value without a key is a mistake, with or without anyone listening', async function (assert) {
        await render(hbs`<MetadataTable />`);
        await click('[data-test-metadata-add] button, button[data-test-metadata-add]');
        assert.dom('[role="alert"]').doesNotExist();

        await fillIn('[data-test-metadata-row] input[aria-label="Value"]', '12');
        assert.dom('[role="alert"]').hasText('Key is required');
        assert.dom('[data-test-metadata-row]').hasClass('has-error');
    });

    test('disabled, it only shows, and says when there is nothing', async function (assert) {
        this.value = null;
        await render(hbs`<MetadataTable @value={{this.value}} @disabled={{true}} />`);
        assert.dom('.fb-metadata-none').hasText('No metadata.');
        assert.dom('[data-test-metadata-add]').doesNotExist();
    });
});
