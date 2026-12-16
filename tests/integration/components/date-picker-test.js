import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, findAll, fillIn, settled, triggerEvent, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { shellState } from '@fleetbase/ember-ui/services/shell';

const INPUT = '.fleetbase-date-picker';
const DAY = '.air-datepicker-cell.-day-:not(.-other-month-)';

function days() {
    return findAll(DAY);
}

module('Integration | Component | date-picker', function (hooks) {
    setupRenderingTest(hooks);

    let selections;
    let changes;
    let dateChanges;

    hooks.beforeEach(function () {
        selections = [];
        changes = [];
        dateChanges = [];
        this.set('onSelect', (selection) => selections.push(selection));
        this.set('onChange', (date) => changes.push(date));
        this.set('onDateChanged', (formatted) => dateChanges.push(formatted));
    });

    const TEMPLATE = hbs`
        <DatePicker
            @value={{this.value}}
            @placeholder={{this.placeholder}}
            @dateFormat={{this.dateFormat}}
            @inline={{this.inline}}
            @class={{this.class}}
            @onSelect={{this.onSelect}}
            @onChange={{this.onChange}}
            @onDateChanged={{this.onDateChanged}}
        />
    `;

    module('rendering', function () {
        test('it renders a date field with the calendar closed', async function (assert) {
            await render(TEMPLATE);

            assert.dom('.date-picker-container').exists();
            assert.dom(INPUT).exists();
            assert.dom(INPUT).hasAttribute('autocomplete', 'off');
            assert.strictEqual(find('.air-datepicker'), null, 'the calendar is not shown yet');
        });

        test('a placeholder can be supplied', async function (assert) {
            this.set('placeholder', 'Pick a date');

            await render(TEMPLATE);

            assert.dom(INPUT).hasAttribute('placeholder', 'Pick a date');
        });

        test('extra classes and splattributes are forwarded to the field', async function (assert) {
            await render(hbs`<DatePicker @class="my-picker" name="delivered_at" />`);

            assert.dom(INPUT).hasClass('my-picker');
            assert.dom(INPUT).hasAttribute('name', 'delivered_at');
        });

        test('an inline picker shows the calendar straight away', async function (assert) {
            this.set('inline', true);

            await render(TEMPLATE);

            assert.ok(find('.air-datepicker'), 'the calendar is always visible');
            assert.true(days().length >= 28);
        });

        test('the calendar is rendered inside the component, not the page body', async function (assert) {
            await render(TEMPLATE);
            await click(INPUT);

            assert.ok(find('.date-picker-container .air-datepicker'), 'the calendar is contained by the picker');
        });
    });

    module('reading the incoming value', function () {
        test('a single date is shown and preselected', async function (assert) {
            this.set('value', '2026-03-12');

            await render(TEMPLATE);

            assert.dom(INPUT).hasValue('2026-03-12');

            await click(INPUT);
            assert.dom('.air-datepicker-cell.-selected-').exists('the day is marked in the calendar');
        });

        test('a Date value is shown in the picker format, not as a datetime string', async function (assert) {
            this.set('value', new Date(2026, 2, 12, 15, 45));

            await render(TEMPLATE);

            assert.dom(INPUT).hasValue('2026-03-12');
        });

        // A picker that is not a range (or multi-date) picker keeps only one selected day,
        // so these cases pass @range through to prove both parsed dates arrive.
        const RANGE_TEMPLATE = hbs`<DatePicker @value={{this.value}} @range={{true}} />`;

        test('a comma separated pair is parsed into two dates', async function (assert) {
            this.set('value', '2026-03-12,2026-03-15');

            await render(RANGE_TEMPLATE);
            await click(INPUT);

            assert.strictEqual(findAll('.air-datepicker-cell.-selected-').length, 2, 'both days are marked');
        });

        test('a list of dates is used as given', async function (assert) {
            this.set('value', [new Date(2026, 2, 12), new Date(2026, 2, 15)]);

            await render(RANGE_TEMPLATE);
            await click(INPUT);

            assert.strictEqual(findAll('.air-datepicker-cell.-selected-').length, 2);
        });

        test('a single date without a range keeps only that day selected', async function (assert) {
            this.set('value', '2026-03-12');

            await render(TEMPLATE);
            await click(INPUT);

            assert.strictEqual(findAll('.air-datepicker-cell.-selected-').length, 1);
        });
    });

    module('choosing a date', function () {
        test('it reports the choice three ways', async function (assert) {
            await render(TEMPLATE);
            await click(INPUT);
            await click(days()[9]);

            assert.strictEqual(selections.length, 1, 'onSelect receives the whole selection');
            assert.true(selections[0].date instanceof Date);

            assert.strictEqual(changes.length, 1, 'onChange receives the date');
            assert.true(changes[0] instanceof Date);

            assert.strictEqual(dateChanges.length, 1, 'onDateChanged receives the formatted date');
            assert.true(/^\d{4}-\d{2}-\d{2}$/.test(dateChanges[0]), 'formatted as yyyy-MM-dd by default');
        });

        test('the date format can be changed', async function (assert) {
            this.set('dateFormat', 'dd/MM/yyyy');

            await render(TEMPLATE);
            await click(INPUT);
            await click(days()[9]);

            assert.true(/^\d{2}\/\d{2}\/\d{4}$/.test(dateChanges[0]), 'the chosen format is used');
            assert.dom(INPUT).hasValue(dateChanges[0], 'and shown in the field');
        });

        test('it picks happily with no handlers at all', async function (assert) {
            await render(hbs`<DatePicker />`);
            await click(INPUT);
            await click(days()[9]);

            assert.dom('.air-datepicker-cell.-selected-').exists('the day is still marked');
        });

        test('it reports through onChange alone', async function (assert) {
            await render(hbs`<DatePicker @onChange={{this.onChange}} />`);
            await click(INPUT);
            await click(days()[9]);

            assert.strictEqual(changes.length, 1);
            assert.deepEqual(selections, [], 'no other handler is invoked');
            assert.deepEqual(dateChanges, []);
        });
    });

    module('typing a date', function () {
        test('a complete date in the picker format is selected and reported like a click', async function (assert) {
            this.set('dateFormat', 'dd/MM/yyyy');

            await render(TEMPLATE);
            await fillIn(INPUT, '28/12/1990');

            assert.strictEqual(changes.length, 1, 'onChange receives the typed date');
            assert.strictEqual(changes[0].getFullYear(), 1990);
            assert.strictEqual(changes[0].getMonth(), 11);
            assert.strictEqual(changes[0].getDate(), 28);
            assert.deepEqual(dateChanges, ['28/12/1990'], 'onDateChanged receives it formatted');
            assert.strictEqual(selections.length, 1);
            assert.dom(INPUT).hasValue('28/12/1990');

            await click(INPUT);
            assert.dom('.air-datepicker-cell.-selected-').hasText('28', 'the calendar opens on the typed day');
        });

        test('text that is not a date is reverted and not reported', async function (assert) {
            await render(TEMPLATE);
            await fillIn(INPUT, 'yesterday');

            assert.deepEqual(changes, []);
            assert.dom(INPUT).hasValue('', 'nothing was selected, so the field is emptied');
        });

        test('an invalid entry falls back to the current selection', async function (assert) {
            this.set('value', '2026-03-12');

            await render(TEMPLATE);
            await fillIn(INPUT, '2026-13-45');

            assert.deepEqual(changes, []);
            assert.dom(INPUT).hasValue('2026-03-12');
        });

        test('emptying the field clears the selection and reports it', async function (assert) {
            this.set('value', '2026-03-12');

            await render(TEMPLATE);
            await fillIn(INPUT, '');

            assert.strictEqual(changes.length, 1, 'the clearing is reported');
            assert.strictEqual(changes[0], undefined, 'with no date');
            assert.deepEqual(dateChanges, ['']);

            await click(INPUT);
            assert.strictEqual(find('.air-datepicker-cell.-selected-'), null, 'no day is marked any more');
        });

        test('leaving the field after picking in the calendar does not report the pick again', async function (assert) {
            await render(TEMPLATE);
            await click(INPUT);
            await click(days()[9]);
            await triggerEvent(INPUT, 'change');

            assert.strictEqual(changes.length, 1, 'the text the picker wrote is not a second choice');
        });

        test('emptying an already empty field reports nothing', async function (assert) {
            await render(TEMPLATE);
            await fillIn(INPUT, '');

            assert.deepEqual(changes, []);
        });
    });

    module('a consumer that stores the picked Date', function () {
        test('the field keeps showing the formatted date after a pick', async function (assert) {
            this.set('value', null);
            this.set('store', (date) => this.set('value', date));

            await render(hbs`<DatePicker @value={{this.value}} @onChange={{this.store}} />`);
            await click(INPUT);
            await click(days()[9]);

            assert.true(this.value instanceof Date, 'the consumer holds a Date');
            assert.true(/^\d{4}-\d{2}-10$/.test(find(INPUT).value), `shown as yyyy-MM-dd, got "${find(INPUT).value}"`);
        });
    });

    module('a value that changes later', function () {
        test('the new date is shown and selected without being reported', async function (assert) {
            this.set('value', '2026-03-12');

            await render(TEMPLATE);
            this.set('value', '2026-03-20');
            await settled();

            assert.dom(INPUT).hasValue('2026-03-20');
            assert.deepEqual(changes, [], 'a change made by the consumer is not echoed back');

            await click(INPUT);
            assert.dom('.air-datepicker-cell.-selected-').hasText('20');
        });

        test('a Date object is accepted', async function (assert) {
            this.set('value', null);

            await render(TEMPLATE);
            this.set('value', new Date(2026, 2, 20));
            await settled();

            assert.dom(INPUT).hasValue('2026-03-20');
        });

        test('clearing the value clears the field', async function (assert) {
            this.set('value', '2026-03-12');

            await render(TEMPLATE);
            this.set('value', null);
            await settled();

            assert.dom(INPUT).hasValue('');

            await click(INPUT);
            assert.strictEqual(find('.air-datepicker-cell.-selected-'), null);
        });

        test('the same date again changes nothing', async function (assert) {
            this.set('value', '2026-03-12');

            await render(TEMPLATE);
            this.set('value', new Date(2026, 2, 12));
            await settled();

            assert.dom(INPUT).hasValue('2026-03-12');
            assert.deepEqual(changes, []);
        });

        test('a timestamp is accepted', async function (assert) {
            this.set('value', null);

            await render(TEMPLATE);
            this.set('value', new Date(2026, 2, 20).getTime());
            await settled();

            assert.dom(INPUT).hasValue('2026-03-20');
        });

        test('an ISO string is accepted', async function (assert) {
            this.set('value', null);

            await render(TEMPLATE);
            this.set('value', new Date(2026, 2, 20, 9, 30).toISOString());
            await settled();

            assert.dom(INPUT).hasValue('2026-03-20');
        });

        test('an invalid Date, a blank string and unparseable text all clear the field', async function (assert) {
            for (const value of [new Date('not a date'), '   ', 'yesterday']) {
                this.set('value', '2026-03-12');
                await render(TEMPLATE);
                this.set('value', value);
                await settled();

                assert.dom(INPUT).hasValue('', `${String(value)} is not a date`);
            }

            assert.deepEqual(changes, [], 'none of it is reported');
        });
    });

    module('on the canvas', function (hooks) {
        hooks.beforeEach(function () {
            shellState.reset();
            shellState.explicitLayout = 'canvas';
        });

        // A calendar open over the page closes with its picker and takes itself out once it has
        // faded: the next test starts after that.
        hooks.afterEach(async function () {
            shellState.reset();
            await new Promise((resolve) => setTimeout(resolve, 400));
        });

        test('the calendar opens over the page, so a window or a sheet cannot clip it, and goes with the picker', async function (assert) {
            this.set('shown', true);
            await render(hbs`{{#if this.shown}}<DatePicker @value="2026-03-12" />{{/if}}`);
            await click(INPUT);

            const calendar = document.querySelector('body > .air-datepicker');
            assert.ok(calendar, 'the calendar is a child of the page body');
            assert.notOk(find('.date-picker-container .air-datepicker'), 'not of the picker');

            this.set('shown', false);
            await settled();
            assert.dom(calendar).doesNotHaveClass('-active-', 'it closes with the picker');
        });

        test('it opens below its field, or above it when there is no room below, and keeps to it as the page scrolls', async function (assert) {
            await render(hbs`<div class="scroller" style="height: 200px; overflow: auto;"><div style="height: 1200px;"><DatePicker /></div></div>`);
            const field = find(INPUT);
            const calendar = () => document.querySelector('body > .air-datepicker');
            const top = () => parseFloat(calendar().style.top) - window.scrollY;
            let fieldTop;
            const at = (value) => {
                fieldTop = value;
                const top = value;
                field.getBoundingClientRect = () => ({ top, bottom: top + 34, left: 20, right: 220, width: 200, height: 34, x: 20, y: top });
            };

            at(20);
            await click(INPUT);
            assert.true(top() >= fieldTop + 34, 'below the field');

            // The window scrolls the field to the bottom of the viewport: no room below.
            at(window.innerHeight - 40);
            await triggerEvent(find('.scroller'), 'scroll');
            assert.true(top() < fieldTop, 'above the field');
            const above = top();

            // A scroll within the calendar moves nothing.
            at(20);
            calendar().dispatchEvent(new Event('scroll'));
            assert.strictEqual(top(), above, 'still above');

            await triggerEvent(find('.scroller'), 'scroll');
            assert.true(top() >= fieldTop + 34, 'below again');
        });

        test('a field removed while its calendar is open takes the calendar with it', async function (assert) {
            // Opened with @visible rather than by focus: removing a focused field would blur it, and the blur alone closes it.
            this.set('show', true);
            await render(hbs`{{#if this.show}}<DatePicker @visible={{true}} />{{/if}}`);
            assert.ok(document.querySelector('.air-datepicker.-active-'), 'open over the page');
            assert.strictEqual(document.querySelector('.air-datepicker.-active-').parentElement, document.body, 'and placed by its field');

            this.set('show', false);
            await settled();
            assert.notOk(document.querySelector('.air-datepicker.-active-'), 'closed with its field');
        });

        test("it still calls a caller's onShow and onHide", async function (assert) {
            const calls = [];
            this.set('onShow', (finished) => calls.push(['show', finished]));
            this.set('onHide', (finished) => calls.push(['hide', finished]));
            await render(hbs`<DatePicker @onShow={{this.onShow}} @onHide={{this.onHide}} />`);

            await click(INPUT);
            assert.deepEqual(calls[0], ['show', false]);

            await triggerKeyEvent(INPUT, 'keydown', 'Escape');
            // The hide that finishes the closing animation may already have followed it.
            assert.deepEqual(
                calls.find(([name]) => name === 'hide'),
                ['hide', false]
            );
        });

        test('in a modal, or drawn inline, the calendar stays with its field', async function (assert) {
            // An open modal: shown, as the modal component shows it (a closed .flb--modal is display: none).
            await render(hbs`<div class="flb--modal show" style="display: block;"><DatePicker /></div>`);
            await click(INPUT);
            assert.ok(find('.date-picker-container .air-datepicker'), 'in a modal');

            await render(hbs`<DatePicker @inline={{true}} />`);
            assert.ok(find('.date-picker-container .air-datepicker'), 'inline');
        });
    });
});
