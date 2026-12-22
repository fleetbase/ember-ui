import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, settled, waitFor } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { canReach } from '@fleetbase/ember-ui/components/layout/connection-banner';

const BANNER = '[data-test-connection-banner]';
const OFFLINE = '[data-test-connection-banner="offline"]';
const BACK = '[data-test-connection-banner="back"]';

module('Integration | Component | layout/connection-banner', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.reachable = false;
        this.probes = 0;
        this.probe = async () => {
            this.probes++;
            return this.reachable;
        };
    });

    test('it shows while the server is out of reach, then "Back online" for a moment', async function (assert) {
        await render(hbs`<Layout::ConnectionBanner @online={{true}} @probe={{this.probe}} />`);
        assert.dom(BANNER).doesNotExist('nothing while online');

        window.dispatchEvent(new Event('online'));
        await settled();
        assert.dom(BANNER).doesNotExist('"online" while online changes nothing');

        window.dispatchEvent(new Event('offline'));
        await waitFor(OFFLINE);
        assert.dom(OFFLINE).includesText('Offline');

        window.dispatchEvent(new Event('online'));
        // settled() waits out the run-loop timer that clears "Back online".
        await waitFor(BACK);
        assert.dom(BACK).includesText('Back online');
        await settled();
        assert.dom(BANNER).doesNotExist('and then it goes');
    });

    test('it ignores a browser that says offline while the server answers', async function (assert) {
        this.reachable = true;
        await render(hbs`<Layout::ConnectionBanner @online={{false}} @probe={{this.probe}} />`);
        window.dispatchEvent(new Event('offline'));
        await settled();

        assert.strictEqual(this.probes, 2, 'it tried the server both times');
        assert.dom(BANNER).doesNotExist();
    });

    test('it clears by itself when the "online" event never comes', async function (assert) {
        await render(hbs`<Layout::ConnectionBanner @online={{false}} @probe={{this.probe}} @retryEvery={{10}} />`);
        await waitFor(OFFLINE);

        this.reachable = true;
        await waitFor(BACK);
        assert.true(this.probes > 1, 'it kept trying');
        await settled();
        assert.dom(BANNER).doesNotExist();
    });

    test('canReach takes any answer, and no answer as out of reach', async function (assert) {
        assert.true(await canReach(`${window.location.origin}/no-such-page`), 'a 404 is an answer');
        assert.false(await canReach('http://127.0.0.1:1'), 'nothing listens there');
    });
});
