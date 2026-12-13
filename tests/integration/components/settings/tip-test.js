import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | settings/tip', function (hooks) {
    setupRenderingTest(hooks);

    test('an ⓘ named by its text, focusable for its tooltip', async function (assert) {
        await render(hbs`<Settings::Tip @text="Before a stop is late" @placement="right" data-test-tip />`);

        assert.dom('[data-test-tip]').hasClass('fb-settings-tip').hasAttribute('role', 'img').hasAttribute('tabindex', '0').hasAttribute('aria-label', 'Before a stop is late');
        assert.dom('[data-test-tip] svg').hasAttribute('aria-hidden', 'true');

        await render(hbs`<Settings::Tip @text="Above by default" data-test-tip />`);
        assert.dom('[data-test-tip]').hasAttribute('aria-label', 'Above by default');
    });
});
