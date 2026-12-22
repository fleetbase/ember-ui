import { module, test } from 'qunit';
import { formatDate, getWeekdays } from 'ember-power-calendar-utils';
import dateLocales, { loadDateLocales } from '@fleetbase/ember-ui/utils/date-locales';

// What ember-auto-import turns `import('date-fns/locale')` into.
const DYNAMIC = '_eai_dyn_date-fns/locale';

// The locales are downloaded once per page, so these run in order: the failed download first,
// while nothing has loaded them yet.
module('Unit | Utility | date-locales', function () {
    test('a failed download leaves dates in English, and the next look-up tries again', async function (assert) {
        const { requirejs } = window;
        const original = requirejs.entries[DYNAMIC];
        delete requirejs.entries[DYNAMIC];
        window.define(DYNAMIC, [], () => Promise.reject(new Error('offline')));
        try {
            assert.strictEqual(await loadDateLocales(), undefined, 'it does not reject');
        } finally {
            delete requirejs.entries[DYNAMIC];
            requirejs.entries[DYNAMIC] = original;
            requirejs.unsee(DYNAMIC);
        }

        assert.strictEqual(dateLocales.de, undefined, 'nothing yet: this look-up starts the download');
        await loadDateLocales();
        assert.strictEqual(dateLocales.de?.code, 'de', 'it joined the one under way');
    });

    test('ember-power-calendar finds every locale by name once they are loaded', async function (assert) {
        assert.strictEqual(dateLocales[Symbol.iterator], undefined);

        await loadDateLocales();
        assert.strictEqual(await loadDateLocales(), undefined, 'once there, at once');

        assert.strictEqual(formatDate(new Date(2026, 2, 5), 'MMMM', 'de'), 'März');
        assert.strictEqual(getWeekdays('fr')[1], 'lundi');
        assert.strictEqual(formatDate(new Date(2026, 2, 5), 'MMMM', 'nowhere'), 'March', 'an unknown one is English');
    });
});
