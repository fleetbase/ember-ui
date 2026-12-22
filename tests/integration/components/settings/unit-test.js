import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | settings/unit', function (hooks) {
    setupRenderingTest(hooks);

    test('the field it yields with its unit joined on the right', async function (assert) {
        await render(hbs`<Settings::Unit @unit="min" @class="extra" data-test-unit><input type="number" data-test-input /></Settings::Unit>`);

        assert.dom('[data-test-unit]').hasClass('fb-settings-unit').hasClass('extra');
        assert.dom('[data-test-unit] [data-test-input] + .fb-settings-unit-label').hasText('min');
    });
});
