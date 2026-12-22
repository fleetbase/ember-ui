import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, render, triggerEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | docs-panel-content', function (hooks) {
    setupRenderingTest(hooks);

    test('an official docs page is embedded, with a loading note until it loads', async function (assert) {
        const docsPanel = this.owner.lookup('service:docs-panel');
        docsPanel.open('fleet-ops/orders', { title: 'Orders docs', theme: 'dark' });

        await render(hbs`<DocsPanelContent />`);

        assert.dom('iframe').hasAttribute('src', 'https://www.fleetbase.io/docs/fleet-ops/orders?embed=console&theme=dark').hasAttribute('title', 'Orders docs').hasClass('bg-gray-900');
        assert.dom('.fleetbase-docs-panel-loading').hasText('Loading documentation...');

        await triggerEvent('iframe', 'load');

        assert.false(docsPanel.isIframeLoading);
        assert.dom('.fleetbase-docs-panel-loading').doesNotExist();
    });

    test('in the light theme the frame is white', async function (assert) {
        this.owner.lookup('service:docs-panel').open('fleet-ops/orders', { theme: 'light' });

        await render(hbs`<DocsPanelContent />`);

        assert.dom('iframe').hasClass('bg-white');
    });

    test('a page that fails to load, or cannot be embedded, offers to open it in a new tab', async function (assert) {
        const docsPanel = this.owner.lookup('service:docs-panel');
        docsPanel.open('fleet-ops/orders');

        await render(hbs`<DocsPanelContent />`);

        // An `error` event dispatched at an element still reaches `window.onerror`, which QUnit
        // installs and would report as a global failure.
        const originalOnerror = window.onerror;
        window.onerror = () => true;
        try {
            await triggerEvent('iframe', 'error');
        } finally {
            window.onerror = originalOnerror;
        }

        assert.true(docsPanel.iframeFailed);
        assert.dom('iframe').doesNotExist();
        assert.dom(this.element).includesText('This page cannot be embedded here');

        const opened = [];
        const originalOpen = window.open;
        window.open = (url, target) => opened.push({ url, target });
        try {
            await click('button');
        } finally {
            window.open = originalOpen;
        }

        assert.deepEqual(opened, [{ url: docsPanel.url, target: '_docs' }]);
    });
});
