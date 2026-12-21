import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { fillIn, render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | date-time-input', function (hooks) {
    setupRenderingTest(hooks);

    test('it renders', async function (assert) {
        await render(hbs`<DateTimeInput />`);

        assert.dom(this.element).hasText('');
    });

    test('an empty half is marked, so it shows its format muted', async function (assert) {
        await render(hbs`<DateTimeInput />`);
        assert.dom('[aria-label="Date Input"]').hasClass('is-empty');
        assert.dom('[aria-label="Time Input"]').hasClass('is-empty');

        await fillIn('[aria-label="Date Input"]', '2026-06-18');
        assert.dom('[aria-label="Date Input"]').doesNotHaveClass('is-empty');
        assert.dom('[aria-label="Time Input"]').hasClass('is-empty');
    });

    test('it renders a date instance value', async function (assert) {
        this.set('value', new Date(2026, 5, 18, 18, 47));

        await render(hbs`<DateTimeInput @value={{this.value}} />`);

        assert.dom('[aria-label="Date Input"]').hasValue('2026-06-18');
        assert.dom('[aria-label="Time Input"]').hasValue('18:47');
    });

    test('it renders a persisted date-time string value', async function (assert) {
        this.set('value', '2026-06-18 18:47');

        await render(hbs`<DateTimeInput @value={{this.value}} />`);

        assert.dom('[aria-label="Date Input"]').hasValue('2026-06-18');
        assert.dom('[aria-label="Time Input"]').hasValue('18:47');
    });

    test('it renders an iso date-time string value', async function (assert) {
        this.set('value', '2026-07-03T15:00:00+08:00');

        await render(hbs`<DateTimeInput @value={{this.value}} />`);

        assert.dom('[aria-label="Date Input"]').hasValue('2026-07-03');
        assert.dom('[aria-label="Time Input"]').hasValue('15:00');
    });

    test('it renders empty inputs for an invalid date-time string value', async function (assert) {
        this.set('value', 'not a date');

        await render(hbs`<DateTimeInput @value={{this.value}} />`);

        assert.dom('[aria-label="Date Input"]').hasValue('');
        assert.dom('[aria-label="Time Input"]').hasValue('');
    });

    test('it renders a date-only iso string', async function (assert) {
        // No time part, so the local date-time pattern does not match and the value falls through
        // to parseISO.
        this.set('value', '2026-07-03');

        await render(hbs`<DateTimeInput @value={{this.value}} />`);

        assert.dom('[aria-label="Date Input"]').hasValue('2026-07-03');
    });

    test('a value shaped like a local date-time but impossible renders empty', async function (assert) {
        this.set('value', '2026-13-45T99:99');

        await render(hbs`<DateTimeInput @value={{this.value}} />`);

        assert.dom('[aria-label="Date Input"]').hasValue('', 'it looks right but does not parse');
        assert.dom('[aria-label="Time Input"]').hasValue('');
    });

    test('a time chosen before any date is reported on its own', async function (assert) {
        const reported = [];
        this.set('onUpdate', (dateTimeInstance, dateTime) => reported.push([dateTimeInstance, dateTime]));

        await render(hbs`<DateTimeInput @onUpdate={{this.onUpdate}} />`);
        await fillIn('[aria-label="Time Input"]', '19:12');

        assert.dom('[aria-label="Time Input"]').hasValue('19:12', 'the time is kept');
        assert.strictEqual(reported.length, 1, 'the time alone is still reported');
        assert.true(reported[0][1].endsWith('19:12'), `paired with today's date (${reported[0][1]})`);
    });

    test('it calls onUpdate with a date instance and formatted date-time string', async function (assert) {
        assert.expect(4);

        this.set('value', '2026-06-18 18:47');
        this.set('onUpdate', (dateTimeInstance, dateTime) => {
            assert.true(dateTimeInstance instanceof Date);
            assert.strictEqual(dateTimeInstance.getFullYear(), 2026);
            assert.strictEqual(dateTimeInstance.getMonth(), 5);
            assert.strictEqual(dateTime, '2026-06-19 18:47');
        });

        await render(hbs`<DateTimeInput @value={{this.value}} @onUpdate={{this.onUpdate}} />`);
        await fillIn('[aria-label="Date Input"]', '2026-06-19');
    });

    test('it calls onUpdate when the time input changes', async function (assert) {
        assert.expect(4);

        this.set('value', '2026-06-18 18:47');
        this.set('onUpdate', (dateTimeInstance, dateTime) => {
            assert.true(dateTimeInstance instanceof Date);
            assert.strictEqual(dateTimeInstance.getFullYear(), 2026);
            assert.strictEqual(dateTimeInstance.getMonth(), 5);
            assert.strictEqual(dateTime, '2026-06-18 19:12');
        });

        await render(hbs`<DateTimeInput @value={{this.value}} @onUpdate={{this.onUpdate}} />`);
        await fillIn('[aria-label="Time Input"]', '19:12');
    });

    test('it keeps the latest date when changing time after date', async function (assert) {
        assert.expect(2);

        const changes = [];
        this.set('value', '2026-06-18 18:47');
        this.set('onUpdate', (_dateTimeInstance, dateTime) => {
            changes.push(dateTime);
        });

        await render(hbs`<DateTimeInput @value={{this.value}} @onUpdate={{this.onUpdate}} />`);
        await fillIn('[aria-label="Date Input"]', '2026-06-19');
        await fillIn('[aria-label="Time Input"]', '19:12');

        assert.strictEqual(changes[0], '2026-06-19 18:47');
        assert.strictEqual(changes[1], '2026-06-19 19:12');
    });

    test('it calls onChange for legacy callers', async function (assert) {
        assert.expect(2);

        this.set('value', '2026-06-18 18:47');
        this.set('onChange', (dateTimeInstance, dateTime) => {
            assert.true(dateTimeInstance instanceof Date);
            assert.strictEqual(dateTime, '2026-06-18 19:12');
        });

        await render(hbs`<DateTimeInput @value={{this.value}} @onChange={{this.onChange}} />`);
        await fillIn('[aria-label="Time Input"]', '19:12');
    });

    test('it does not reset while controlled by a parent value', async function (assert) {
        assert.expect(4);

        this.set('value', '2026-06-18 18:47');
        this.set('onUpdate', (dateTimeInstance) => {
            this.set('value', dateTimeInstance);
        });

        await render(hbs`<DateTimeInput @value={{this.value}} @onUpdate={{this.onUpdate}} />`);

        await fillIn('[aria-label="Date Input"]', '2026-06-19');

        assert.dom('[aria-label="Date Input"]').hasValue('2026-06-19');
        assert.dom('[aria-label="Time Input"]').hasValue('18:47');

        await fillIn('[aria-label="Time Input"]', '19:12');

        assert.dom('[aria-label="Date Input"]').hasValue('2026-06-19');
        assert.dom('[aria-label="Time Input"]').hasValue('19:12');
    });

    test('it does not emit null while native inputs are incomplete', async function (assert) {
        assert.expect(1);

        this.set('value', '2026-06-18 18:47');
        this.set('onUpdate', () => {
            assert.ok(false, 'onUpdate should not be called for incomplete input');
        });

        await render(hbs`<DateTimeInput @value={{this.value}} @onUpdate={{this.onUpdate}} />`);
        await fillIn('[aria-label="Date Input"]', '');

        assert.dom('[aria-label="Date Input"]').hasValue('');
    });

    test('disabled, neither half can be changed', async function (assert) {
        await render(hbs`<DateTimeInput @value="2026-06-18 18:47" @disabled={{true}} />`);

        assert.dom('[aria-label="Date Input"]').isDisabled();
        assert.dom('[aria-label="Time Input"]').isDisabled();
    });

    module('@timeZone', function () {
        test('an instant shows on a clock in the zone, and a typed time is the instant it means there', async function (assert) {
            const changes = [];
            this.setProperties({ value: '2026-06-18T03:15:00Z', onChange: (instant, dateTime) => changes.push([instant.toISOString(), dateTime]) });

            await render(hbs`<DateTimeInput @value={{this.value}} @timeZone="Asia/Kathmandu" @onChange={{this.onChange}} />`);
            assert.dom('[aria-label="Date Input"]').hasValue('2026-06-18');
            assert.dom('[aria-label="Time Input"]').hasValue('09:00', 'Kathmandu is +05:45');

            await fillIn('[aria-label="Time Input"]', '10:30');
            assert.deepEqual(changes, [['2026-06-18T04:45:00.000Z', '2026-06-18 10:30']]);
        });

        test('a Date is an instant too; anything else is empty', async function (assert) {
            this.set('value', new Date('2026-06-18T23:30:00Z'));
            await render(hbs`<DateTimeInput @value={{this.value}} @timeZone="America/New_York" />`);
            assert.dom('[aria-label="Date Input"]').hasValue('2026-06-18');
            assert.dom('[aria-label="Time Input"]').hasValue('19:30');

            await render(hbs`<DateTimeInput @value={{42}} @timeZone="America/New_York" />`);
            assert.dom('[aria-label="Date Input"]').hasValue('');

            await render(hbs`<DateTimeInput @value="nope" @timeZone="America/New_York" />`);
            assert.dom('[aria-label="Time Input"]').hasValue('');
        });
    });
});
