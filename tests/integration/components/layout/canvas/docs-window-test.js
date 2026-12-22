import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | layout/canvas/docs-window', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.docsPanel = this.owner.lookup('service:docs-panel');
        this.docsPanel.open('https://example.com/help', { title: 'Drivers guide', theme: 'dark' });
    });

    test('a window of its own, named by the guide, with the guide in its body', async function (assert) {
        await render(hbs`<Layout::Canvas::DocsWindow />`);

        assert.dom('[data-test-docs-window]').hasAttribute('aria-label', 'Drivers guide').hasClass('fb-split-pane');
        assert.dom('[data-test-pane-title]').hasText('Drivers guide');
        assert.dom('.fb-docs-window-tag').hasText('Guide');
        assert.dom('.fb-docs-window-body').hasClass('fleetbase-docs-panel-body-dark');
        assert.dom('.fb-docs-window-body').includesText('This page cannot be embedded here', 'the shared guide content');
        assert.dom('[data-test-docs-window-external]').hasAttribute('aria-label', 'Open the guide in a new tab');
        assert.dom('[data-test-docs-window-close]').hasAttribute('aria-label', 'Close the guide');
    });

    test('its bar opens the guide in a new tab, or closes it', async function (assert) {
        await render(hbs`<Layout::Canvas::DocsWindow />`);

        const opened = [];
        const originalOpen = window.open;
        window.open = (url, target) => opened.push({ url, target });
        try {
            await click('[data-test-docs-window-external]');
        } finally {
            window.open = originalOpen;
        }
        assert.deepEqual(opened, [{ url: 'https://example.com/help', target: '_docs' }]);

        await click('[data-test-docs-window-close]');
        assert.false(this.docsPanel.isOpen);
    });
});
