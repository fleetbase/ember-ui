import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, triggerKeyEvent, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { denyAccess, clearDeniedAccess } from '@fleetbase/ember-ui/utils/access';
import { shellState } from '@fleetbase/ember-ui/services/shell';

const CARD = '[data-test-no-access]';
const q = (selector) => document.body.querySelector(selector);

module('Integration | Component | layout/no-access', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        shellState.explicitLayout = 'canvas';
    });

    hooks.afterEach(function () {
        shellState.reset();
        clearDeniedAccess();
    });

    test('it shows only after access is denied, with the module and role', async function (assert) {
        this.owner.unregister('service:current-user');
        this.owner.register(
            'service:current-user',
            class extends Service {
                roleName = 'Dispatcher';
            }
        );
        await render(hbs`<Layout::NoAccess />`);
        assert.dom(CARD, document.body).doesNotExist();

        denyAccess({ module: 'Ledger' });
        await settled();
        assert.dom(CARD, document.body).hasAttribute('role', 'alertdialog').hasAttribute('aria-label', 'You don’t have access to Ledger');
        assert.dom(`${CARD} [data-test-empty-state-title]`, document.body).hasText('You don’t have access to Ledger');
        assert.dom('[data-test-no-access-role]', document.body).hasText('Dispatcher');
        assert.strictEqual(document.activeElement, q(CARD), 'the card takes focus');

        await click(q('[data-test-no-access-close]'));
        assert.dom(CARD, document.body).doesNotExist('Got it closes it');
    });

    test('without a module or role it still reads', async function (assert) {
        this.owner.unregister('service:current-user');
        this.owner.register(
            'service:current-user',
            class extends Service {
                roleName = null;
            }
        );
        await render(hbs`<Layout::NoAccess />`);
        denyAccess();
        await settled();

        assert.dom(`${CARD} [data-test-empty-state-title]`, document.body).hasText('You don’t have access to this page');
        assert.dom(`${CARD} [data-test-empty-state-description]`, document.body).hasText('Your role can’t open it. Ask an admin of your organization for access.');
    });

    test('Esc, the backdrop and Go back close it', async function (assert) {
        await render(hbs`<Layout::NoAccess />`);
        denyAccess({ module: 'Fleet-Ops' });
        await settled();

        await triggerKeyEvent(q(CARD), 'keydown', 'Enter');
        assert.dom(CARD, document.body).exists('other keys do nothing');
        await triggerKeyEvent(q(CARD), 'keydown', 'Escape');
        assert.dom(CARD, document.body).doesNotExist();

        denyAccess({ module: 'Fleet-Ops' });
        await settled();
        await click(q(`${CARD} [data-test-empty-state-title]`));
        assert.dom(CARD, document.body).exists('a click inside keeps it');
        await click(q('[data-test-no-access-backdrop]'));
        assert.dom(CARD, document.body).doesNotExist();

        denyAccess({ module: 'Fleet-Ops' });
        await settled();
        const realBack = window.history.back;
        let wentBack = 0;
        window.history.back = () => wentBack++;
        try {
            await click(q('[data-test-no-access-back]'));
        } finally {
            window.history.back = realBack;
        }
        assert.strictEqual(wentBack, 1);
        assert.dom(CARD, document.body).doesNotExist();
    });
});
