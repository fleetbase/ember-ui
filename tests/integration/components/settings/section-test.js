import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | settings/section', function (hooks) {
    setupRenderingTest(hooks);

    test('a titled section with a tip, badge, count and actions, its rows in a card', async function (assert) {
        await render(hbs`
            <Settings::Section @title="Distance" @tip="How distances are shown" @badge="Beta" @count={{3}} @class="extra" data-test-section>
                <:actions><button type="button" data-test-action>Add</button></:actions>
                <:default><div data-test-row>Row</div></:default>
            </Settings::Section>
        `);

        assert.dom('[data-test-section]').hasClass('fb-settings-section').hasClass('extra');
        assert.dom('.fb-settings-section-title').hasText('Distance');
        assert.dom('.fb-settings-section-head .fb-settings-tip').hasAttribute('aria-label', 'How distances are shown');
        assert.dom('.fb-settings-section-badge').hasText('Beta');
        assert.dom('.fb-settings-section-count').hasText('3');
        assert.dom('.fb-settings-section-actions [data-test-action]').exists();
        assert.dom('.fb-settings-card [data-test-row]').exists();
    });

    test('a count of zero still shows; no count, tip, badge or actions show nothing', async function (assert) {
        await render(hbs`<Settings::Section @title="Distance" @count={{0}}>Row</Settings::Section>`);
        assert.dom('.fb-settings-section-count').hasText('0');

        await render(hbs`<Settings::Section @title="Distance">Row</Settings::Section>`);
        assert.dom('.fb-settings-section-title').hasText('Distance');
        assert.dom('.fb-settings-section-count').doesNotExist();
        assert.dom('.fb-settings-section-badge').doesNotExist();
        assert.dom('.fb-settings-tip').doesNotExist();
        assert.dom('.fb-settings-section-actions').doesNotExist();
    });

    test('actions alone head it without a title', async function (assert) {
        await render(hbs`<Settings::Section><:actions><button type="button" data-test-action>Add</button></:actions></Settings::Section>`);

        assert.dom('.fb-settings-section-head [data-test-action]').exists();
        assert.dom('.fb-settings-section-title').doesNotExist();
    });

    test('with neither a title nor actions it has no head; @bare drops the card', async function (assert) {
        await render(hbs`<Settings::Section @bare={{true}}><div data-test-row>Row</div></Settings::Section>`);

        assert.dom('.fb-settings-section-head').doesNotExist();
        assert.dom('.fb-settings-card').doesNotExist();
        assert.dom('.fb-settings-section > [data-test-row]').exists();
    });
});
