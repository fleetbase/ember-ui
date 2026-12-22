import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';
import { settled } from '@ember/test-helpers';

const ARRIVAL_KEY = 'fb-organization-opened';

const ACME = { id: 'inv-1', organization: { id: 'org-1', name: 'Acme' }, role: 'Dispatcher', invited_by: 'Mia' };
const GLOBEX = { id: 'inv-2', organization: { id: 'org-2', name: 'Globex' } };

module('Unit | Service | organizations', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        window.sessionStorage.removeItem(ARRIVAL_KEY);

        this.requests = [];
        this.answers = {};
        const answer = (method) => (path, body) => {
            this.requests.push([method, path, body]);
            const response = this.answers[path];
            return response instanceof Error ? Promise.reject(response) : Promise.resolve(response);
        };
        const fetch = this.owner.lookup('service:fetch');
        fetch.get = answer('get');
        fetch.post = answer('post');
        fetch.delete = answer('delete');
        fetch.flushRequestCache = (path) => this.requests.push(['flush', path]);
        this.fetch = fetch;

        this.notifications = this.owner.lookup('service:notifications');
        this.organizations = this.owner.lookup('service:organizations');

        // The real one leaves the page.
        this.reloads = 0;
        this.organizations.reload = () => this.reloads++;
    });

    hooks.afterEach(function () {
        window.sessionStorage.removeItem(ARRIVAL_KEY);
    });

    module('invitations', function () {
        test('it starts with none, and answers none', function (assert) {
            assert.deepEqual(this.organizations.invitations, []);
            assert.strictEqual(this.organizations.answering, null);
        });

        test('they are loaded, in a data envelope or as they are', async function (assert) {
            this.answers['auth/invitations'] = { data: [ACME] };
            assert.deepEqual(await this.organizations.loadInvitations(), [ACME]);
            assert.deepEqual(this.organizations.invitations, [ACME]);

            this.answers['auth/invitations'] = [GLOBEX];
            assert.deepEqual(await this.organizations.loadInvitations({ fresh: true }), [GLOBEX]);
        });

        test('a new list is used again, unless a fresh one is asked for', async function (assert) {
            this.answers['auth/invitations'] = [ACME];
            await this.organizations.loadInvitations();
            assert.deepEqual(await this.organizations.loadInvitations(), [ACME]);
            assert.strictEqual(this.requests.length, 1, 'asked once');

            await this.organizations.loadInvitations({ fresh: true });
            assert.strictEqual(this.requests.length, 2, 'asked again');
        });

        test('an old list is asked for again', async function (assert) {
            await this.organizations.loadInvitations();
            this.organizations.loadedAt = Date.now() - 61 * 1000;
            await this.organizations.loadInvitations();

            assert.strictEqual(this.requests.length, 2);
        });

        test('a server without invitations has none, and nothing is reported', async function (assert) {
            this.organizations.invitations = [ACME];
            this.answers['auth/invitations'] = new Error('Not found');
            assert.deepEqual(await this.organizations.loadInvitations(), []);

            this.answers['auth/invitations'] = { status: 'ok' };
            assert.deepEqual(await this.organizations.loadInvitations({ fresh: true }), [], 'an answer that is not a list is none');
            assert.deepEqual(this.notifications.calls, []);
        });

        test('one is found by its code, without the spaces around it', async function (assert) {
            this.answers['auth/invitations/find'] = { data: ACME };

            assert.deepEqual(await this.organizations.findInvitation('  AL7-Q2K '), ACME);
            assert.deepEqual(this.requests, [['post', 'auth/invitations/find', { code: 'AL7-Q2K' }]]);
        });

        test('a code that stands for none rejects', async function (assert) {
            this.answers['auth/invitations/find'] = new Error('No such code');

            await assert.rejects(this.organizations.findInvitation('NOPE'), /No such code/);
        });

        test('declining takes it off the list', async function (assert) {
            this.organizations.invitations = [ACME, GLOBEX];

            const declining = this.organizations.decline(ACME);
            assert.strictEqual(this.organizations.answering, 'inv-1', 'it is being answered');
            await declining;

            assert.strictEqual(this.requests[0][0], 'delete');
            assert.strictEqual(this.requests[0][1], 'auth/invitations/inv-1');
            assert.deepEqual(this.organizations.invitations, [GLOBEX]);
            assert.strictEqual(this.organizations.answering, null);
        });

        test('one that could not be declined stays', async function (assert) {
            this.organizations.invitations = [ACME];
            this.answers['auth/invitations/inv-1'] = new Error('nope');

            await assert.rejects(this.organizations.decline(ACME), /nope/);

            assert.deepEqual(this.organizations.invitations, [ACME]);
            assert.strictEqual(this.organizations.answering, null);
        });
    });

    module('going to another organization', function () {
        test('joining opens it', async function (assert) {
            await this.organizations.join(ACME);

            assert.deepEqual(this.requests, [
                ['post', 'auth/join-organization', { next: 'org-1' }],
                ['flush', 'auth/organizations'],
            ]);
            assert.strictEqual(this.reloads, 1);
            assert.strictEqual(window.sessionStorage.getItem(ARRIVAL_KEY), 'Acme');
            assert.strictEqual(this.organizations.answering, 'inv-1', 'it stays busy until the page has left');
        });

        test('one that could not be joined is not opened', async function (assert) {
            this.answers['auth/join-organization'] = new Error('expired');

            await assert.rejects(this.organizations.join(ACME), /expired/);

            assert.strictEqual(this.reloads, 0);
            assert.strictEqual(this.organizations.answering, null, 'it can be tried again');
            assert.strictEqual(window.sessionStorage.getItem(ARRIVAL_KEY), null);
        });

        test('creating opens the new one', async function (assert) {
            const attributes = { name: 'Northway Couriers', country: 'US' };
            await this.organizations.create(attributes);

            assert.deepEqual(this.requests[0], ['post', 'auth/create-organization', attributes]);
            assert.strictEqual(this.reloads, 1);
            assert.strictEqual(window.sessionStorage.getItem(ARRIVAL_KEY), 'Northway Couriers');
        });

        test('one that could not be created opens nothing', async function (assert) {
            this.answers['auth/create-organization'] = new Error('taken');

            await assert.rejects(this.organizations.create({ name: 'Acme' }), /taken/);
            assert.strictEqual(this.reloads, 0);
        });

        test('switching goes by the uuid, or the id without one', async function (assert) {
            await this.organizations.switchTo({ id: 'org-1', uuid: 'uuid-1', name: 'Acme' });
            await this.organizations.switchTo({ id: 'org-2', name: 'Globex' });

            assert.deepEqual(
                this.requests.filter(([method]) => method === 'post'),
                [
                    ['post', 'auth/switch-organization', { next: 'uuid-1' }],
                    ['post', 'auth/switch-organization', { next: 'org-2' }],
                ]
            );
            assert.strictEqual(this.reloads, 2);
        });

        test('one whose name is not known is opened without saying so', function (assert) {
            this.fetch.flushRequestCache = undefined;
            this.organizations.open(null);

            assert.strictEqual(this.reloads, 1, 'also with a fetch service that keeps no answers');
            assert.strictEqual(window.sessionStorage.getItem(ARRIVAL_KEY), null);
        });
    });

    module('arriving', function () {
        test('it says where the person is, once', async function (assert) {
            window.sessionStorage.setItem(ARRIVAL_KEY, 'Acme');

            this.organizations.announceArrival();
            await settled();
            this.organizations.announceArrival();
            await settled();

            assert.deepEqual(
                this.notifications.calls.map(({ method, args }) => [method, args[0]]),
                [['success', 'You are in Acme']]
            );
        });

        test('it says nothing where session storage cannot be read', async function (assert) {
            const getItem = Storage.prototype.getItem;
            Storage.prototype.getItem = () => {
                throw new DOMException('denied', 'SecurityError');
            };
            try {
                this.organizations.announceArrival();
                await settled();
            } finally {
                Storage.prototype.getItem = getItem;
            }

            assert.deepEqual(this.notifications.calls, []);
        });

        test('it says nothing on any other load', async function (assert) {
            this.organizations.announceArrival();
            await settled();

            assert.deepEqual(this.notifications.calls, []);
        });
    });

    test('unsaved settings: a page with changed fields, or an edited part of a page', function (assert) {
        const draft = this.owner.lookup('service:settings-draft');
        assert.false(this.organizations.hasUnsavedSettings);

        draft.mark('console.settings.index', 'Name');
        assert.true(this.organizations.hasUnsavedSettings);

        draft.clear('console.settings.index');
        assert.false(this.organizations.hasUnsavedSettings);

        draft.addSource({ fields: [] });
        assert.false(this.organizations.hasUnsavedSettings, 'a part without changes does not count');

        draft.addSource({ fields: ['Host'] });
        assert.true(this.organizations.hasUnsavedSettings);
    });
});
