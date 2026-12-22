import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';

/**
 * SettingsDraftService
 *
 * The settings fields changed and not saved yet, by settings route (B1). The
 * settings bar (`Layout::Canvas::SettingsBar`) marks a field when the page's
 * form reports an edit and clears the route when its changes are saved or
 * discarded; the settings rail tags every route that has some ("Edited").
 *
 * A settings page's controller keeps its values when the user moves to another
 * settings page and back, so its changes are kept per route as well.
 *
 * Parts of a page that keep and save their own values (`Settings::Draft`: a
 * System admin page, a section an extension adds) are `sources`, there while
 * they are on screen: `{ fields, save(), discard() }`.
 *
 * @class SettingsDraftService
 * @extends Service
 */
export default class SettingsDraftService extends Service {
    /** `{ [routeName]: String[] }`, replaced on every change so readers track it. */
    @tracked changes = {};

    /** The `Settings::Draft`s on screen, replaced on every change so readers track it. */
    @tracked sources = [];

    /** The sources with unsaved changes. */
    get editedSources() {
        return this.sources.filter((source) => source.fields.length > 0);
    }

    addSource(source) {
        this.sources = [...this.sources, source];
    }

    removeSource(source) {
        this.sources = this.sources.filter((other) => other !== source);
    }

    /** The fields of `routeName` changed and not saved. */
    fields(routeName) {
        return this.changes[routeName] ?? [];
    }

    /** How many fields of `routeName` are changed. */
    count(routeName) {
        return this.fields(routeName).length;
    }

    /** Whether `routeName` has unsaved changes. */
    has(routeName) {
        return this.count(routeName) > 0;
    }

    /**
     * Note that `field` of `routeName` was changed. A field counts once however
     * many times it is edited.
     *
     * @returns {Boolean} whether it is a newly changed field
     */
    mark(routeName, field) {
        if (!routeName || !field || this.fields(routeName).includes(field)) {
            return false;
        }

        this.changes = { ...this.changes, [routeName]: [...this.fields(routeName), field] };
        return true;
    }

    /** Forget the changes of `routeName` (saved or discarded). */
    clear(routeName) {
        if (!(routeName in this.changes)) {
            return;
        }

        const changes = { ...this.changes };
        delete changes[routeName];
        this.changes = changes;
    }
}
