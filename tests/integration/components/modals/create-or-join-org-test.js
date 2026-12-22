import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, findAll, select, triggerEvent, triggerKeyEvent, waitUntil } from '@ember/test-helpers';
import intlTelInput from 'intl-tel-input';
import { hbs } from 'ember-cli-htmlbars';
import { selectChoose } from 'ember-power-select/test-support';
import { countryTimezones, timezoneCity } from '@fleetbase/ember-ui/components/modals/create-or-join-org';

const ARRIVAL_KEY = 'fb-organization-opened';

const COUNTRIES = [
    { name: 'Australia', cca2: 'AU', emoji: '🇦🇺' },
    { name: 'Singapore', cca2: 'SG', emoji: '🇸🇬' },
    { name: 'United States', cca2: 'US', emoji: '🇺🇸' },
];

const ACME = { id: 'inv-1', organization: { id: 'org-1', name: 'Acme' }, role: 'Dispatcher', invited_by: 'Mia Tan' };
const GLOBEX = { id: 'inv-2', organization: { id: 'org-2', name: 'Globex' } };

const CODE_FORM = 'form[aria-label="Join with a code"]';
const CREATE_FORM = 'form[aria-label="Create an organization"]';
const CODE = `${CODE_FORM} input`;
const NAME = `${CREATE_FORM} input[placeholder="Northway Couriers"]`;
const COUNTRY = '.ember-power-select-trigger[aria-label="Country"]';
const CURRENCY = `${CREATE_FORM} .ember-power-select-trigger:not([aria-label="Country"])`;

const button = (text) => findAll('.fb-add-org button').find((element) => element.textContent.trim() === text);

