import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, fillIn, find, findAll, focus, blur } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

const INPUT = '.otp-input';

module('Integration | Component | otp-input', function (hooks) {
    setupRenderingTest(hooks);

    let inputs;
    let completions;

    hooks.beforeEach(function () {
        inputs = [];
        completions = [];
        this.set('size', 6);
        this.set('onInput', (value) => inputs.push(value));
        this.set('onInputCompleted', (value) => completions.push(value));
    });

    const TEMPLATE = hbs`
        <OtpInput @size={{this.size}} @value={{this.value}} @placeholder={{this.placeholder}} @onInput={{this.onInput}} @onInputCompleted={{this.onInputCompleted}} />
    `;

    module('rendering', function () {
        test('it renders a numeric field placeholdered to the code length', async function (assert) {
            await render(TEMPLATE);

            assert.dom('.otp-input-container').exists();
            assert.dom(INPUT).hasAttribute('type', 'tel');
            assert.dom(INPUT).hasAttribute('placeholder', '000000');
            assert.dom(INPUT).hasAttribute('autocomplete', 'off');
        });

        test('the placeholder tracks the code length', async function (assert) {
            this.set('size', 4);

            await render(TEMPLATE);

            assert.dom(INPUT).hasAttribute('placeholder', '0000');
        });

        test('an explicit placeholder wins', async function (assert) {
            this.set('placeholder', '------');

            await render(TEMPLATE);

            assert.dom(INPUT).hasAttribute('placeholder', '------');
        });

        test('an incoming value is shown', async function (assert) {
            this.set('value', '1234');

            await render(TEMPLATE);

            assert.dom(INPUT).hasValue('1234');
        });

        test('the field takes focus so the code can be typed immediately', async function (assert) {
            await render(TEMPLATE);

            assert.strictEqual(document.activeElement, find(INPUT), 'the field is focused on insert');
        });

        test('it forwards splattributes', async function (assert) {
            await render(hbs`<OtpInput @size={{6}} data-test-otp="yes" />`);

            assert.dom(INPUT).hasAttribute('data-test-otp', 'yes');
        });
    });

    module('typing the code', function () {
        test('every keystroke is reported', async function (assert) {
            await render(TEMPLATE);
            await fillIn(INPUT, '12');
            await fillIn(INPUT, '123');

            assert.deepEqual(inputs, ['12', '123']);
            assert.deepEqual(completions, [], 'the code is not complete yet');
        });

        test('a full length code is reported as complete', async function (assert) {
            await render(TEMPLATE);
            await fillIn(INPUT, '123456');

            assert.deepEqual(completions, ['123456']);
        });

        test('an over-long value is not reported as complete', async function (assert) {
            await render(TEMPLATE);
            await fillIn(INPUT, '1234567');

            assert.deepEqual(inputs, ['1234567']);
            assert.deepEqual(completions, []);
        });

        test('a shorter code length completes sooner', async function (assert) {
            this.set('size', 4);

            await render(TEMPLATE);
            await fillIn(INPUT, '1234');

            assert.deepEqual(completions, ['1234']);
        });

        test('it types happily without handlers', async function (assert) {
            await render(hbs`<OtpInput @size={{4}} />`);
            await fillIn(INPUT, '1234');

            assert.dom(INPUT).hasValue('1234');
        });
    });

    test('omitting the code length falls back to six digits', async function (assert) {
        await render(hbs`<OtpInput @onInputCompleted={{this.onInputCompleted}} />`);

        assert.dom(INPUT).hasAttribute('placeholder', '000000', 'the default length drives the placeholder');

        await fillIn(INPUT, '12345');
        assert.deepEqual(completions, [], 'five digits is not yet complete');

        await fillIn(INPUT, '123456');
        assert.deepEqual(completions, ['123456'], 'six digits completes the code');
    });
});

module('Integration | Component | otp-input | boxes', function (hooks) {
    setupRenderingTest(hooks);

    const FIELD = '.otp-boxes-input';

    test('one box per digit over a single code field', async function (assert) {
        const completions = [];
        this.set('done', (value) => completions.push(value));
        await render(hbs`<OtpInput @variant="boxes" @size={{6}} @onInputCompleted={{this.done}} data-test-code />`);

        assert.dom('[data-test-otp-boxes] .otp-box').exists({ count: 6 });
        assert.dom('.otp-input').doesNotExist('no wide field');
        assert.dom(FIELD).hasAttribute('inputmode', 'numeric');
        assert.dom(FIELD).hasAttribute('autocomplete', 'one-time-code');
        assert.dom(FIELD).hasAttribute('maxlength', '6');
        assert.dom(FIELD).hasAttribute('aria-label', 'Verification code');
        assert.dom(FIELD).hasAttribute('data-test-code');
        assert.strictEqual(find('[data-test-otp-boxes]').style.getPropertyValue('--otp-size'), '6');
        assert.strictEqual(document.activeElement, find(FIELD), 'the field is focused on insert');

        await fillIn(FIELD, '482');
        const boxes = findAll('.otp-box');
        assert.deepEqual(
            boxes.map((box) => box.textContent.trim()),
            ['4', '8', '2', '0', '0', '0'],
            'the empty boxes show the placeholder'
        );
        assert.dom(boxes[0]).hasClass('is-filled');
        assert.dom(boxes[0]).doesNotHaveClass('is-placeholder');
        assert.dom(boxes[3]).hasClass('is-placeholder');
        assert.dom(FIELD).hasAttribute('placeholder', '000000');
        assert.dom(boxes[3]).hasClass('is-active', 'the next box is highlighted');
        assert.dom(boxes[3]).doesNotHaveClass('is-filled');
        assert.strictEqual(findAll('.otp-box.is-active').length, 1);

        await fillIn(FIELD, '482913');
        assert.dom(findAll('.otp-box')[5]).hasClass('is-active', 'a full code keeps the last box highlighted');
        assert.deepEqual(completions, ['482913']);
    });

    test('a placeholder shorter than the code leaves the boxes past it blank', async function (assert) {
        await render(hbs`<OtpInput @variant="boxes" @size={{4}} @placeholder="12" />`);

        assert.deepEqual(
            findAll('.otp-box').map((box) => box.textContent.trim()),
            ['1', '2', '', '']
        );
    });

    test('no box is highlighted while the field is not focused', async function (assert) {
        await render(hbs`<OtpInput @variant="boxes" @size={{4}} @ariaLabel="Code" />`);

        assert.dom(FIELD).hasAttribute('aria-label', 'Code');
        assert.dom('.otp-box').exists({ count: 4 });
        assert.dom('.otp-box.is-active').exists({ count: 1 });

        await blur(FIELD);
        assert.dom('.otp-box.is-active').doesNotExist();

        await focus(FIELD);
        assert.dom('.otp-box.is-active').exists({ count: 1 });
    });

    test('the boxes match the sign-in card (C)', async function (assert) {
        await render(hbs`<OtpInput @variant="boxes" />`);

        const box = getComputedStyle(find('.otp-box'));
        assert.strictEqual(box.height, '52px');
        assert.strictEqual(box.borderTopLeftRadius, '11px');
        assert.strictEqual(box.fontSize, '22px');
        const active = getComputedStyle(find('.otp-box.is-active'));
        assert.strictEqual(active.borderTopWidth, '1px', 'the active box keeps its hairline');
        assert.true(active.boxShadow.includes('0px 0px 0px 3px'), 'and takes a 3px focus ring');
        assert.strictEqual(getComputedStyle(find('[data-test-otp-boxes]')).columnGap, '8px');
    });
});
