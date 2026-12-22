import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, fillIn, render, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

const SEARCH = '.fb-dock-apps-search input';

module('Integration | Component | layout/dock/apps', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.opened = [];
        this.open = (entry) => this.opened.push(entry.id);
        this.close = () => this.opened.push('closed');
    });

    test('with no lists given it says nothing matches', async function (assert) {
        await render(hbs`<Layout::Dock::Apps @onOpen={{this.open}} @onClose={{this.close}} />`);
        assert.dom('.fb-dock-apps-empty').exists();

        await triggerKeyEvent(SEARCH, 'keydown', 'Enter');
        assert.deepEqual(this.opened, [], 'Enter with nothing to open does nothing');
    });

    test('a module the console lock shuts cannot be opened, by a click or by Enter', async function (assert) {
        this.entries = [{ id: 'fleet-ops', title: 'Fleet-Ops', isShut: true, status: { tone: 'warn', text: 'Not available' } }];
        this.more = [{ id: 'iam', title: 'IAM' }];
        await render(hbs`<Layout::Dock::Apps @entries={{this.entries}} @moreEntries={{this.more}} @onOpen={{this.open}} @onClose={{this.close}} />`);

        assert.dom('[data-app="fleet-ops"]').hasAttribute('aria-disabled', 'true').containsText('Not available');
        await click('[data-app="fleet-ops"]');
        assert.deepEqual(this.opened, []);

        await triggerKeyEvent(SEARCH, 'keydown', 'Enter');
        assert.deepEqual(this.opened, ['iam'], 'Enter skips it for the first that opens');

        await fillIn(SEARCH, 'fleet');
        await triggerKeyEvent(SEARCH, 'keydown', 'Enter');
        assert.deepEqual(this.opened, ['iam'], 'the only match is shut');

        await fillIn(SEARCH, '');
        await triggerKeyEvent('[data-app="iam"]', 'keydown', 'Enter');
        await triggerKeyEvent(SEARCH, 'keydown', 'ArrowDown');
        assert.deepEqual(this.opened, ['iam'], 'Enter on a row is the button’s own, and other keys are left alone');

        await triggerKeyEvent(SEARCH, 'keydown', 'Escape');
        assert.deepEqual(this.opened, ['iam', 'closed']);
    });
});
