import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

function optionTexts() {
    return findAll('[role="radio"]').map((option) => option.textContent.trim());
}

module('Integration | Component | settings/choice', function (hooks) {
    setupRenderingTest(hooks);

    test('a radiogroup of its options, the one equal to @value selected', async function (assert) {
        this.options = [
            { label: 'Kilometres', value: 'km', icon: 'road' },
            { label: 'Miles', value: 'mi' },
        ];
        await render(hbs`<Settings::Choice @label="Distance unit" @options={{this.options}} @value="mi" @class="extra" data-test-choice />`);

        assert.dom('[data-test-choice]').hasAttribute('role', 'radiogroup').hasAttribute('aria-label', 'Distance unit').hasClass('fb-settings-choice').hasClass('extra');
        assert.deepEqual(optionTexts(), ['Kilometres', 'Miles']);
        const [km, mi] = findAll('[role="radio"]');
        assert.dom('svg', km).exists('an option with an icon draws it');
        assert.dom('svg', mi).doesNotExist();
        assert.dom(km).hasAttribute('aria-checked', 'false').doesNotHaveClass('is-selected').isNotDisabled();
        assert.dom(mi).hasAttribute('aria-checked', 'true').hasClass('is-selected');
    });

    test('plain values are their own labels', async function (assert) {
        this.options = [1, 2, 3, null];
        await render(hbs`<Settings::Choice @options={{this.options}} @value={{2}} />`);

        assert.deepEqual(optionTexts(), ['1', '2', '3', 'null'], 'null is a plain value, not an option object');
        assert.dom('[role="radio"].is-selected').hasText('2');
    });

    test('choosing another option calls @onChange with its value; the selected one does not', async function (assert) {
        const changes = [];
        this.options = ['a', 'b'];
        this.onChange = (value) => changes.push(value);
        await render(hbs`<Settings::Choice @options={{this.options}} @value="a" @onChange={{this.onChange}} />`);

        await click(findAll('[role="radio"]')[0]);
        assert.deepEqual(changes, [], 'already chosen');

        await click(findAll('[role="radio"]')[1]);
        assert.deepEqual(changes, ['b']);
    });

    test('without @onChange a choice does nothing; @disabled disables every option; no options draws none', async function (assert) {
        this.options = ['a', 'b'];
        await render(hbs`<Settings::Choice @options={{this.options}} @value="a" />`);
        await click(findAll('[role="radio"]')[1]);
        assert.dom('[role="radio"].is-selected').hasText('a', 'nothing changes');

        await render(hbs`<Settings::Choice @options={{this.options}} @disabled={{true}} />`);
        assert.dom('[role="radio"]:disabled').exists({ count: 2 });

        await render(hbs`<Settings::Choice />`);
        assert.dom('[role="radio"]').doesNotExist();
    });

    test('the option clicked is still in the page once chosen, so the settings bar can name its field', async function (assert) {
        this.options = [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
        ];
        this.value = 'a';
        this.onChange = (value) => this.set('value', value);
        await render(hbs`<Settings::Choice @options={{this.options}} @value={{this.value}} @onChange={{this.onChange}} />`);

        const option = findAll('[role="radio"]')[1];
        await click(option);
        assert.true(option.isConnected);
        assert.dom(option).hasAttribute('aria-checked', 'true');
    });
});
