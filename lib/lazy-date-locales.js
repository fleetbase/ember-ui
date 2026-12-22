'use strict';

/**
 * ember-power-calendar's date-fns helper addon imports every date-fns locale, for a `@locale`
 * argument that nothing of Fleetbase's own sets. This makes it look them up in
 * addon/utils/date-locales.js instead, which downloads them after the console has started.
 *
 * @param {Object} addon the ember-ui instance, whose own child addon is changed
 */

const CALENDAR_ADDON = '@makepanic/ember-power-calendar-date-fns';
// The place the addon marks for configuring which locales it carries.
const LOCALES = /\/\/ DATE_FNS_LOCALE_START.*DATE_FNS_LOCALE_END/gs;

module.exports = function lazyDateLocales(addon) {
    const child = addon.addons.find(({ name }) => name === CALENDAR_ADDON);
    if (!child || child.hasLazyDateLocales) {
        return;
    }

    // The same plugin the addon uses, from its own dependencies.
    const Replace = require(require.resolve('broccoli-string-replace', { paths: [child.root] }));
    const treeForAddon = child.treeForAddon;

    child.hasLazyDateLocales = true;
    child.treeForAddon = function (tree) {
        return treeForAddon.call(
            this,
            new Replace(tree, {
                files: ['localized.js'],
                pattern: { match: LOCALES, replacement: "import locales from '@fleetbase/ember-ui/utils/date-locales';" },
            })
        );
    };
};