module('Integration | Component | modals/create-or-join-org', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        window.sessionStorage.removeItem(ARRIVAL_KEY);

        this.answers = { 'auth/invitations': [], 'lookup/countries': COUNTRIES, 'lookup/country/SG': { currency: 'SGD' } };
        this.requests = [];
        const answer = (method) => (path, body) => {
            this.requests.push([method, path, body]);
            const response = this.answers[path];
            // A failure may be an Error or only its text.
            return response?.failsWith ? Promise.reject(response.failsWith) : Promise.resolve(response ?? {});
        };
        const fetch = this.owner.lookup('service:fetch');
        fetch.get = answer('get');
        fetch.post = answer('post');
        fetch.delete = answer('delete');
        this.sent = (method) => this.requests.filter(([sent]) => sent === method);

        this.organizations = this.owner.lookup('service:organizations');
        this.reloads = 0;
        this.organizations.reload = () => this.reloads++;

        this.notifications = this.owner.lookup('service:notifications');
        this.notices = () => this.notifications.calls.map(({ method, args }) => [method, args[0]]);

        this.owner.lookup('service:current-user').organizations = [{ id: 'test-company-1', name: 'Test Company', country: 'US', currency: 'USD', timezone: 'America/New_York' }];

        this.closed = 0;
        this.onDecline = () => this.closed++;
        this.options = {};
    });

    hooks.afterEach(function () {
        window.sessionStorage.removeItem(ARRIVAL_KEY);
    });

    const TEMPLATE = hbs`<Modals::CreateOrJoinOrg @options={{this.options}} @onDecline={{this.onDecline}} />`;

    module('choosing', function () {
        test('with no invitation, it offers creating one and joining with a code', async function (assert) {
            await render(TEMPLATE);

            assert.dom('[data-add-org="choose"]').exists();
            assert.dom('.fb-add-org .flb--modal-title').hasText('Add an organization');
            assert.dom('.fb-add-org-back').doesNotExist('there is nothing to go back to');
            assert.dom('.fb-org-invitation').doesNotExist();
            assert.dom('.fb-add-org').doesNotContainText('Waiting for you');
            assert.dom('[data-add-org-option]').exists({ count: 2 });

            await click('[data-add-org-option="create"]');
            assert.dom(CREATE_FORM).exists();
            assert.dom('.fb-add-org .flb--modal-title').hasText('Create an organization');

            await click('.fb-add-org-back');
            await click('[data-add-org-option="code"]');
            assert.dom(CODE_FORM).exists();
            assert.dom('.fb-add-org .flb--modal-title').hasText('Join with a code');

            await click('.fb-add-org-back');
            assert.dom('[data-add-org="choose"]').exists();
        });

        test('it opens at the step asked for, and at the first for one it does not know', async function (assert) {
            this.options = { step: 'code' };
            await render(TEMPLATE);
            assert.dom('[data-add-org="code"]').exists();

            this.set('options', { step: 'create' });
            await render(hbs`<Modals::CreateOrJoinOrg @options={{this.options}} />`);
            assert.dom('[data-add-org="create"]').exists();

            this.set('options', { step: 'other' });
            await render(TEMPLATE);
            assert.dom('[data-add-org="choose"]').exists();
        });

        test('it lists the invitations waiting, asked for anew', async function (assert) {
            this.answers['auth/invitations'] = { data: [ACME, GLOBEX] };
            this.organizations.loadedAt = Date.now();
            await render(TEMPLATE);

            assert.dom('.fb-add-org').containsText('Waiting for you');
            assert.dom('.fb-org-invitation.is-boxed').exists({ count: 2 });
            assert.dom('[data-org-invitation="inv-1"]').containsText('Dispatcher, invited by Mia Tan');
        });

        test('joining one opens it, and the dialog stays busy until the page has left', async function (assert) {
            this.answers['auth/invitations'] = [ACME];
            await render(TEMPLATE);
            await click(button('Join'));

            assert.deepEqual(this.sent('post'), [['post', 'auth/join-organization', { next: 'org-1' }]]);
            assert.strictEqual(this.reloads, 1);
            assert.dom(button('Join')).isDisabled();
            assert.dom('[data-add-org-option="create"]').isDisabled();
        });

        test('while it joins it cannot be closed', async function (assert) {
            this.answers['auth/invitations'] = [ACME];
            await render(TEMPLATE);
            await click(button('Join'));
            await click('.fb-add-org .flb--modal-header .close');

            assert.strictEqual(this.closed, 0);
            assert.dom('.fb-add-org').exists();
        });

        test('one that could not be joined is reported, and can be tried again', async function (assert) {
            const error = new Error('expired');
            this.answers['auth/invitations'] = [ACME];
            this.answers['auth/join-organization'] = { failsWith: error };
            await render(TEMPLATE);
            await click(button('Join'));

            assert.deepEqual(this.notices(), [['serverError', error]]);
            assert.strictEqual(this.reloads, 0);
            assert.dom(button('Join')).isNotDisabled();
        });

        test('declining one takes it off the list', async function (assert) {
            this.answers['auth/invitations'] = [ACME];
            await render(TEMPLATE);
            await click(button('Decline'));

            assert.strictEqual(this.sent('delete')[0][1], 'auth/invitations/inv-1');
            assert.dom('.fb-org-invitation').doesNotExist();
            assert.dom('[data-add-org="choose"]').exists('the dialog stays');
            assert.deepEqual(this.notices(), [['success', 'Invitation from Acme declined']]);
        });

        test('one that could not be declined is reported and stays', async function (assert) {
            const error = new Error('nope');
            this.answers['auth/invitations'] = [ACME];
            this.answers['auth/invitations/inv-1'] = { failsWith: error };
            await render(TEMPLATE);
            await click(button('Decline'));

            assert.deepEqual(this.notices(), [['serverError', error]]);
            assert.dom('.fb-org-invitation').exists();
        });

        test('its close button closes it', async function (assert) {
            await render(TEMPLATE);
            await click('.fb-add-org .flb--modal-header .close');

            assert.strictEqual(this.closed, 1);
        });
    });

    module('joining with a code', function (hooks) {
        hooks.beforeEach(function () {
            this.options = { step: 'code' };
            this.answers['auth/invitations/find'] = { data: ACME };
        });

        test('a code leads to a last look at the organization, then joins it', async function (assert) {
            await render(TEMPLATE);
            assert.dom('.fb-add-org-hint').hasText('From the invitation email. Not case sensitive.');

            await fillIn(CODE, ' al7-q2k ');
            await triggerEvent(CODE_FORM, 'submit');

            assert.deepEqual(this.sent('post'), [['post', 'auth/invitations/find', { code: 'al7-q2k' }]]);
            assert.dom('[data-add-org="confirm"]').exists();
            assert.dom('.fb-add-org .flb--modal-title').hasText('Join Acme?');
            assert.dom('.fb-add-org-who').containsText('Mia Tan invited you');
            assert.dom('.fb-add-org-who .fb-org-tile').hasClass('is-large');
            assert.dom('.fb-add-org-who .fb-chip').hasText('Dispatcher');
            assert.dom('.fb-add-org-points').containsText('You keep Test Company');

            await click(button('Join'));
            assert.deepEqual(this.sent('post').at(-1), ['post', 'auth/join-organization', { next: 'org-1' }]);
            assert.strictEqual(this.reloads, 1);
            assert.dom('.fb-add-org .flb--modal-footer').containsText('Joining');
            assert.dom(button('Not now')).isDisabled();
            assert.dom('.fb-add-org-back').isDisabled();
        });

        test('an invitation that names neither inviter nor role', async function (assert) {
            this.answers['auth/invitations/find'] = GLOBEX;
            await render(TEMPLATE);
            await fillIn(CODE, 'GLX-1');
            await triggerEvent(CODE_FORM, 'submit');

            assert.dom('.fb-add-org-who').doesNotContainText('invited you');
            assert.dom('.fb-add-org-who .fb-chip').doesNotExist();
        });

        test('Back returns to the code; Not now closes', async function (assert) {
            await render(TEMPLATE);
            await fillIn(CODE, 'AL7-Q2K');
            await triggerEvent(CODE_FORM, 'submit');

            await click('.fb-add-org-back');
            assert.dom(CODE).hasValue('AL7-Q2K', 'the code is kept');

            await triggerEvent(CODE_FORM, 'submit');
            await click(button('Not now'));
            assert.strictEqual(this.closed, 1);
        });

        test('a code is needed', async function (assert) {
            await render(TEMPLATE);
            await fillIn(CODE, '   ');
            await triggerEvent(CODE_FORM, 'submit');

            assert.dom('.fb-add-org-error').hasText('Enter the code from the email.').hasAttribute('role', 'alert');
            assert.dom(CODE).hasAttribute('aria-invalid', 'true');
            assert.deepEqual(this.sent('post'), [], 'nothing is asked');
        });

        test('a refused code says why, until it is changed', async function (assert) {
            this.answers['auth/invitations/find'] = { failsWith: new Error('This code has expired.') };
            await render(TEMPLATE);
            await fillIn(CODE, 'OLD-1');
            await triggerEvent(CODE_FORM, 'submit');

            assert.dom('.fb-add-org-error').hasText('This code has expired.');
            assert.dom('.fb-add-org-hint').hasText('Ask the person who invited you to send a new one.');

            await fillIn(CODE, 'OLD-2');
            assert.dom('.fb-add-org-error').doesNotExist();
            assert.dom(CODE).doesNotHaveAttribute('aria-invalid');
        });

        test('a refusal as text, as a list, and without a word', async function (assert) {
            await render(TEMPLATE);
            await fillIn(CODE, 'OLD-1');

            for (const [failsWith, text] of [
                ['Used already.', 'Used already.'],
                [{ errors: ['Sent to someone else.'] }, 'Sent to someone else.'],
                [new Error(''), 'This code was not found.'],
            ]) {
                this.answers['auth/invitations/find'] = { failsWith };
                await triggerEvent(CODE_FORM, 'submit');
                assert.dom('.fb-add-org-error').hasText(text);
            }
        });

        test('going back drops the error', async function (assert) {
            await render(TEMPLATE);
            await triggerEvent(CODE_FORM, 'submit');
            assert.dom('.fb-add-org-error').exists();

            await click('.fb-add-org-back');
            await click('[data-add-org-option="create"]');
            assert.dom('.fb-add-org-error').doesNotExist();
        });
    });

    module('creating', function (hooks) {
        hooks.beforeEach(function () {
            this.options = { step: 'create' };
        });

        test('a name is enough: the rest comes from the open organization', async function (assert) {
            await render(TEMPLATE);
            assert.dom(COUNTRY).containsText('United States');
            assert.dom('.fb-add-org-hint').hasText('Sets USD and New York time.');
            assert.dom('.fb-add-org-note').hasText('You will be its administrator.');

            await fillIn(NAME, ' Northway Couriers ');
            await triggerEvent(CREATE_FORM, 'submit');

            assert.deepEqual(this.sent('post'), [
                ['post', 'auth/create-organization', { name: 'Northway Couriers', country: 'US', currency: 'USD', timezone: 'America/New_York', phone: null, description: null }],
            ]);
            assert.strictEqual(this.reloads, 1);
            assert.strictEqual(window.sessionStorage.getItem(ARRIVAL_KEY), 'Northway Couriers');
            assert.dom('.fb-add-org .flb--modal-footer').containsText('Creating');
            assert.dom(button('Cancel')).isDisabled();
        });

        test('it needs a name', async function (assert) {
            await render(TEMPLATE);
            await fillIn(NAME, '  ');
            await triggerEvent(CREATE_FORM, 'submit');

            assert.dom('.fb-add-org-error').hasText('Give it a name.');
            assert.deepEqual(this.sent('post'), []);

            await fillIn(NAME, 'N');
            assert.dom('.fb-add-org-error').doesNotExist();
        });

        test('one that could not be created says why, and can be sent again', async function (assert) {
            this.answers['auth/create-organization'] = { failsWith: new Error('The name is taken.') };
            await render(TEMPLATE);
            await fillIn(NAME, 'Acme');
            await triggerEvent(CREATE_FORM, 'submit');

            assert.dom('.fb-add-org-error').hasText('The name is taken.');
            assert.strictEqual(this.reloads, 0);

            this.answers['auth/create-organization'] = { failsWith: {} };
            await triggerEvent(CREATE_FORM, 'submit');
            assert.dom('.fb-add-org-error').hasText('The organization could not be created.');
        });

        test('More details: currency, time zone, phone and description', async function (assert) {
            await render(TEMPLATE);
            assert.dom('.fb-add-org').doesNotHaveClass('is-wide');
            assert.dom(CURRENCY).doesNotExist();

            await click('.fb-add-org-more');
            assert.dom('.fb-add-org').hasClass('is-wide');
            assert.dom('.fb-add-org-more').doesNotExist();
            assert.dom(CURRENCY).containsText('USD');
            assert.dom(`${CREATE_FORM} select`).hasValue('America/New_York');
            assert.dom(`${CREATE_FORM} input[type="tel"]`).hasAttribute('aria-label', 'Phone number');

            await selectChoose(CURRENCY, 'EUR');
            await select(`${CREATE_FORM} select`, 'Europe/Paris');
            await fillIn(`${CREATE_FORM} input[placeholder="What it does"]`, ' Same-day couriers ');
            await fillIn(NAME, 'Northway');
            assert.dom('.fb-add-org-hint').hasText('Sets EUR and Paris time.');
            await triggerEvent(CREATE_FORM, 'submit');

            const [, , body] = this.sent('post')[0];
            assert.strictEqual(body.currency, 'EUR');
            assert.strictEqual(body.timezone, 'Europe/Paris');
            assert.strictEqual(body.description, 'Same-day couriers');
        });

        test('choosing a country sets its currency and time zone', async function (assert) {
            await render(TEMPLATE);
            await click('.fb-add-org-more');
            await selectChoose(COUNTRY, 'Singapore');

            assert.dom('.fb-add-org-hint').hasText('Sets SGD and Singapore time.');
            assert.dom(CURRENCY).containsText('SGD', 'the currency select follows');
            assert.dom(`${CREATE_FORM} select`).hasValue('Asia/Singapore');
        });

        test('a country whose currency cannot be looked up keeps the one there', async function (assert) {
            this.answers['lookup/country/SG'] = { failsWith: new Error('offline') };
            await render(TEMPLATE);
            await selectChoose(COUNTRY, 'Singapore');

            assert.dom('.fb-add-org-hint').hasText('Sets USD and Singapore time.');
        });

        test('a country with several time zones, none of them this browser’s, asks for one', async function (assert) {
            const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
            const country = COUNTRIES.find(({ cca2 }) => cca2 !== 'SG' && !countryTimezones(cca2).includes(own));
            await render(TEMPLATE);
            await fillIn(NAME, 'Northway');
            await selectChoose(COUNTRY, country.name);

            assert.dom('.fb-add-org').hasClass('is-wide', 'the details open').containsText('This country has several.');

            await triggerEvent(CREATE_FORM, 'submit');
            assert.dom('.fb-add-org-error').hasText('Choose its time zone.');
            assert.deepEqual(this.sent('post'), []);

            await select(`${CREATE_FORM} select`, 'Europe/Paris');
            assert.dom('.fb-add-org-error').doesNotExist();
            await triggerEvent(CREATE_FORM, 'submit');
            assert.strictEqual(this.sent('post')[0][2].timezone, 'Europe/Paris');
            assert.strictEqual(this.sent('post')[0][2].country, country.cca2);
        });

        test('with no organization open it starts from the person and this browser', async function (assert) {
            const currentUser = this.owner.lookup('service:current-user');
            currentUser.organizations = undefined;
            currentUser.country = 'SG';
            const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
            await render(hbs`<Modals::CreateOrJoinOrg @onDecline={{this.onDecline}} />`);

            assert.dom('[data-add-org="choose"]').exists('no options, the first step');
            assert.true(
                this.sent('get').some(([, path]) => path === 'lookup/country/SG'),
                'the currency is looked up for the person’s country'
            );
            await click('[data-add-org-option="create"]');
            assert.dom('.fb-add-org-hint').hasText(`Sets SGD and ${timezoneCity(own)} time.`);
        });

        test('with no country at all nothing is said about one, and a time zone the list lacks is kept', async function (assert) {
            const currentUser = this.owner.lookup('service:current-user');
            currentUser.organizations = [{ id: 'test-company-1', name: 'Test Company', timezone: 'Mars/Olympus' }];
            currentUser.country = undefined;
            await render(TEMPLATE);

            assert.dom('.fb-add-org-hint').doesNotExist();
            await click('.fb-add-org-more');
            assert.dom(`${CREATE_FORM} select`).hasValue('Mars/Olympus');
            assert.dom(`${CREATE_FORM} select option`).hasText('Mars/Olympus', 'first, ahead of those the browser knows');
            assert.false(
                this.sent('get').some(([, path]) => path.startsWith('lookup/country/')),
                'no country, no currency to look up'
            );

            await fillIn(`${CREATE_FORM} input[type="tel"]`, '+6581234567');
            // The phone field reports on keyup, once intl-tel-input has fetched its utils.
            await waitUntil(() => intlTelInput.utils, { timeout: 5000 });
            await triggerKeyEvent(`${CREATE_FORM} input[type="tel"]`, 'keyup', '7');
            await fillIn(NAME, 'Northway');
            await triggerEvent(CREATE_FORM, 'submit');
            const [, , body] = this.sent('post')[0];
            assert.strictEqual(body.country, null);
            assert.strictEqual(body.currency, null);
            assert.strictEqual(body.phone, '+6581234567', 'the phone typed under More details is sent');
        });

        test('a country without a time zone the browser knows, or a currency, says nothing of them', async function (assert) {
            this.owner.lookup('service:current-user').organizations = [];
            this.answers['lookup/countries'] = [...COUNTRIES, { name: 'Nowhere', cca2: 'XX', emoji: '' }];
            const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
            await render(TEMPLATE);

            await selectChoose(COUNTRY, 'Nowhere');
            assert.dom('.fb-add-org-hint').hasText(`Sets ${timezoneCity(own)} time.`, 'the time zone it had stays');

            const several = COUNTRIES.find(({ cca2 }) => cca2 !== 'SG' && !countryTimezones(cca2).includes(own));
            await selectChoose(COUNTRY, several.name);
            assert.deepEqual(
                findAll('.fb-add-org-hint').map((hint) => hint.textContent.trim()),
                ['This country has several.'],
                'neither a currency nor a time zone is settled yet, so the country says nothing'
            );
        });

        test('a country with several time zones takes this browser’s when it is one of them', async function (assert) {
            const resolvedOptions = Intl.DateTimeFormat.prototype.resolvedOptions;
            Intl.DateTimeFormat.prototype.resolvedOptions = function () {
                return { ...resolvedOptions.call(this), timeZone: 'America/Chicago' };
            };
            try {
                await render(TEMPLATE);
                await click('.fb-add-org-more');
                await selectChoose(COUNTRY, 'Australia');
                await selectChoose(COUNTRY, 'United States');

                assert.dom(`${CREATE_FORM} select`).hasValue('America/Chicago');
                assert.dom('.fb-add-org').doesNotContainText('This country has several.');
            } finally {
                Intl.DateTimeFormat.prototype.resolvedOptions = resolvedOptions;
            }
        });

        test('Cancel closes it', async function (assert) {
            await render(TEMPLATE);
            await click(button('Cancel'));

            assert.strictEqual(this.closed, 1);
        });
    });

    test('countryTimezones in a browser with only the older timeZones, or neither', function (assert) {
        const proto = Intl.Locale.prototype;
        const saved = ['getTimeZones', 'timeZones'].map((name) => [name, Object.getOwnPropertyDescriptor(proto, name)]);
        try {
            Object.defineProperty(proto, 'getTimeZones', { value: undefined, configurable: true, writable: true });
            Object.defineProperty(proto, 'timeZones', { get: () => ['Asia/Singapore'], configurable: true });
            assert.deepEqual(countryTimezones('SG'), ['Asia/Singapore']);

            Object.defineProperty(proto, 'timeZones', { get: () => undefined, configurable: true });
            assert.deepEqual(countryTimezones('SG'), []);
        } finally {
            for (const [name, descriptor] of saved) {
                if (descriptor) {
                    Object.defineProperty(proto, name, descriptor);
                } else {
                    delete proto[name];
                }
            }
        }
        assert.deepEqual(countryTimezones('SG'), ['Asia/Singapore'], 'restored');
    });

    test('countryTimezones and timezoneCity', function (assert) {
        assert.deepEqual(countryTimezones('SG'), ['Asia/Singapore']);
        assert.true(countryTimezones('US').length > 1);
        assert.deepEqual(countryTimezones('not a country'), []);

        assert.strictEqual(timezoneCity('America/New_York'), 'New York');
        assert.strictEqual(timezoneCity('UTC'), 'UTC');
        assert.strictEqual(timezoneCity(null), '');
    });
});
