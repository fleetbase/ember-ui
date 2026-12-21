import { tracked } from '@glimmer/tracking';
import { debug } from '@ember/debug';
import { importModules } from './lazy-library';

class DateLocales {
    @tracked all = null;
    loading = null;
}

const state = new DateLocales();

/**
 * Downloads date-fns's locales. Never rejects: without them dates are in English, and the next
 * look-up tries again.
 *
 * @return {Promise<void>}
 */
export function loadDateLocales() {
    if (state.all) {
        return Promise.resolve();
    }

    state.loading ??= importModules({ 'date-fns/locale': () => import('date-fns/locale') })
        .then(
            ([locales]) => {
                state.all = { ...locales };
            },
            (error) => debug(`[date-locales] Could not be loaded: ${error.message}`)
        )
        .finally(() => {
            state.loading = null;
        });

    return state.loading;
}

/**
 * date-fns's locales by name (`de`, `frCA`), for ember-power-calendar's names of months and
 * days (index.js puts it there). Nothing of Fleetbase's own asks for one, so they are not part
 * of the first download: the load-date-locales instance initializer fetches them once the console is idle, and
 * until they are there a look-up gives nothing, which is English, and fetches them at once.
 */
export default new Proxy(
    {},
    {
        get(target, name) {
            if (typeof name !== 'string') {
                return undefined;
            }

            if (!state.all) {
                loadDateLocales();
            }

            return state.all?.[name];
        },
    }
);
