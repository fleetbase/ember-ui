import { module, test } from 'qunit';
import { formatDate, getWeekdays } from 'ember-power-calendar-utils';
import dateLocales, { loadDateLocales } from '@fleetbase/ember-ui/utils/date-locales';

module('Unit | Utility | date-locales', function () {
    test('ember-power-calendar finds every locale by name once they are loaded', async function (assert) {
        assert.strictEqual(dateLocales[Symbol.iterator], undefined);

        await loadDateLocales();

        assert.strictEqual(formatDate(new Date(2026, 2, 5), 'MMMM', 'de'), 'März');
        assert.strictEqual(getWeekdays('fr')[1], 'lundi');
        assert.strictEqual(formatDate(new Date(2026, 2, 5), 'MMMM', 'nowhere'), 'March', 'an unknown one is English');
    });
});
