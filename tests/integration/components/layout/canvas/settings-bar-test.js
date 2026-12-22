import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, settled, triggerEvent, triggerKeyEvent, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { setupShellStubs, withoutService } from '../../../../helpers/shell-stubs';
import { modifierKeyLabel } from '@fleetbase/ember-ui/utils/shell';

const ROUTING = 'console.fleet-ops.settings.routing';
const MAP = 'console.fleet-ops.settings.map';
const BAR = '[data-test-settings-bar]';

class NotificationsStub extends Service {
    errors = [];

    error(message) {
        this.errors.push(message);
    }
}

/** A settings controller: `saveSettings` / `getSettings` tasks that resolve when the test says so. */
function settingsController({ failWith = null, throws = false, discard = true } = {}) {
    const controller = { saved: 0, reloaded: 0 };
    controller.saveSettings = {
        perform: () =>
            new Promise((resolve, reject) => {
                controller.saved++;
                controller.finishSave = () => {
                    if (throws) {
                        reject(new Error('network'));
                        return;
                    }
                    failWith?.();
                    resolve();
                };
            }),
    };
    if (discard) {
        controller.getSettings = {
            perform: () => {
                controller.reloaded++;
                return Promise.resolve();
            },
        };
    }
    return controller;
}

const PAGE = hbs`
    <div class="fb-canvas">
            <div class="fb-canvas-content">
                <div class="input-group">
                    <div class="flex"><label>Distance unit</label></div>
                    <select data-test-unit><option>km</option><option>mi</option></select>
                </div>
                <div class="input-group">
                    <div class="flex"><label>Avoid tolls</label></div>
                    <div class="flex items-center"><span role="checkbox" tabindex="0" aria-checked="false" data-test-tolls></span></div>
                </div>
                <div class="input-group">
                    <div class="flex"><label>Locked</label></div>
                    <span role="checkbox" aria-checked="false" aria-disabled="true" data-test-locked></span>
                </div>
                <input type="search" aria-label="Find" data-test-search />
                <input aria-label="Max stops" data-test-stops />
                <button type="button" data-test-plain>Plain</button>
                <div class="fb-settings-row"><label data-settings-label="Zones">Zones</label><span>North <button type="button" data-settings-edit data-test-chip-remove>×</button></span></div>
                <div class="ember-power-select-trigger" aria-expanded={{this.selectOpen}} aria-label="Engine" data-test-ps></div>
            </div>
            {{#if this.show}}
                <Layout::Canvas::SettingsBar @controller={{this.controller}} />
            {{/if}}
        </div>
    <ul><li class="ember-power-select-option" data-test-option>Valhalla</li><li data-test-elsewhere>Elsewhere</li></ul>
`;

