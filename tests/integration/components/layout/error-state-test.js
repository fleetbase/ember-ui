import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { errorId, errorStatus } from '@fleetbase/ember-ui/components/layout/error-state';
import { withoutService } from '../../../helpers/shell-stubs';

module('Integration | Component | layout/error-state', function (hooks) {
    setupRenderingTest(hooks);

    test('errorStatus reads the status wherever an error keeps it', function (assert) {
        assert.strictEqual(errorStatus({ status: 404 }), 404);
        assert.strictEqual(errorStatus({ errors: [{ status: '503' }] }), 503);
        assert.strictEqual(errorStatus({ response: { status: 500 } }), 500);
        assert.strictEqual(errorStatus(new Error('Order not found')), 404);
        assert.strictEqual(errorStatus(new Error('boom')), null);
        assert.strictEqual(errorStatus({ status: 'abc' }), null);
        assert.strictEqual(errorStatus(), null);
    });

    test('errorId is short and quotable', function (assert) {
        assert.strictEqual(
            errorId(() => 0.123456),
            `err_${(0.123456).toString(36).slice(2, 6)}`
        );
        assert.ok(/^err_[a-z0-9]{1,4}$/.test(errorId()));
    });

    test('a 404 inside a tab offers to close it or go back', async function (assert) {
        const closed = [];
        this.owner.unregister('service:workspace');
        this.owner.register(
            'service:workspace',
            class extends Service {
                activeTab = { id: 't1' };
                closeTab(id) {
                    closed.push(id);
                }
            }
        );
        this.error = { status: 404 };
        await render(hbs`<Layout::ErrorState @error={{this.error}} @resource="order" />`);

        assert.dom('[data-test-error-state]').hasAttribute('data-test-error-state', 'not-found');
        assert.dom('[data-test-empty-state-title]').hasText('We couldn’t find that order');
        assert.dom('[data-test-error-id]').doesNotExist();

        await click('[data-test-error-close-tab]');
        assert.deepEqual(closed, ['t1']);

        const realBack = window.history.back;
        let back = 0;
        window.history.back = () => back++;
        try {
            await click('[data-test-error-back]');
        } finally {
            window.history.back = realBack;
        }
        assert.strictEqual(back, 1);
    });

    test('a 404 outside a tab only goes back', async function (assert) {
        withoutService(this.owner, 'workspace');
        this.error = new Error('not found');
        await render(hbs`<Layout::ErrorState @error={{this.error}} />`);

        assert.dom('[data-test-empty-state-title]').hasText('We couldn’t find that page');
        assert.dom('[data-test-error-close-tab]').doesNotExist();
        assert.dom('[data-test-error-back]').exists();
    });

    test('a 503 is maintenance', async function (assert) {
        let retried = 0;
        this.onRetry = () => retried++;
        this.error = { status: 503 };
        await render(hbs`<Layout::ErrorState @error={{this.error}} @onRetry={{this.onRetry}} />`);

        assert.dom('[data-test-error-state]').hasAttribute('data-test-error-state', 'maintenance');
        assert.dom('[data-test-empty-state-title]').hasText('Fleetbase is being upgraded');
        assert.dom('.fb-empty-state').hasClass('is-warn');
        await click('[data-test-error-retry]');
        assert.strictEqual(retried, 1);
    });

    test('any other failure names the module, gives an error id and copies details', async function (assert) {
        let retried = 0;
        this.onRetry = () => retried++;
        this.error = { status: 500, message: 'Server Error' };
        await render(hbs`<Layout::ErrorState @error={{this.error}} @module="Ledger" @onRetry={{this.onRetry}} />`);

        assert.dom('[data-test-error-state]').hasAttribute('data-test-error-state', 'failed');
        assert.dom('[data-test-empty-state-title]').hasText('Ledger couldn’t load');
        assert.dom('.fb-empty-state').hasClass('is-critical');
        assert.dom('[data-test-error-id]').includesText('Error ID err_');

        const clipboard = navigator.clipboard;
        let written;
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => ((written = text), Promise.resolve()) } });
        try {
            await click('[data-test-error-copy]');
            assert.dom('[data-test-error-copy]').hasText('Copied');
            assert.true(written.includes('500'), 'the details carry the status');
            assert.true(written.includes('Server Error'), 'and the message');

            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
            await click('[data-test-error-copy]');
            assert.dom('[data-test-error-copy]').hasText('Copy details', 'a refused copy says nothing was copied');
        } finally {
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
        }

        await click('[data-test-error-retry]');
        assert.strictEqual(retried, 1);
    });

    test('with no error at all it still reads', async function (assert) {
        await render(hbs`<Layout::ErrorState />`);

        assert.dom('[data-test-empty-state-title]').hasText('This page couldn’t load');
    });

    test('the copied details fall back to the error itself, then "Unknown error", and "no status"', async function (assert) {
        const clipboard = navigator.clipboard;
        const written = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text) => (written.push(text), Promise.resolve()) } });
        try {
            this.error = 'socket hang up';
            await render(hbs`<Layout::ErrorState @error={{this.error}} />`);
            await click('[data-test-error-copy]');

            await render(hbs`<Layout::ErrorState />`);
            await click('[data-test-error-copy]');
        } finally {
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
        }

        assert.true(written[0].endsWith('\nsocket hang up'), 'an error without a message is quoted as it is');
        assert.true(written[0].includes('· no status ·'));
        assert.true(written[1].endsWith('\nUnknown error'), 'no error at all');
    });
});
