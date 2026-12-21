import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { clickTrigger, typeInSearch } from 'ember-power-select/test-support/helpers';
import { selectChoose } from 'ember-power-select/test-support';

module('Integration | Component | currency-select', function (hooks) {
    setupRenderingTest(hooks);

    test('it defaults the selection to USD', async function (assert) {
        await render(hbs`<CurrencySelect />`);

        assert.dom('.ember-power-select-trigger').containsText('USD');
    });

    test('it preselects the currency provided by @value', async function (assert) {
        await render(hbs`<CurrencySelect @value="EUR" />`);

        assert.dom('.ember-power-select-trigger').containsText('EUR');
    });

    test('an empty @currency falls back to the default instead of a blank choice', async function (assert) {
        await render(hbs`<CurrencySelect @currency="" />`);

        assert.dom('.ember-power-select-trigger').containsText('USD');
    });

    test('it defaults to the current user whois currency when available', async function (assert) {
        const currentUser = this.owner.lookup('service:current-user');
        currentUser.setOption('whois', { currency: { code: 'GBP' } });

        await render(hbs`<CurrencySelect />`);

        assert.dom('.ember-power-select-trigger').containsText('GBP');
    });

    test('selecting a currency fires the change callbacks with the code and currency', async function (assert) {
        const calls = [];
        this.set('onCurrencyChange', (code, currency) => calls.push({ method: 'onCurrencyChange', code, currency }));
        this.set('onSelect', (code, currency) => calls.push({ method: 'onSelect', code, currency }));
        this.set('onChange', (currency) => calls.push({ method: 'onChange', currency }));

        await render(hbs`<CurrencySelect @onCurrencyChange={{this.onCurrencyChange}} @onSelect={{this.onSelect}} @onChange={{this.onChange}} />`);

        await clickTrigger();
        await typeInSearch('EUR');
        await selectChoose('.ember-power-select-trigger', 'EUR');

        assert.deepEqual(
            calls.map((call) => call.method),
            ['onCurrencyChange', 'onSelect', 'onChange'],
            'all change callbacks fired'
        );
        assert.strictEqual(calls[0].code, 'EUR');
        assert.strictEqual(calls[0].currency.code, 'EUR');
        assert.strictEqual(calls[2].currency.code, 'EUR');
        assert.dom('.ember-power-select-trigger').containsText('EUR');
    });

    test('selecting a currency with no callbacks at all is harmless', async function (assert) {
        await render(hbs`<CurrencySelect />`);

        await clickTrigger();
        await typeInSearch('EUR');
        await selectChoose('.ember-power-select-trigger', 'EUR');

        assert.dom('.ember-power-select-trigger').containsText('EUR', 'the selection still lands');
    });

    test('it follows its owner to another currency', async function (assert) {
        this.set('currency', 'EUR');
        await render(hbs`<CurrencySelect @currency={{this.currency}} />`);

        this.set('currency', 'SGD');
        await settled();
        assert.dom('.ember-power-select-trigger').containsText('SGD');

        this.set('currency', null);
        await settled();
        assert.dom('.ember-power-select-trigger').containsText('SGD', 'no currency leaves the one there');
    });

    test('it follows @value too, also back to the one it started with', async function (assert) {
        this.set('value', 'EUR');
        await render(hbs`<CurrencySelect @value={{this.value}} />`);

        this.set('value', 'SGD');
        await settled();
        this.set('value', 'EUR');
        await settled();
        assert.dom('.ember-power-select-trigger').containsText('EUR');
    });

    test('a choice its owner takes over stays', async function (assert) {
        this.set('currency', 'USD');
        this.set('onCurrencyChange', (code) => this.set('currency', code));
        await render(hbs`<CurrencySelect @currency={{this.currency}} @onCurrencyChange={{this.onCurrencyChange}} />`);

        await clickTrigger();
        await typeInSearch('EUR');
        await selectChoose('.ember-power-select-trigger', 'EUR');

        assert.strictEqual(this.currency, 'EUR');
        assert.dom('.ember-power-select-trigger').containsText('EUR');
    });

    test('it yields the currency in block form for custom option rendering', async function (assert) {
        await render(hbs`
            <CurrencySelect as |currency|>
                <span data-test-currency-code>{{currency.code}}</span>
            </CurrencySelect>
        `);

        await clickTrigger();
        await typeInSearch('USD');

        assert.dom('.ember-power-select-option [data-test-currency-code]').exists();
    });
});
