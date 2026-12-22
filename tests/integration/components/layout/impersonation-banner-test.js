import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, settled, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { defer } from 'rsvp';

module('Integration | Component | layout/impersonation-banner', function (hooks) {
    setupRenderingTest(hooks);

    test('it frames the window and says whose console this is', async function (assert) {
        await render(hbs`<Layout::ImpersonationBanner @name="Mira Rahman" @role="Dispatcher" />`);

        assert.dom(document.body.querySelector('[data-test-impersonation-frame]')).exists();
        const banner = document.body.querySelector('[data-test-impersonation-banner]');
        assert.dom(banner).hasAttribute('role', 'status');
        assert.dom(banner).includesText('Viewing as Mira Rahman');
        assert.dom(banner.querySelector('.fb-impersonation-avatar')).hasText('MR');
        assert.dom(banner.querySelector('[data-test-impersonation-role]')).hasText('· Dispatcher');
    });

    test('without a name or role it still reads', async function (assert) {
        await render(hbs`<Layout::ImpersonationBanner />`);

        const banner = document.body.querySelector('[data-test-impersonation-banner]');
        assert.dom(banner).includesText('Viewing as another user');
        assert.dom(banner.querySelector('.fb-impersonation-avatar')).hasText('?');
        assert.dom(banner.querySelector('[data-test-impersonation-role]')).doesNotExist();
    });

    test('"End session" ends it, disabled while it ends', async function (assert) {
        const ending = defer();
        let calls = 0;
        this.onEnd = () => {
            calls++;
            return ending.promise;
        };
        await render(hbs`<Layout::ImpersonationBanner @name="Mira Rahman" @onEnd={{this.onEnd}} />`);

        const button = () => document.body.querySelector('[data-test-impersonation-end]');
        click(button());
        await waitUntil(() => button().disabled);
        assert.dom(button()).isDisabled();
        assert.dom(button()).hasText('Ending…');

        ending.resolve();
        await settled();
        assert.dom(button()).isNotDisabled();
        assert.dom(button()).hasText('End session');
        assert.strictEqual(calls, 1);
    });

    test('without @onEnd the button does nothing', async function (assert) {
        await render(hbs`<Layout::ImpersonationBanner @name="Mira Rahman" />`);
        await click(document.body.querySelector('[data-test-impersonation-end]'));
        assert.dom(document.body.querySelector('[data-test-impersonation-end]')).isNotDisabled();
    });
});
