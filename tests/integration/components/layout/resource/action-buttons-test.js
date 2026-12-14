import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';

const TRIGGER = '.ember-basic-dropdown-trigger';
const TEMPLATE = hbs`<Layout::Resource::ActionButtons @buttons={{this.buttons}} />`;

// One mutable flag: the components hold the injected instance, so tests change the flag
// rather than re-registering the service.
const permissions = { permitted: true };

class AbilitiesStub extends Service {
    can() {
        return permissions.permitted;
    }
    cannot() {
        return !permissions.permitted;
    }
}

module('Integration | Component | layout/resource/action-buttons', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        permissions.permitted = true;
        this.owner.unregister('service:abilities');
        this.owner.register('service:abilities', AbilitiesStub);
    });

    module('dropdown buttons', function () {
        test('a forbidden permission disables the dropdown', async function (assert) {
            permissions.permitted = false;
            this.set('buttons', [{ text: 'Bulk', permission: 'fleet-ops delete order', items: [{ text: 'Delete' }] }]);

            await render(TEMPLATE);

            assert.dom(`${TRIGGER} button`).isDisabled('the dropdown trigger is disabled');
            await click(TRIGGER);
            assert.strictEqual(find('.next-dd-menu'), null, 'the menu cannot be opened');
        });

        test('a granted permission leaves the dropdown usable', async function (assert) {
            this.set('buttons', [{ text: 'Bulk', permission: 'fleet-ops delete order', items: [{ text: 'Delete' }] }]);

            await render(TEMPLATE);
            await click(TRIGGER);

            assert.dom('.next-dd-menu .next-dd-item').hasText('Delete');
        });

        test('iconPrefix sets the trigger icon prefix, as it does for a plain button', async function (assert) {
            // Only `fab` has the github icon in the dummy app, so it renders only if the prefix arrives.
            this.set('buttons', [{ text: 'Repo', icon: 'github', iconPrefix: 'fab', items: [{ text: 'Open' }] }]);

            await render(TEMPLATE);

            assert.dom(`${TRIGGER} svg.fa-github`).hasAttribute('data-prefix', 'fab');
        });

        test('the older prefix key still sets the icon prefix', async function (assert) {
            this.set('buttons', [{ text: 'Repo', icon: 'github', prefix: 'fab', items: [{ text: 'Open' }] }]);

            await render(TEMPLATE);

            assert.dom(`${TRIGGER} svg.fa-github`).hasAttribute('data-prefix', 'fab');
        });

        test('iconPrefix wins over prefix when both are given', async function (assert) {
            this.set('buttons', [{ text: 'Go', icon: 'github', iconPrefix: 'fab', prefix: 'fas', items: [{ text: 'Open' }] }]);

            await render(TEMPLATE);

            assert.dom(`${TRIGGER} svg.fa-github`).hasAttribute('data-prefix', 'fab');
        });
    });
});
