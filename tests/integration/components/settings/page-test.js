import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | settings/page', function (hooks) {
    setupRenderingTest(hooks);

    test('it is the column of sections, with no head when no title is given', async function (assert) {
        await render(hbs`<Settings::Page data-test-page><p data-test-body>Body</p></Settings::Page>`);

        assert.dom('[data-test-page]').hasClass('fb-settings-page').doesNotHaveClass('is-wide').doesNotHaveClass('is-legacy').hasAttribute('data-settings-page');
        assert.dom('.fb-settings-page-head').doesNotExist();
        assert.dom('.fb-settings-page-column [data-test-body]').hasText('Body');
        assert.dom('[data-skeleton-view="window-settings"]').doesNotExist();
    });

    test('a title heads it, with its actions beside it; @wide and @class style it', async function (assert) {
        await render(hbs`
            <Settings::Page @title="Routing" @wide={{true}} @class="extra">
                <:actions><button type="button" data-test-action>Reset</button></:actions>
                <:default><p data-test-body>Body</p></:default>
            </Settings::Page>
        `);

        assert.dom('.fb-settings-page').hasClass('is-wide').hasClass('extra');
        assert.dom('.fb-settings-page-title').hasText('Routing');
        assert.dom('.fb-settings-page-actions [data-test-action]').exists();
        assert.dom('[data-test-body]').exists();
    });

    test('@legacy marks a page that hosts content not built from sections', async function (assert) {
        await render(hbs`<Settings::Page @legacy={{true}} />`);

        assert.dom('.fb-settings-page').hasClass('is-legacy');
    });

    test('a title without actions has no actions slot', async function (assert) {
        await render(hbs`<Settings::Page @title="Routing" />`);

        assert.dom('.fb-settings-page-title').hasText('Routing');
        assert.dom('.fb-settings-page-actions').doesNotExist();
    });

    test('while loading it draws the settings skeleton, embedded, in place of its body', async function (assert) {
        await render(hbs`<Settings::Page @title="Routing" @isLoading={{true}} @loadingLabel="Loading routing"><p data-test-body>Body</p></Settings::Page>`);

        assert.dom('.fb-settings-page-title').hasText('Routing', 'the title stays');
        assert.dom('[data-skeleton-view="window-settings"]').hasClass('is-embedded');
        assert.dom('.ui-skeleton-sr-only').hasText('Loading routing');
        assert.dom('[data-test-body]').doesNotExist();
        assert.dom('.fb-settings-page-column').doesNotExist();
    });
});
