import { registerDestructor } from '@ember/destroyable';
import { isTesting } from '@embroider/macros';
import { loadDateLocales } from '../utils/date-locales';

/** How long after the console has started its spare time is used, in ms. */
export const IDLE_AFTER = 10000;

/**
 * Fetches date-fns's locales when the console has nothing else to do, so an extension's
 * calendar finds them (utils/date-locales).
 */
export function initialize(appInstance, { delay = IDLE_AFTER, load = loadDateLocales, isTest = isTesting() } = {}) {
    if (isTest) {
        return;
    }

    const timer = setTimeout(() => (window.requestIdleCallback ?? ((callback) => callback()))(load), delay);
    registerDestructor(appInstance, () => clearTimeout(timer));
}

export default {
    name: 'load-date-locales',
    initialize: (appInstance) => initialize(appInstance),
};
