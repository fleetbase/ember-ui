import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | empty-state', function (hooks) {
    setupRenderingTest(hooks);

    test('it shows an icon, a title, a description and its actions', async function (assert) {
        await render(hbs`
            <EmptyState @tone="warn" @icon="lock" @title="No access" @description="Ask an admin." class="extra">
                <button type="button" data-test-action>Request access</button>
            </EmptyState>
        `);

        assert.dom('[data-test-empty-state]').hasClass('fb-empty-state').hasClass('is-warn').hasClass('extra').doesNotHaveClass('is-compact');
        assert.dom('.fb-empty-state-icon svg').exists();
        assert.dom('[data-test-empty-state-title]').hasText('No access');
        assert.dom('[data-test-empty-state-description]').hasText('Ask an admin.');
        assert.dom('.fb-empty-state-actions [data-test-action]').exists();
    });

    test('defaults: info tone, inbox icon, no description and no actions', async function (assert) {
        await render(hbs`<EmptyState @title="Nothing yet" @tone="loud" @compact={{true}} />`);

        assert.dom('[data-test-empty-state]').hasClass('is-info').hasClass('is-compact');
        assert.dom('.fb-empty-state-icon svg').hasClass('fa-inbox');
        assert.dom('[data-test-empty-state-description]').doesNotExist();
        assert.dom('.fb-empty-state-actions').doesNotExist();
    });

    test('a description block takes markup', async function (assert) {
        await render(hbs`
            <EmptyState @title="No access" @description="ignored">
                <:description>Your role <strong>Dispatcher</strong> can't see invoices.</:description>
            </EmptyState>
        `);

        assert.dom('[data-test-empty-state-description]').hasText("Your role Dispatcher can't see invoices.");
        assert.dom('[data-test-empty-state-description] strong').hasText('Dispatcher');
        assert.dom('.fb-empty-state-actions').doesNotExist('a description block alone is not an action');
    });
});
