import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, triggerKeyEvent, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { shellState } from '@fleetbase/ember-ui/services/shell';

const CANVAS = hbs`
    <Layout::Canvas>
        <:default><input class="page-input" aria-label="Page input" /></:default>
        <:chrome><nav class="fb-dock">dock</nav><div class="fb-taskbar">tabs</div></:chrome>
    </Layout::Canvas>
`;

module('Integration | Component | layout/canvas/focus-mode (E4)', function (hooks) {
    setupRenderingTest(hooks);

    test('⇧⌘F turns focus mode on and off; the canvas hides its chrome while it is on', async function (assert) {
        await render(CANVAS);
        assert.dom('.fb-canvas').doesNotHaveClass('is-focus-mode');
        assert.dom('[data-test-focus-bar]').doesNotExist();

        await triggerKeyEvent(document, 'keydown', 'F', { metaKey: true, ctrlKey: true, shiftKey: true });
        assert.true(shellState.isFocusMode);
        assert.dom('.fb-canvas').hasClass('is-focus-mode');
        assert.dom('[data-test-focus-bar]').hasText(/Focus mode — dock, tabs and chat are hidden\s+Exit focus · Esc/);
        assert.dom('.fb-dock').isNotVisible('the dock steps aside');
        assert.dom('.fb-taskbar').isNotVisible('so do the tabs');

        await triggerKeyEvent(document, 'keydown', 'F', { metaKey: true, ctrlKey: true, shiftKey: true });
        assert.false(shellState.isFocusMode);
        assert.dom('.fb-dock').isVisible();
    });

    test('⌘F alone, or with Alt, is left to the browser', async function (assert) {
        await render(CANVAS);
        await triggerKeyEvent(document, 'keydown', 'F', { metaKey: true, ctrlKey: true });
        await triggerKeyEvent(document, 'keydown', 'F', { metaKey: true, ctrlKey: true, shiftKey: true, altKey: true });
        assert.false(shellState.isFocusMode);
    });

    test('Exit focus and Esc leave it', async function (assert) {
        await render(CANVAS);

        shellState.isFocusMode = true;
        await settled();
        await click('[data-test-focus-exit]');
        assert.false(shellState.isFocusMode, 'the button');

        shellState.isFocusMode = true;
        await settled();
        await triggerKeyEvent(document, 'keydown', 'Escape');
        assert.false(shellState.isFocusMode, 'Esc');
        assert.dom('[data-test-focus-bar]').doesNotExist();
    });

    test('Esc is left alone while typing or while something else is open', async function (assert) {
        await render(CANVAS);
        shellState.isFocusMode = true;
        await settled();

        await triggerKeyEvent('.page-input', 'keydown', 'Escape');
        assert.true(shellState.isFocusMode, 'typing');

        const dialog = document.createElement('div');
        dialog.setAttribute('role', 'alertdialog');
        document.body.appendChild(dialog);
        await triggerKeyEvent(document, 'keydown', 'Escape');
        dialog.remove();
        assert.true(shellState.isFocusMode, 'a dialog closes first');

        const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        handled.preventDefault();
        document.dispatchEvent(handled);
        assert.true(shellState.isFocusMode, 'an Esc someone else handled');

        const panel = document.createElement('div');
        panel.setAttribute('role', 'dialog');
        panel.className = 'next-content-overlay no-backdrop';
        document.body.appendChild(panel);
        await triggerKeyEvent(document, 'keydown', 'Escape');
        panel.remove();
        assert.false(shellState.isFocusMode, 'a panel that is always there, like the order list, does not hold it');
    });

    test('a canvas without chrome has no focus mode', async function (assert) {
        await render(hbs`<Layout::Canvas><p>pane</p></Layout::Canvas>`);
        await triggerKeyEvent(document, 'keydown', 'F', { metaKey: true, ctrlKey: true, shiftKey: true });
        assert.false(shellState.isFocusMode);
    });

    test('leaving the canvas leaves focus mode', async function (assert) {
        this.set('show', true);
        await render(hbs`{{#if this.show}}<Layout::Canvas><:chrome><span>chrome</span></:chrome></Layout::Canvas>{{/if}}`);
        shellState.isFocusMode = true;
        await settled();

        this.set('show', false);
        await settled();
        assert.false(shellState.isFocusMode);
    });
});
