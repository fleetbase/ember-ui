import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, fillIn, render, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | modals/edit-metadata', function (hooks) {
    setupRenderingTest(hooks);

    const TEMPLATE = hbs`<Modals::EditMetadata @options={{this.options}} @onConfirm={{this.onConfirm}} @onDecline={{this.onDecline}} />`;

    test('it renders an editable row per metadata entry', async function (assert) {
        this.set('options', { metadata: { driver: 'Alex', attempts: '2' } });

        await render(TEMPLATE);

        const values = findAll('input').map((input) => input.value);
        assert.true(values.includes('driver'), 'the key is editable');
        assert.true(values.includes('Alex'), 'the value is editable');
    });

    test('empty metadata offers to add a key, and what is typed is given back', async function (assert) {
        this.set('options', { metadata: {}, onChange: (metadata) => (this.changed = metadata) });

        await render(TEMPLATE);
        assert.dom('[data-test-metadata-row]').doesNotExist();

        await click('[data-test-metadata-add]');
        assert.dom('[role="alert"]').doesNotExist('an empty row is not a mistake yet');
        await fillIn('[data-test-metadata-row] .is-key', 'PO Number');
        await fillIn('[data-test-metadata-row] td:nth-child(2) input', 'PO-88213');

        assert.deepEqual(this.changed, { po_number: 'PO-88213' });
    });

    test('it renders with no options at all', async function (assert) {
        await render(hbs`<Modals::EditMetadata />`);

        assert.dom(this.element).doesNotContainText('undefined');
    });
});
