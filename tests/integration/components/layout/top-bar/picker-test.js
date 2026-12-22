import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, findAll, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

const labels = () => findAll('.fb-account-picker-label').map((label) => label.textContent.trim());

module('Integration | Component | layout/top-bar/picker', function (hooks) {
    setupRenderingTest(hooks);

    test('without options it says there are no matches', async function (assert) {
        await render(hbs`<Layout::TopBar::Picker @label="Language" @placeholder="Search languages" />`);
        assert.dom('.fb-account-picker').hasAttribute('role', 'menu').hasAttribute('aria-label', 'Language');
        assert.dom('.fb-account-picker-empty').hasText('No matches');
    });

    test('the search matches the label, the hint or the value, and an option without a hint still matches', async function (assert) {
        this.options = [
            { value: 'Asia/Singapore', label: 'Asia/Singapore', hint: 'GMT+8' },
            { value: 'UTC', label: 'UTC' },
            { value: 'fr', label: 'Français', lang: 'fr' },
        ];
        this.picked = [];
        this.onPick = (value) => this.picked.push(value);
        await render(hbs`<Layout::TopBar::Picker @options={{this.options}} @value="UTC" @onPick={{this.onPick}} />`);

        assert.deepEqual(labels(), ['Asia/Singapore', 'UTC', 'Français']);
        assert.dom('[data-picker-value="UTC"]').hasAttribute('aria-checked', 'true');
        await fillIn('.fb-account-picker-search input', 'gmt+8');
        assert.deepEqual(labels(), ['Asia/Singapore'], 'by its hint');
        await fillIn('.fb-account-picker-search input', 'utc');
        assert.deepEqual(labels(), ['UTC'], 'an option without a hint');
        await fillIn('.fb-account-picker-search input', 'FR');
        assert.deepEqual(labels(), ['Français'], 'by its value');
        await click('[data-picker-value="fr"]');
        assert.deepEqual(this.picked, ['fr']);
    });

    test('Escape closes the picker; other keys do not', async function (assert) {
        let closes = 0;
        this.onClose = () => closes++;
        this.options = [];
        await render(hbs`<Layout::TopBar::Picker @options={{this.options}} @onClose={{this.onClose}} />`);
        await triggerKeyEvent('.fb-account-picker', 'keydown', 'Tab');
        assert.strictEqual(closes, 0);
        await triggerKeyEvent('.fb-account-picker', 'keydown', 'Escape');
        assert.strictEqual(closes, 1);
    });
});
