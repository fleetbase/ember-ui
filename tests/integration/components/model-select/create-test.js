import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | model-select/create', function (hooks) {
    setupRenderingTest(hooks);

    test('before anything is searched it offers a blank one, and closes the list for it', async function (assert) {
        this.select = { actions: { close: () => assert.step('close') } };
        this.create = (term) => assert.step(`create "${term}"`);
        await render(hbs`<ModelSelect::Create @label="customer" @select={{this.select}} @onCreate={{this.create}} />`);

        assert.dom('[data-test-model-select-create]').hasText('New customer');
        await click('[data-test-model-select-create]');
        assert.verifySteps(['close', 'create ""']);
    });
});
