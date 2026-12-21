import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

const button = (text) => findAll('.fb-org-invitation button').find((element) => element.textContent.trim() === text);

module('Integration | Component | layout/org-invitation', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.answers = [];
        this.join = (invitation) => this.answers.push(['join', invitation.id]);
        this.decline = (invitation) => this.answers.push(['decline', invitation.id]);
        this.invitation = { id: 'inv-1', organization: { id: 'org-1', name: 'Acme Logistics' }, role: 'Dispatcher', invited_by: 'Mia Tan' };
    });

    test('it says who invited the person, and as what', async function (assert) {
        await render(hbs`<Layout::OrgInvitation @invitation={{this.invitation}} class="is-boxed" />`);

        assert.dom('.fb-org-invitation').hasClass('is-boxed').hasAttribute('data-org-invitation', 'inv-1');
        assert.dom('.fb-org-invitation .fb-org-tile').hasText('AL').hasAttribute('aria-hidden', 'true');
        assert.dom('.fb-org-invitation strong').hasText('Acme Logistics');
        assert.dom('.fb-org-invitation strong + span').hasText('Dispatcher, invited by Mia Tan');
    });

    test('it says what it knows', async function (assert) {
        await render(hbs`<Layout::OrgInvitation @invitation={{this.invitation}} />`);

        this.set('invitation', { ...this.invitation, role: null });
        assert.dom('.fb-org-invitation strong + span').hasText('Invited by Mia Tan');

        this.set('invitation', { ...this.invitation, role: 'Driver', invited_by: null });
        assert.dom('.fb-org-invitation strong + span').hasText('Driver');

        this.set('invitation', { ...this.invitation, role: null });
        assert.dom('.fb-org-invitation strong + span').doesNotExist();
    });

    test('joining and declining pass the invitation on', async function (assert) {
        await render(hbs`<Layout::OrgInvitation @invitation={{this.invitation}} @onJoin={{this.join}} @onDecline={{this.decline}} />`);

        await click(button('Join'));
        await click(button('Decline'));

        assert.deepEqual(this.answers, [
            ['join', 'inv-1'],
            ['decline', 'inv-1'],
        ]);
    });

    test('compact: the inviter only, and a cross to decline', async function (assert) {
        await render(hbs`<Layout::OrgInvitation @invitation={{this.invitation}} @isCompact={{true}} @onJoin={{this.join}} @onDecline={{this.decline}} />`);

        assert.dom('.fb-org-invitation strong + span').hasText('From Mia Tan');
        assert.notOk(button('Decline'), 'no Decline in words');
        assert.dom('.fb-org-invitation-decline').hasAttribute('aria-label', 'Decline the invitation from Acme Logistics');

        await click('.fb-org-invitation-decline');
        await click(button('Join'));
        assert.deepEqual(this.answers, [
            ['decline', 'inv-1'],
            ['join', 'inv-1'],
        ]);

        this.set('invitation', { ...this.invitation, invited_by: null });
        assert.dom('.fb-org-invitation strong + span').doesNotExist();
    });

    test('while one is being answered, neither can be chosen', async function (assert) {
        this.isBusy = 'inv-1';
        await render(hbs`
            <Layout::OrgInvitation @invitation={{this.invitation}} @isBusy={{this.isBusy}} />
            <Layout::OrgInvitation @invitation={{this.invitation}} @isBusy={{this.isBusy}} @isCompact={{true}} />
        `);

        assert.dom('.fb-org-invitation button').exists({ count: 4 });
        assert.dom('.fb-org-invitation button:disabled').exists({ count: 4 });
    });

    test('without handlers the buttons do nothing', async function (assert) {
        await render(hbs`
            <Layout::OrgInvitation @invitation={{this.invitation}} />
            <Layout::OrgInvitation @invitation={{this.invitation}} @isCompact={{true}} />
        `);

        for (const element of findAll('.fb-org-invitation button')) {
            await click(element);
        }

        assert.dom('.fb-org-invitation').exists({ count: 2 });
    });
});
