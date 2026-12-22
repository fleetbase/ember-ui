import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, triggerKeyEvent, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

const RELEASE = {
    tag_name: 'v0.9.3',
    published_at: '2026-12-04T10:42:24Z',
    html_url: 'https://gh.test/v0.9.3',
    body: '> v0.9.3 ~ "The new map canvas"\n## Highlights\n- **New workspace tabs.** Keep orders open.\n### Fixed\n- **Date picker format.** Uses the org format.',
};

const respond =
    (body, ok = true) =>
    () =>
        Promise.resolve({ ok, status: ok ? 200 : 403, json: () => Promise.resolve(body) });
const q = (selector) => document.body.querySelector(selector);
const loaded = () => waitUntil(() => q('[data-test-whats-new]') && !q('[data-test-whats-new-loading]'));

module('Integration | Component | layout/whats-new', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.closed = 0;
        this.onClose = () => {
            this.closed++;
            this.set('isOpen', false);
        };
        this.isOpen = true;
    });

    test('it is closed until @isOpen', async function (assert) {
        this.isOpen = false;
        await render(hbs`<Layout::WhatsNew @isOpen={{this.isOpen}} @onClose={{this.onClose}} />`);
        assert.dom('[data-test-whats-new]', document.body).doesNotExist();
    });

    test('it shows the latest release and its highlights', async function (assert) {
        this.fetch = respond([RELEASE]);
        await render(hbs`<Layout::WhatsNew @isOpen={{this.isOpen}} @onClose={{this.onClose}} @fetch={{this.fetch}} />`);
        await loaded();

        assert.dom('[data-test-whats-new]', document.body).hasAttribute('role', 'dialog');
        assert.dom('[data-test-whats-new-kicker]', document.body).hasText("What's new · v0.9.3 · 4 Dec");
        assert.dom('[data-test-whats-new-title]', document.body).hasText('The new map canvas');
        assert.dom('[data-test-whats-new-item]', document.body).exists({ count: 2 });
        assert.dom('[data-test-whats-new-tag]', document.body).hasText('New').hasClass('is-new');
        assert.dom(document.body.querySelectorAll('[data-test-whats-new-tag]')[1]).hasText('Fixed').hasClass('is-fixed');
        assert.dom('[data-test-whats-new-changelog]', document.body).hasAttribute('href', 'https://gh.test/v0.9.3');
        assert.strictEqual(document.activeElement, q('[data-test-whats-new]'), 'the dialog takes focus');

        await click(q('[data-test-whats-new-done]'));
        assert.strictEqual(this.closed, 1, 'Got it closes it');
        assert.dom('[data-test-whats-new]', document.body).doesNotExist();
    });

    test('Esc, × and the backdrop close it', async function (assert) {
        this.fetch = respond([RELEASE]);
        await render(hbs`<Layout::WhatsNew @isOpen={{this.isOpen}} @onClose={{this.onClose}} @fetch={{this.fetch}} />`);
        await loaded();

        await triggerKeyEvent(q('[data-test-whats-new]'), 'keydown', 'Enter');
        assert.strictEqual(this.closed, 0, 'other keys do nothing');
        await triggerKeyEvent(q('[data-test-whats-new]'), 'keydown', 'Escape');
        assert.strictEqual(this.closed, 1);

        this.set('isOpen', true);
        await loaded();
        await click(q('[data-test-whats-new-title]'));
        assert.strictEqual(this.closed, 1, 'a click inside the dialog keeps it open');
        await click(q('[data-test-whats-new-backdrop]'));
        assert.strictEqual(this.closed, 2);

        this.set('isOpen', true);
        await loaded();
        assert.dom('[data-test-whats-new-item]', document.body).exists({ count: 2 }, 'a reopen keeps the loaded release');
        await click(q('[data-test-whats-new-close]'));
        assert.strictEqual(this.closed, 3);
    });

    test('it says when the notes could not be loaded', async function (assert) {
        this.fetch = respond({ message: 'rate limited' }, false);
        await render(hbs`<Layout::WhatsNew @isOpen={{this.isOpen}} @onClose={{this.onClose}} @fetch={{this.fetch}} />`);
        await loaded();

        assert.dom('[data-test-whats-new-error]', document.body).includesText('could not be loaded');
        assert.dom('[data-test-whats-new-kicker]', document.body).hasText("What's new");
        assert.dom('[data-test-whats-new-title]', document.body).hasText("What's new in Fleetbase");
        assert.dom('[data-test-whats-new-changelog]', document.body).hasAttribute('href', 'https://github.com/fleetbase/fleetbase/releases');
    });

    test('with no releases, or a release with no highlights or date, it says so', async function (assert) {
        this.fetch = respond([]);
        await render(hbs`<Layout::WhatsNew @isOpen={{this.isOpen}} @onClose={{this.onClose}} @fetch={{this.fetch}} />`);
        await loaded();
        assert.dom('[data-test-whats-new-error]', document.body).hasText('There are no releases yet.');

        this.fetch2 = respond({ not: 'a list' });
        await render(hbs`<Layout::WhatsNew @isOpen={{true}} @fetch={{this.fetch2}} />`);
        await loaded();
        assert.dom('[data-test-whats-new-error]', document.body).hasText('There are no releases yet.');

        this.fetch3 = respond([{ tag_name: 'v1', published_at: 'not a date', body: '' }]);
        await render(hbs`<Layout::WhatsNew @isOpen={{true}} @fetch={{this.fetch3}} />`);
        await loaded();
        assert.dom('[data-test-whats-new-kicker]', document.body).hasText("What's new · v1");
        assert.dom('[data-test-whats-new-error]', document.body).includesText('no highlights');
        await click(q('[data-test-whats-new-done]'));
        assert.dom('[data-test-whats-new]', document.body).exists('without @onClose it stays open');
    });

    test('it uses window.fetch by default', async function (assert) {
        const realFetch = window.fetch;
        let url;
        window.fetch = (requested) => {
            url = requested;
            return respond([RELEASE])();
        };
        try {
            await render(hbs`<Layout::WhatsNew @isOpen={{true}} />`);
            await loaded();
            assert.true(url.startsWith('https://api.github.com/repos/fleetbase/fleetbase/releases'));
            assert.dom('[data-test-whats-new-item]', document.body).exists({ count: 2 });
        } finally {
            window.fetch = realFetch;
        }
    });
});
