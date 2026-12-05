import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, triggerKeyEvent, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';

const SHEET = '[data-test-shortcuts-sheet]';
const inBody = (selector) => document.body.querySelector(selector);

module('Integration | Component | layout/shortcuts-sheet', function (hooks) {
    setupRenderingTest(hooks);

    test('"?" opens and closes it, but not while typing or with a modifier', async function (assert) {
        await render(hbs`<input id="typing" /><Layout::ShortcutsSheet />`);
        assert.dom(SHEET, document.body).doesNotExist();

        await triggerKeyEvent('#typing', 'keydown', '?');
        assert.dom(SHEET, document.body).doesNotExist('not while typing');

        await triggerKeyEvent(document, 'keydown', '?', { metaKey: true });
        assert.dom(SHEET, document.body).doesNotExist('not with a modifier');

        await triggerKeyEvent(document, 'keydown', '?');
        assert.dom(SHEET, document.body).exists();
        assert.dom(`${SHEET} [data-test-shortcuts-group="everywhere"]`, document.body).exists();
        assert.dom(`${SHEET} [data-test-shortcuts-group="everywhere"]`, document.body).doesNotIncludeText('Chat and AI', 'no assistant installed');

        await triggerKeyEvent(document, 'keydown', '?');
        assert.dom(SHEET, document.body).doesNotExist('"?" again closes it');
    });

    test('it filters, and Esc, × or the backdrop close it', async function (assert) {
        const closed = [];
        this.set('open', true);
        this.onClose = () => {
            closed.push(true);
            this.set('open', false);
        };
        await render(hbs`<Layout::ShortcutsSheet @isOpen={{this.open}} @onClose={{this.onClose}} />`);

        await fillIn(inBody(`${SHEET} input`), 'save');
        assert.dom('[data-test-shortcut]', document.body).exists({ count: 1 });
        assert.dom('[data-test-shortcut]', document.body).includesText('Save changes');

        await fillIn(inBody(`${SHEET} input`), 'zzz');
        assert.dom('[data-test-shortcuts-empty]', document.body).hasText('No shortcuts match “zzz”.');

        await click(inBody(`${SHEET} .fb-shortcuts-title`));
        assert.dom(SHEET, document.body).exists('a click inside stays open');

        await triggerKeyEvent(inBody(SHEET), 'keydown', 'Enter');
        assert.dom(SHEET, document.body).exists('other keys do nothing');

        await triggerKeyEvent(inBody(SHEET), 'keydown', 'Escape');
        assert.strictEqual(closed.length, 1);
        assert.dom(SHEET, document.body).doesNotExist();

        this.set('open', true);
        await settled();
        await click(inBody('[data-test-shortcuts-backdrop]'));
        assert.strictEqual(closed.length, 2, 'the backdrop closes it');

        this.set('open', true);
        await settled();
        await click(inBody('[data-test-shortcuts-close]'));
        assert.strictEqual(closed.length, 3);
    });

    test('with a chat assistant, ⌘J is listed; it works without onClose', async function (assert) {
        // The app may already have looked the real one up; a register alone would not replace it.
        this.owner.unregister('service:universe/registry-service');
        this.owner.register(
            'service:universe/registry-service',
            class extends Service {
                getRenderableComponents(name) {
                    return name === 'chat-assistant' ? [{}] : [];
                }
            }
        );
        await render(hbs`<Layout::ShortcutsSheet />`);
        await triggerKeyEvent(document, 'keydown', '?');
        assert.dom(`${SHEET} [data-test-shortcuts-group="everywhere"]`, document.body).includesText('Chat and AI');

        await click(inBody('[data-test-shortcuts-close]'));
        assert.dom(SHEET, document.body).doesNotExist();
    });
});
