import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellStubs } from '../../../helpers/shell-stubs';
import { registerSettingsScope } from '@fleetbase/ember-ui/utils/settings-page';

const BAR = '[data-test-settings-bar]';
const COUNT = '[data-test-settings-bar-count]';

module('Integration | Component | settings/draft', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks, { contextBar: true });

    hooks.beforeEach(function () {
        this.calls = [];
        this.undo = registerSettingsScope('console.admin', { title: 'System admin', reportsDrafts: true, pages: [] });
        this.router.currentRouteName = 'console.admin.virtual';
        this.save = () => this.calls.push('save');
        this.discard = () => this.calls.push('discard');
    });

    hooks.afterEach(function () {
        this.undo();
    });

    test('a part that lists its changes brings up the page’s bar, whose Save and Discard run its own', async function (assert) {
        this.changes = [];
        await render(hbs`
            <div class="fb-canvas">
                <div class="fb-canvas-content"><Settings::Draft @changes={{this.changes}} @onSave={{this.save}} @onDiscard={{this.discard}} /></div>
                <Layout::Canvas::SettingsBar />
            </div>
        `);
        assert.dom(BAR).hasAttribute('hidden');

        this.set('changes', ['Host', 'Port']);
        await settled();
        assert.dom(BAR).doesNotHaveAttribute('hidden');
        assert.dom(COUNT).hasText('2 unsaved changes').hasAttribute('title', 'Host, Port');

        await click('[data-test-settings-save]');
        assert.deepEqual(this.calls, ['save']);

        await click('[data-test-settings-discard]');
        assert.deepEqual(this.calls, ['save', 'discard']);

        this.set('changes', []);
        await settled();
        assert.dom(BAR).hasAttribute('hidden');
    });

    test('without a list it counts the fields edited inside it, and only an edited part is saved', async function (assert) {
        this.saveOther = () => this.calls.push('other');
        this.show = true;
        await render(hbs`
            <div class="fb-canvas">
                <div class="fb-canvas-content">
                    {{#if this.show}}
                        <Settings::Draft @onSave={{this.save}} @onDiscard={{this.discard}}><input aria-label="Host" data-test-host /></Settings::Draft>
                    {{/if}}
                    <Settings::Draft @onSave={{this.saveOther}}><input aria-label="Key" /></Settings::Draft>
                </div>
                <Layout::Canvas::SettingsBar />
            </div>
        `);

        await fillIn('[data-test-host]', 'a');
        await fillIn('[data-test-host]', 'ab');
        assert.dom(COUNT).hasText('1 unsaved change').hasAttribute('title', 'Host');

        await click('[data-test-settings-save]');
        assert.deepEqual(this.calls, ['save'], 'the untouched part is left alone');
        assert.dom(BAR).hasAttribute('hidden', '', 'saved: nothing left to count');

        await fillIn('[data-test-host]', 'abc');
        this.set('show', false);
        await settled();
        assert.dom(BAR).hasAttribute('hidden', '', 'a part that leaves the page takes its edits with it');
    });
});
