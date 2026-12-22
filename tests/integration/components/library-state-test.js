import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, settled, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import LazyLibrary from '@fleetbase/ember-ui/utils/lazy-library';

module('Integration | Component | library-state', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.tries = [];
        this.library = new LazyLibrary('The chart', () => new Promise((resolve, reject) => this.tries.push({ resolve, reject })));
        this.fail = async () => {
            const loading = this.library.load();
            this.tries.at(-1).reject(new Error('offline'));
            await loading;
            await settled();
        };
        this.reloads = 0;
        this.onReload = () => (this.reloads += 1);
    });

    test('it shows a spinner until the library is there, then nothing', async function (assert) {
        await render(hbs`<div class="relative"><LibraryState @library={{this.library}} /></div>`);
        assert.dom('[data-test-library-state] .fleetbase-loader').exists();

        const loading = this.library.load();
        this.tries[0].resolve({});
        await loading;
        await settled();

        assert.dom('[data-test-library-state]').doesNotExist();
    });

    test('a failure says what is missing and offers to try again or reload', async function (assert) {
        await render(hbs`<div style="position: relative; width: 500px; height: 300px"><LibraryState @library={{this.library}} @onReload={{this.onReload}} /></div>`);
        await this.fail();

        assert.dom('[role="alert"]').includesText('The chart couldn’t load');

        await click('[data-test-library-reload]');
        assert.strictEqual(this.reloads, 1);

        const retry = click('[data-test-library-retry]');
        await waitUntil(() => this.tries.length === 2);
        this.tries[1].resolve({});
        await retry;

        assert.dom('[data-test-library-state]').doesNotExist();
    });

    test('in a small space it is one button: try again, then reload', async function (assert) {
        await render(hbs`<div style="position: relative; width: 120px; height: 36px"><LibraryState @library={{this.library}} @onReload={{this.onReload}} /></div>`);
        await this.fail();

        assert.dom('[data-test-library-reload]').doesNotExist();
        assert.dom('[data-test-library-retry]').hasText('Try again');

        await this.fail();
        assert.dom('[data-test-library-retry]').hasText('Reload page');
        await click('[data-test-library-retry]');
        assert.strictEqual(this.reloads, 1);
    });

    test('@failureOnly keeps quiet while it loads', async function (assert) {
        await render(hbs`<div class="relative"><LibraryState @library={{this.library}} @failureOnly={{true}} /></div>`);
        assert.dom('[data-test-library-state]').doesNotExist();

        await this.fail();
        assert.dom('[data-test-library-state="failed"]').exists();
    });
});
