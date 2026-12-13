import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, fillIn, select, click, find, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { set } from '@ember/object';
import { tracked } from '@glimmer/tracking';

// A stand-in for a custom-field record: the form reads and assigns plain attributes and
// writes `meta` through `set`; `meta` is tracked, as a record's attributes are, so getters
// reading it (the width options) update when it is written.
class Resource {
    @tracked meta = {};
    label = 'Untitled Field';

    set(key, value) {
        set(this, key, value);
    }
}

function createResource(attributes = {}) {
    return Object.assign(new Resource(), attributes);
}

const TYPE_SELECT = 'select.form-select';

module('Integration | Component | custom-field/form', function (hooks) {
    setupRenderingTest(hooks);

    test('it renders the field attributes', async function (assert) {
        this.set('resource', createResource({ label: 'Gate code', description: 'Code for the gate', help_text: 'Ask the guard' }));

        await render(hbs`<CustomField::Form @resource={{this.resource}} />`);

        assert.dom(this.element).containsText('Field Label');
        assert.dom(this.element).containsText('Field Type');
        assert.dom(this.element).containsText('Field is Required');
        assert.dom(this.element).containsText('Field is Editable');
        const [label, description, helpText] = findAll('input');
        assert.dom(label).hasValue('Gate code');
        assert.dom(description).hasValue('Code for the gate');
        assert.dom(helpText).hasValue('Ask the guard');
    });

    module('the field type', function () {
        test('the stored type is preselected and its field map applied', async function (assert) {
            this.set('resource', createResource({ type: 'select' }));

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);

            assert.strictEqual(find(TYPE_SELECT).value, 'select');
            assert.strictEqual(this.resource.component, 'select', 'the rendering component follows the type');
            assert.dom(this.element).containsText('Field Options', 'a type with options shows the options editor');
        });

        test('a type without options hides the options editor', async function (assert) {
            this.set('resource', createResource({ type: 'input' }));

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);

            assert.strictEqual(this.resource.component, 'input');
            assert.dom(this.element).doesNotContainText('Field Options');
        });

        test('a new field with no type has no field map yet', async function (assert) {
            this.set('resource', createResource());

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);

            assert.strictEqual(this.resource.component, undefined);
            assert.dom(this.element).doesNotContainText('Field Options');
        });

        test('a type that is not in the map is left alone', async function (assert) {
            this.set('resource', createResource({ type: 'hologram' }));

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);

            assert.strictEqual(this.resource.type, 'hologram', 'the stored type is not overwritten');
            assert.strictEqual(this.resource.component, undefined, 'no component is assigned for it');
        });

        test('every field type in the map is offered', async function (assert) {
            this.set('resource', createResource());

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);

            const offered = findAll(`${TYPE_SELECT} option:not([disabled])`).map((option) => option.value);
            assert.deepEqual(offered, ['input', 'phone-input', 'money-input', 'date-time-input', 'date-picker', 'radio-button', 'select', 'file-upload', 'signature-pad']);
        });

        test('choosing a type stores it dasherized and applies its field map', async function (assert) {
            this.set('resource', createResource());

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);
            await select(TYPE_SELECT, 'radio-button');

            assert.strictEqual(this.resource.type, 'radio-button');
            assert.strictEqual(this.resource.component, 'radio-button-select');
            assert.dom(this.element).containsText('Field Options');
        });
    });

    test('typing a label dasherizes it into the field name', async function (assert) {
        this.set('resource', createResource());

        await render(hbs`<CustomField::Form @resource={{this.resource}} />`);
        await fillIn(findAll('input')[0], 'Gate Code');

        assert.strictEqual(this.resource.name, 'gate-code');
    });

    module('the width in the form', function () {
        const OPTION = '[data-test-cf-width-option]';
        const widthOption = (span) => `[data-test-cf-width-option="${span}"]`;

        test('three widths, each drawn as a row of three with the field filled in', async function (assert) {
            this.set('resource', createResource({ meta: { colSpan: 2 } }));

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);

            assert.dom('.fb-cf-width-picker').hasAttribute('role', 'radiogroup').hasAttribute('aria-label', 'Width in the form');
            assert.deepEqual(
                findAll(OPTION).map((option) => [
                    option.dataset.testCfWidthOption,
                    option.querySelector('.fb-cf-width-option-label').textContent.trim(),
                    option.querySelector('.fb-cf-width-option-text > span:last-child').textContent.trim(),
                ]),
                [
                    ['1', '1 column', 'Beside other fields'],
                    ['2', '2 columns', 'Two of three columns'],
                    ['3', 'Full row', 'The whole row'],
                ]
            );
            assert.deepEqual(
                findAll(OPTION).map((option) => [...option.querySelectorAll('.fb-cf-width-mini-cell')].map((cell) => (cell.classList.contains('is-field') ? 'F' : '_')).join('')),
                ['F__', 'F_', 'F'],
                'the field cell, then the columns left beside it'
            );
            assert.dom(widthOption(2)).hasClass('is-selected').hasAttribute('aria-checked', 'true').hasAttribute('role', 'radio');
            assert.dom(widthOption(1)).doesNotHaveClass('is-selected').hasAttribute('aria-checked', 'false');
        });

        test('a field with no stored width is one column', async function (assert) {
            this.set('resource', createResource({ meta: {} }));

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);

            assert.dom(widthOption(1)).hasClass('is-selected');
            assert.dom(`${OPTION}.is-selected`).exists({ count: 1 });
        });

        test('choosing a width writes it into meta, keeps the other keys and selects it', async function (assert) {
            this.set('resource', createResource({ meta: { modelName: 'driver' } }));

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);
            await click(widthOption(3));

            assert.deepEqual(this.resource.meta, { modelName: 'driver', colSpan: 3 });
            assert.dom(widthOption(3)).hasClass('is-selected');
            assert.dom(widthOption(1)).doesNotHaveClass('is-selected');
        });

        test('a field with no meta object gets one', async function (assert) {
            this.set('resource', createResource({ meta: null }));

            await render(hbs`<CustomField::Form @resource={{this.resource}} />`);
            assert.dom(widthOption(1)).hasClass('is-selected', 'no meta is one column');

            await click(widthOption(2));

            assert.deepEqual(this.resource.meta, { colSpan: 2 });
        });
    });
});