module('Integration | Component | layout/canvas/settings-bar', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks, { contextBar: true });

    hooks.beforeEach(function () {
        this.owner.unregister('service:notifications');
        this.owner.register('service:notifications', NotificationsStub);
        this.notifications = this.owner.lookup('service:notifications');
        this.draft = this.owner.lookup('service:settings-draft');
        this.contextBar = this.owner.lookup('service:context-bar');
        this.router.currentRouteName = ROUTING;
        this.show = true;
        this.selectOpen = 'true';
    });

    test('it stays hidden until a field changes, then counts each field once', async function (assert) {
        this.controller = settingsController();
        await render(PAGE);

        assert.dom(BAR).exists().hasAttribute('hidden').hasAttribute('role', 'region').hasAttribute('aria-label', 'Unsaved changes');
        assert.dom(BAR).hasAttribute('data-manages-save', 'true');

        await fillIn('[data-test-stops]', '30');
        assert.dom(BAR).doesNotHaveAttribute('hidden');
        assert.dom('[data-test-settings-bar-count]').hasText('1 unsaved change');
        assert.deepEqual(this.contextBar.chips, [{ label: '● 1 unsaved', tone: 'warn', settingsDraft: true }], 'a chip in the context bar');

        await fillIn('[data-test-stops]', '35');
        assert.dom('[data-test-settings-bar-count]').hasText('1 unsaved change', 'the same field again');

        await triggerEvent('[data-test-unit]', 'change');
        await click('[data-test-tolls]');
        assert.dom('[data-test-settings-bar-count]').hasText('3 unsaved changes');
        assert.deepEqual(this.draft.fields(ROUTING), ['Max stops', 'Distance unit', 'Avoid tolls']);

        await fillIn('[data-test-search]', 'tolls');
        await click('[data-test-locked]');
        await click('[data-test-plain]');
        assert.strictEqual(this.draft.count(ROUTING), 3, 'a search, a disabled switch and a plain button are not edits');

        assert.dom('.fb-settings-bar-hint').hasText(`${modifierKeyLabel()}S to save`);
        assert.dom('[data-test-settings-discard]').hasText('Discard');
        assert.dom('[data-test-settings-save]').hasText('Save changes');
    });

    test('a button the page marks data-settings-edit is an edit of its row', async function (assert) {
        this.controller = settingsController();
        await render(PAGE);

        await click('[data-test-plain]');
        assert.strictEqual(this.draft.count(ROUTING), 0, 'an unmarked button is not');

        await click('[data-test-chip-remove]');
        assert.deepEqual(this.draft.fields(ROUTING), ['Zones'], 'counted under the row’s label');
    });

    test('choosing a power-select option is an edit of the open select', async function (assert) {
        this.controller = settingsController();
        await render(PAGE);

        await triggerEvent('[data-test-elsewhere]', 'mouseup');
        assert.strictEqual(this.draft.count(ROUTING), 0, 'not an option');

        this.set('selectOpen', 'false');
        await triggerEvent('[data-test-option]', 'mouseup');
        assert.strictEqual(this.draft.count(ROUTING), 0, 'no select of the page is open');

        this.set('selectOpen', 'true');
        await triggerEvent('[data-test-option]', 'mouseup');
        assert.deepEqual(this.draft.fields(ROUTING), ['Engine']);
    });

    test('Save runs the controller’s saveSettings and clears the changes', async function (assert) {
        this.controller = settingsController();
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        const saving = click('[data-test-settings-save]');
        await waitUntil(() => this.controller.finishSave);
        assert.dom('[data-test-settings-save]').hasText('Saving…').isDisabled();
        assert.dom('[data-test-settings-discard]').isDisabled();

        await fillIn('[data-test-unit]', 'mi');
        assert.strictEqual(this.draft.count(ROUTING), 1, 'edits while saving are not counted');
        await triggerKeyEvent(document, 'keydown', 'S', { metaKey: true });
        assert.strictEqual(this.controller.saved, 1, 'a second save waits for the first');

        this.controller.finishSave();
        await saving;
        await settled();
        assert.false(this.draft.has(ROUTING));
        assert.dom(BAR).hasAttribute('hidden');
        assert.deepEqual(this.contextBar.chips, [], 'the chip goes');
        assert.false(Object.prototype.hasOwnProperty.call(this.notifications, 'error'), 'the notifications service is left as it was');
    });

    test('a save that reports an error, or throws, keeps the changes', async function (assert) {
        this.controller = settingsController({ failWith: () => this.notifications.error('Invalid OSRM host') });
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        const saving = click('[data-test-settings-save]');
        await waitUntil(() => this.controller.finishSave);
        this.controller.finishSave();
        await saving;
        assert.deepEqual(this.notifications.errors, ['Invalid OSRM host'], 'the error still reaches the user');
        assert.true(this.draft.has(ROUTING));
        assert.dom('[data-test-settings-save]').hasText('Save changes').isNotDisabled();

        this.set('controller', settingsController({ throws: true }));
        const failing = click('[data-test-settings-save]');
        await waitUntil(() => this.controller.finishSave);
        this.controller.finishSave();
        await failing;
        assert.true(this.draft.has(ROUTING), 'a thrown error keeps them too');
    });

    test('⌘S saves while there are changes', async function (assert) {
        this.controller = settingsController();
        await render(PAGE);

        await triggerKeyEvent(document, 'keydown', 'S', { metaKey: true });
        assert.strictEqual(this.controller.saved, 0, 'nothing to save');

        await fillIn('[data-test-stops]', '30');
        await triggerKeyEvent(document, 'keydown', 'K', { metaKey: true });
        await triggerKeyEvent(document, 'keydown', 'S');
        assert.strictEqual(this.controller.saved, 0, 'another shortcut, or no modifier');

        const saving = triggerKeyEvent(document, 'keydown', 'S', { ctrlKey: true });
        await waitUntil(() => this.controller.finishSave);
        assert.strictEqual(this.controller.saved, 1);
        this.controller.finishSave();
        await saving;
        await settled();
    });

    test('Discard reloads the saved values and clears the changes', async function (assert) {
        this.controller = settingsController();
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        await click('[data-test-settings-discard]');
        assert.strictEqual(this.controller.reloaded, 1);
        assert.false(this.draft.has(ROUTING));
        assert.dom(BAR).hasAttribute('hidden');
    });

    test('a controller without saveSettings keeps its own save: the bar only counts', async function (assert) {
        this.controller = settingsController({ discard: false });
        delete this.controller.saveSettings;
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        assert.dom(BAR).doesNotHaveAttribute('hidden').doesNotHaveAttribute('data-manages-save');
        assert.dom('[data-test-settings-save]').doesNotExist();
        assert.dom('[data-test-settings-discard]').doesNotExist();
        assert.dom('.fb-settings-bar-hint').doesNotExist();

        await triggerKeyEvent(document, 'keydown', 'S', { metaKey: true });
        assert.true(this.draft.has(ROUTING), '⌘S has nothing to run');
    });

    test('with no controller of its own it finds none outside a booted router', async function (assert) {
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        assert.dom('[data-test-settings-save]').doesNotExist();

        this.router.currentRouteName = null;
        await settled();
        assert.dom(BAR).hasAttribute('hidden', '', 'no route, no changes');
    });

    test('changes are kept per page; leaving removes the chip', async function (assert) {
        this.controller = settingsController();
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        this.router.currentRouteName = MAP;
        await settled();
        assert.dom(BAR).hasAttribute('hidden', '', 'the map page has none');
        assert.deepEqual(this.contextBar.chips, [], 'and no chip');

        await fillIn('[data-test-stops]', '1');
        this.router.currentRouteName = ROUTING;
        await settled();
        assert.dom('[data-test-settings-bar-count]').hasText('1 unsaved change', 'routing’s change is still there');
        assert.deepEqual(this.contextBar.chips, [{ label: '● 1 unsaved', tone: 'warn', settingsDraft: true }]);

        this.contextBar.setChips([{ label: 'A page chip', tone: 'info' }]);
        this.router.currentRouteName = 'console.fleet-ops.settings.index';
        await settled();
        assert.deepEqual(this.contextBar.chips, [{ label: 'A page chip', tone: 'info' }], 'a chip the page set is left alone');

        this.router.currentRouteName = ROUTING;
        await settled();
        assert.deepEqual(this.contextBar.chips, [{ label: '● 1 unsaved', tone: 'warn', settingsDraft: true }]);

        this.set('show', false);
        assert.deepEqual(this.contextBar.chips, [], 'leaving the settings removes the chip');
        await fillIn('[data-test-stops]', '2');
        await click('[data-test-tolls]');
        assert.strictEqual(this.draft.count(ROUTING), 1, 'nothing listens once it is gone');
    });

    test('a notifications service with its own error function gets it back', async function (assert) {
        const errors = [];
        const own = (message) => errors.push(message);
        this.notifications.error = own;
        this.controller = settingsController({ failWith: () => this.notifications.error('Nope') });
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        const saving = click('[data-test-settings-save]');
        await waitUntil(() => this.controller.finishSave);
        this.controller.finishSave();
        await saving;
        assert.deepEqual(errors, ['Nope']);
        assert.strictEqual(this.notifications.error, own);
        assert.true(this.draft.has(ROUTING));
    });

    test('a context bar that has no chips yet takes the unsaved chip', async function (assert) {
        this.contextBar.chips = undefined;
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        assert.deepEqual(this.contextBar.chips, [{ label: '● 1 unsaved', tone: 'warn', settingsDraft: true }]);
    });

    test('outside a canvas there is no form to listen to', async function (assert) {
        await render(hbs`<form><input data-test-loose /></form><Layout::Canvas::SettingsBar @controller={{this.controller}} />`);
        await fillIn('[data-test-loose]', 'x');

        assert.dom(BAR).hasAttribute('hidden', '', 'nothing counted');
    });

    test('without notifications or a context bar it still saves', async function (assert) {
        withoutService(this.owner, 'notifications');
        withoutService(this.owner, 'context-bar');
        this.controller = settingsController();
        await render(PAGE);
        await fillIn('[data-test-stops]', '30');

        const saving = click('[data-test-settings-save]');
        await waitUntil(() => this.controller.finishSave);
        this.controller.finishSave();
        await saving;
        assert.false(this.draft.has(ROUTING));

        await fillIn('[data-test-stops]', '31');
        this.set('controller', settingsController({ throws: true }));
        const failing = click('[data-test-settings-save]');
        await waitUntil(() => this.controller.finishSave);
        this.controller.finishSave();
        await failing;
        assert.true(this.draft.has(ROUTING), 'a thrown error keeps the changes');
    });
});
