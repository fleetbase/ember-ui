import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | layout/org-tile', function (hooks) {
    setupRenderingTest(hooks);

    test('it shows the initials in a tone the name picks, the same each time', async function (assert) {
        await render(hbs`<Layout::OrgTile @name="Acme Logistics" @isLarge={{true}} />`);
        assert.dom('.fb-org-tile').hasText('AL').hasClass('is-large');
        const tone = [...document.querySelector('.fb-org-tile').classList].find((name) => name.startsWith('is-tone-'));
        assert.ok(tone, 'a tone');

        await render(hbs`<Layout::OrgTile @name="Acme Logistics" />`);
        assert.dom('.fb-org-tile').hasClass(tone);
    });

    test('an organization still without a name has a blank tile in the first tone', async function (assert) {
        await render(hbs`<Layout::OrgTile />`);
        assert.dom('.fb-org-tile').hasText('').hasClass('is-tone-1');
    });
});
