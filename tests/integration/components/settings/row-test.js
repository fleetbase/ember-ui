import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | settings/row', function (hooks) {
    setupRenderingTest(hooks);

    test('a label with a tip and a sub-line beside the control it yields', async function (assert) {
        await render(hbs`
            <Settings::Row @label="Grace period" @sub="Minutes after pickup" @tip="Before a stop is late" @for="grace" @indent={{true}} @stacked={{true}} @class="extra" data-test-row>
                <input id="grace" data-test-input />
            </Settings::Row>
        `);

        assert.dom('[data-test-row]').hasClass('fb-settings-row').hasClass('is-indented').hasClass('is-stacked').hasClass('extra').hasAttribute('data-settings-row');
        assert.dom('.fb-settings-row-name').hasAttribute('for', 'grace').hasAttribute('data-settings-label', 'Grace period').containsText('Grace period');
        assert.dom('.fb-settings-row-name .fb-settings-tip').hasAttribute('aria-label', 'Before a stop is late');
        assert.dom('.fb-settings-row-sub').hasText('Minutes after pickup');
        assert.dom('.fb-settings-row-control [data-test-input]').exists();
    });

    test('a plain row: no tip, no sub-line, not indented or stacked', async function (assert) {
        await render(hbs`<Settings::Row @label="Units"><select></select></Settings::Row>`);

        assert.dom('.fb-settings-row').doesNotHaveClass('is-indented').doesNotHaveClass('is-stacked');
        assert.dom('.fb-settings-row-name').hasText('Units');
        assert.dom('.fb-settings-tip').doesNotExist();
        assert.dom('.fb-settings-row-sub').doesNotExist();
    });

    test('a label block stands in for @label', async function (assert) {
        await render(hbs`<Settings::Row><:label><em data-test-label>Custom</em></:label><:default><input /></:default></Settings::Row>`);

        assert.dom('.fb-settings-row-name [data-test-label]').hasText('Custom');
        assert.dom('.fb-settings-row-name').doesNotHaveAttribute('data-settings-label');
    });

    test('without a label or a control it draws neither', async function (assert) {
        await render(hbs`<Settings::Row data-test-row />`);

        assert.dom('[data-test-row] .fb-settings-row-label').doesNotExist();
        assert.dom('[data-test-row] .fb-settings-row-control').doesNotExist();
    });
});
