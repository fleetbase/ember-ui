import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, settled, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

const BANNER = '[data-test-connection-banner]';

module('Integration | Component | layout/connection-banner', function (hooks) {
    setupRenderingTest(hooks);

    test('it shows while offline, then "Back online" for a moment', async function (assert) {
        await render(hbs`<Layout::ConnectionBanner @online={{true}} />`);
        assert.dom(BANNER, document.body).doesNotExist('nothing while online');

        window.dispatchEvent(new Event('online'));
        await settled();
        assert.dom(BANNER, document.body).doesNotExist('"online" while online changes nothing');

        window.dispatchEvent(new Event('offline'));
        await settled();
        assert.dom(BANNER, document.body).hasAttribute('data-test-connection-banner', 'offline').includesText('You’re offline');

        window.dispatchEvent(new Event('online'));
        // settled() waits out the run-loop timer that clears "Back online".
        await waitUntil(() => document.body.querySelector('[data-test-connection-banner="back"]'));
        assert.dom(BANNER, document.body).includesText('Back online');
        await settled();
        assert.dom(BANNER, document.body).doesNotExist('and then it goes');
    });

    test('it starts offline when the browser is', async function (assert) {
        await render(hbs`<Layout::ConnectionBanner @online={{false}} />`);
        assert.dom(BANNER, document.body).hasAttribute('data-test-connection-banner', 'offline');

        window.dispatchEvent(new Event('online'));
        window.dispatchEvent(new Event('offline'));
        await settled();
        assert.dom(BANNER, document.body).hasAttribute('data-test-connection-banner', 'offline', 'going offline again cancels "Back online"');
    });

    test('without @online it reads navigator.onLine', async function (assert) {
        await render(hbs`<Layout::ConnectionBanner />`);
        assert.strictEqual(Boolean(document.body.querySelector(BANNER)), !navigator.onLine);
    });
});
