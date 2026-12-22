import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, settled, findAll, find } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { setupShellStubs } from '../../../helpers/shell-stubs';
import { setupShellTheme, eachShellTheme, renderShell } from '@fleetbase/ember-ui/test-support';
import { NOTIFICATION_FILTERS, NOTIFICATION_LIMIT, notificationCategory, notificationModule } from '@fleetbase/ember-ui/components/layout/notification-panel';

class NotificationFixture {
    @tracked read_at = null;
    @tracked data;
    saved = 0;

    constructor(id, { data = {}, type = '', created_at = new Date(), read_at = null } = {}) {
        this.id = id;
        this.data = { subject: `Subject ${id}`, message: `Message ${id}`, ...data };
        this.type = type;
        this.created_at = created_at;
        this.read_at = read_at;
    }

    get unread() {
        return !this.read_at;
    }

    set(key, value) {
        this[key] = value;
    }

    save() {
        this.saved++;
        return Promise.resolve(this);
    }
}

const YESTERDAY = new Date(Date.now() - 30 * 3600 * 1000);
const TRIGGER = '.fb-notification-panel-trigger';

// A socket channel the test can push messages onto.
function makeChannel() {
    const queue = [];
    let resolveNext = null;
    return {
        push(value) {
            if (resolveNext) {
                const resolve = resolveNext;
                resolveNext = null;
                resolve({ value, done: false });
            } else {
                queue.push(value);
            }
        },
        listener: () => ({ once: () => Promise.resolve() }),
        [Symbol.asyncIterator]() {
            return { next: () => (queue.length ? Promise.resolve({ value: queue.shift(), done: false }) : new Promise((resolve) => (resolveNext = resolve))) };
        },
    };
}

module('Integration | Component | layout/notification-panel', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);

    hooks.beforeEach(function () {
        const context = this;
        this.stored = [];
        this.queries = [];
        this.puts = [];
        this.triggers = [];
        this.handlers = {};
        this.opened = [];
        this.channels = new Map();
        this.originalPlay = window.HTMLMediaElement.prototype.play;
        window.HTMLMediaElement.prototype.play = () => Promise.resolve();

        this.owner.unregister('service:socket');
        this.owner.register(
            'service:socket',
            class extends Service {
                listen() {}
                instance() {
                    return {
                        subscribe(name) {
                            const channel = makeChannel();
                            context.channels.set(name, channel);
                            return channel;
                        },
                    };
                }
            }
        );
        this.owner.unregister('service:store');
        this.owner.register(
            'service:store',
            class extends Service {
                query(model, params) {
                    context.queries.push([model, params]);
                    return Promise.resolve(context.stored);
                }
                findRecord(model, id) {
                    return Promise.resolve(context.stored.find((n) => n.id === id) ?? new NotificationFixture(id));
                }
            }
        );
        this.owner.unregister('service:fetch');
        this.owner.register(
            'service:fetch',
            class extends Service {
                put(path, body) {
                    context.puts.push(body ? [path, body] : path);
                    return Promise.resolve({ status: 'ok' });
                }
            }
        );
        this.owner.unregister('service:universe');
        this.owner.register(
            'service:universe',
            class extends Service {
                on(name, handler) {
                    context.handlers[name] = handler;
                }
                off(name) {
                    delete context.handlers[name];
                }
                trigger(name, payload) {
                    context.triggers.push([name, payload]);
                }
            }
        );
        this.owner.unregister('service:workspace');
        this.owner.register(
            'service:workspace',
            class extends Service {
                openTab(...args) {
                    context.opened.push(args);
                }
            }
        );
        this.owner.unregister('service:current-user');
        this.owner.register(
            'service:current-user',
            class extends Service {
                id = 'usr_1';
                companyId = 'cmp_1';
                // The top bar's test mode reads the sandbox option (ember-core's sandbox service).
                getOption(key, defaultValue = null) {
                    return defaultValue;
                }
            }
        );
    });

    hooks.afterEach(function () {
        window.HTMLMediaElement.prototype.play = this.originalPlay;
    });

    function seed(context) {
        context.stale = new NotificationFixture('n-stale', {
            type: 'Fleetbase\\FleetOps\\Notifications\\DriverStaleGps',
            data: { subject: 'Mira has no GPS for 10 min', message: 'On FLE4241838421SG', route: 'console.fleet-ops.operations.orders.index.details', id: 'order_1' },
        });
        context.short = new NotificationFixture('n-short', {
            data: { subject: 'Transfer received short', type: 'pallet.transfer_received_short' },
        });
        context.invoice = new NotificationFixture('n-invoice', { data: { subject: 'Invoice ready', type: 'ledger.invoice_created' } });
        context.order = new NotificationFixture('n-order', { data: { subject: '12 new orders', type: 'storefront.order_created' } });
        context.mention = new NotificationFixture('n-mention', { data: { subject: 'Kenji mentioned you', type: 'fleet-ops.comment_mention' }, read_at: new Date() });
        context.old = new NotificationFixture('n-old', { data: { subject: 'Delivered', message: null }, type: 'Fleetbase\\Notifications\\Done', created_at: YESTERDAY, read_at: new Date() });
        context.stored = [context.stale, context.short, context.invoice, context.order, context.mention, context.old];
    }

    test('the bell shows the unread count and opens the card', async function (assert) {
        seed(this);
        await render(hbs`<Layout::NotificationPanel />`);

        assert.deepEqual(this.queries, [['notification', { sort: '-created_at', limit: NOTIFICATION_LIMIT }]], 'recent notifications, read ones too');
        assert.dom(TRIGGER).hasAttribute('aria-label', 'Notifications, 4 unread').hasAttribute('aria-expanded', 'false');
        assert.dom(`${TRIGGER} .fb-top-bar-badge`).hasText('4');

        await click(TRIGGER);
        assert.dom(TRIGGER).hasAttribute('aria-expanded', 'true');
        assert.dom('.fb-notif-title').hasText('Notifications');
        assert.deepEqual(
            findAll('[data-notif-filter]').map((chip) => chip.textContent.replace(/\s+/g, ' ').trim()),
            ['All 4', 'Alerts 2', 'Orders 1', 'Billing 1', 'Mentions'],
            'unread counts per filter; none shown for zero'
        );
        assert.dom('[data-notif-filter="all"]').hasAttribute('aria-selected', 'true');

        assert.deepEqual(
            findAll('[data-notif-group]').map((group) => group.dataset.notifGroup),
            ['action', 'today', 'earlier']
        );
        assert.dom('[data-notif-group="action"] .fb-notif-group-label').hasText('Needs action');
        assert.deepEqual(
            findAll('[data-notif-group="action"] [data-notif-row]').map((row) => row.dataset.notifRow),
            ['n-stale', 'n-short']
        );
        assert.deepEqual(
            findAll('[data-notif-group="today"] [data-notif-row]').map((row) => row.dataset.notifRow),
            ['n-invoice', 'n-order', 'n-mention']
        );
        assert.deepEqual(
            findAll('[data-notif-group="earlier"] [data-notif-row]').map((row) => row.dataset.notifRow),
            ['n-old']
        );

        const stale = '[data-notif-row="n-stale"]';
        assert.dom(stale).hasClass('is-unread');
        assert.dom(`${stale} .fb-notif-tile`).hasClass('is-warn').hasText('▲');
        assert.dom(`${stale} .fb-notif-row-title`).hasText('Mira has no GPS for 10 min');
        assert.dom(`${stale} .fb-notif-row-message`).hasText('On FLE4241838421SG');
        assert.dom(`${stale} .fb-notif-row-meta`).hasText(/^Fleet-Ops · \d+ seconds? ago$/);
        assert.dom(`${stale} [data-notif-action="open"]`).hasText('Open');
        assert.dom(`${stale} [data-notif-action="read"]`).hasText('Mark read');
        assert.dom(`${stale} .fb-notif-unread-dot`).hasAttribute('aria-label', 'Unread');
        assert.dom('[data-notif-row="n-short"] [data-notif-action="open"]').doesNotExist('no Open without a route');
        assert.dom('[data-notif-row="n-short"] .fb-notif-row-meta').hasText(/^Pallet · /);

        assert.dom('[data-notif-row="n-invoice"] .fb-notif-tile').hasClass('is-critical').hasText('$');
        assert.dom('[data-notif-row="n-order"] .fb-notif-tile').hasClass('is-info').hasText('S', 'the module’s initial');
        assert.dom('[data-notif-row="n-mention"] .fb-notif-tile').hasClass('is-mention').hasText('@');
        assert.dom('[data-notif-row="n-mention"]').doesNotHaveClass('is-unread');
        assert.dom('[data-notif-row="n-mention"] .fb-notif-actions').doesNotExist('only unread alerts carry actions');
        assert.dom('[data-notif-row="n-old"] .fb-notif-tile').hasClass('is-ok').hasText('•', 'no module: a dot');
        assert.dom('[data-notif-row="n-old"] .fb-notif-row-message').doesNotExist();
        assert.dom('[data-notif-row="n-old"] .fb-notif-row-meta').hasText(/^1 day ago$/);
        assert.dom('.fb-notif-footer').containsText('4 unread');
    });

    test('the filters narrow the list', async function (assert) {
        seed(this);
        await render(hbs`<Layout::NotificationPanel />`);
        await click(TRIGGER);

        await click('[data-notif-filter="billing"]');
        assert.dom('[data-notif-filter="billing"]').hasAttribute('aria-selected', 'true');
        assert.deepEqual(
            findAll('[data-notif-row]').map((row) => row.dataset.notifRow),
            ['n-invoice']
        );
        await click('[data-notif-filter="mention"]');
        assert.deepEqual(
            findAll('[data-notif-row]').map((row) => row.dataset.notifRow),
            ['n-mention']
        );

        this.stored.splice(0);
        this.handlers['notifications.all_read']();
        await settled();
        assert.dom('.fb-notif-empty [data-test-empty-state-title]').hasText('Nothing here');
        assert.dom('.fb-notif-empty').hasClass('is-neutral');
        await click('[data-notif-filter="all"]');
        assert.dom('.fb-notif-empty [data-test-empty-state-title]').hasText('You’re all caught up');
        assert.dom('.fb-notif-empty').hasClass('is-ok');
        assert.dom('.fb-notif-footer').containsText('All read');
        assert.dom('[data-test-notif-mark-all]').isDisabled();
        assert.dom(`${TRIGGER} .fb-top-bar-badge`).doesNotExist();
        assert.dom(TRIGGER).hasAttribute('aria-label', 'Notifications');
    });

    test('choosing a notification opens its page, closes the card and marks it read', async function (assert) {
        seed(this);
        this.clicked = [];
        this.onClick = (notification) => this.clicked.push(notification.id);
        await render(hbs`<Layout::NotificationPanel @onClickNotification={{this.onClick}} />`);
        await click(TRIGGER);

        await click('[data-notif-row="n-stale"] .fb-notif-open');
        assert.deepEqual(this.router.transitions, [['console.fleet-ops.operations.orders.index.details', 'order_1']]);
        assert.dom('.fb-notif').doesNotExist('the card closes');
        assert.deepEqual(this.clicked, ['n-stale']);
        assert.ok(this.stale.read_at, 'marked read');
        assert.deepEqual(this.puts, [['notifications/mark-as-read', { notifications: ['n-stale'] }]], 'through the mark-as-read endpoint');
        assert.strictEqual(this.stale.saved, 0, 'not the generic update route');
        assert.deepEqual(this.triggers, [['notifications.read', [this.stale]]]);
        assert.dom(`${TRIGGER} .fb-top-bar-badge`).hasText('3');

        await click(TRIGGER);
        assert.dom('[data-notif-row="n-stale"]').doesNotHaveClass('is-unread', 'it stays listed, read');
        assert.dom('[data-notif-group="action"] [data-notif-row="n-stale"]').doesNotExist('and leaves Needs action');

        await click('[data-notif-row="n-mention"] .fb-notif-open');
        assert.strictEqual(this.puts.length, 1, 'an already-read one is not marked again');
        assert.strictEqual(this.router.transitions.length, 1, 'no route, nowhere to go');

        this.router.transitionTo = () => {
            throw new Error('There is no route named console.pallet');
        };
        this.short.data = { ...this.short.data, route: 'console.pallet.transfers' };
        const warn = console.warn;
        const warnings = [];
        console.warn = (...args) => warnings.push(args);
        try {
            await click(TRIGGER);
            await click('[data-notif-row="n-short"] [data-notif-action="open"]');
        } finally {
            console.warn = warn;
        }
        assert.strictEqual(warnings[0][0], '[notifications] cannot open', 'a missing route is reported, not thrown');
        assert.ok(this.short.read_at, 'and it is still marked read');
    });

    test('a route without a record id opens with no model', async function (assert) {
        this.stored = [new NotificationFixture('n-1', { data: { subject: 'Shift report', route: 'console.fleet-ops.reports' } })];
        await render(hbs`<Layout::NotificationPanel />`);
        await click(TRIGGER);
        await click('[data-notif-row="n-1"] .fb-notif-open');
        assert.deepEqual(this.router.transitions, [['console.fleet-ops.reports']]);
    });

    test('Mark read and Mark all read', async function (assert) {
        seed(this);
        await render(hbs`<Layout::NotificationPanel />`);
        await click(TRIGGER);

        await click('[data-notif-row="n-short"] [data-notif-action="read"]');
        assert.ok(this.short.read_at);
        assert.dom('.fb-notif').exists('Mark read keeps the card open');
        assert.dom(`${TRIGGER} .fb-top-bar-badge`).hasText('3');
        assert.deepEqual(this.puts, [['notifications/mark-as-read', { notifications: ['n-short'] }]]);

        await click('[data-test-notif-mark-all]');
        assert.deepEqual(this.puts.slice(1), ['notifications/mark-all-read']);
        assert.deepEqual(
            [this.stale, this.invoice, this.order].map((n) => Boolean(n.read_at)),
            [true, true, true],
            'every loaded one is read'
        );
        assert.strictEqual(this.triggers[this.triggers.length - 1][0], 'notifications.all_read');
        assert.dom('.fb-notif-row.is-unread').doesNotExist();
        assert.dom('[data-test-notif-mark-all]').isDisabled();

        // Nothing unread: the action does nothing (as a disabled button would).
        const before = this.puts.length;
        find('[data-test-notif-mark-all]').disabled = false;
        await click('[data-test-notif-mark-all]');
        assert.strictEqual(this.puts.length, before);
    });

    test('settings and the full list as a tab', async function (assert) {
        seed(this);
        await render(hbs`<Layout::NotificationPanel />`);
        await click(TRIGGER);
        await click('[data-test-notif-settings]');
        assert.deepEqual(this.router.transitions, [['console.settings.notifications', { queryParams: {} }]]);
        assert.dom('.fb-notif').doesNotExist();

        await click(TRIGGER);
        await click('[data-test-notif-open-tab]');
        assert.deepEqual(this.opened, [['console.notifications', { title: 'Notifications' }]]);
        assert.dom('.fb-notif').doesNotExist();

        this.owner.lookup('service:workspace').openTab = undefined;
        await click(TRIGGER);
        await click('[data-test-notif-open-tab]');
        assert.deepEqual(this.router.transitions[1], ['console.notifications'], 'without a workspace: the page itself');
    });

    test('live notifications join the top of the list; deleted ones leave it', async function (assert) {
        seed(this);
        await render(hbs`<Layout::NotificationPanel />`);
        await click(TRIGGER);

        const incoming = new NotificationFixture('n-new', { data: { subject: 'Just now', type: 'fleet-ops.order_dispatched' } });
        this.stored.push(incoming);
        this.channels.get('user.usr_1').push({ id: 'n-new', notification_id: 'n-new' });
        await settled();
        await new Promise((resolve) => setTimeout(resolve, 0));
        await settled();
        assert.strictEqual(find('[data-notif-group="today"] [data-notif-row]').dataset.notifRow, 'n-new', 'newest first');
        assert.dom(`${TRIGGER} .fb-top-bar-badge`).hasText('5');

        this.channels.get('user.usr_1').push({ id: 'n-new', notification_id: 'n-new' });
        await new Promise((resolve) => setTimeout(resolve, 0));
        await settled();
        assert.strictEqual(findAll('[data-notif-row="n-new"]').length, 1, 'once, however often it arrives');

        this.handlers['notifications.deleted']([this.order]);
        await settled();
        assert.dom('[data-notif-row="n-order"]').doesNotExist('a deleted one is gone');
        assert.dom(`${TRIGGER} .fb-top-bar-badge`).hasText('4');
    });

    test('opened before the notifications load, the card is empty', async function (assert) {
        this.owner.unregister('service:store');
        this.owner.register(
            'service:store',
            class extends Service {
                query() {
                    return new Promise(() => {});
                }
            }
        );
        await render(hbs`<Layout::NotificationPanel />`);
        await click(TRIGGER);

        assert.dom('[data-notif-row]').doesNotExist();
        assert.dom(`${TRIGGER} .fb-top-bar-badge`).doesNotExist();
    });

    test('@onNotificationsLoaded hears the unread ones once they load', async function (assert) {
        seed(this);
        const loaded = [];
        this.onLoaded = (notifications) => loaded.push(notifications.map((notification) => notification.id));
        await render(hbs`<Layout::NotificationPanel @onNotificationsLoaded={{this.onLoaded}} />`);

        assert.strictEqual(loaded.length, 1, 'once');
        assert.true(loaded[0].includes('n-stale'));
        assert.false(loaded[0].includes('n-mention'), 'unread only');
    });

    test('a notification without a subject, a title or a date', async function (assert) {
        this.stored = [
            new NotificationFixture('n-titled', { data: { subject: undefined, title: 'From the title' } }),
            new NotificationFixture('n-bare', { data: { subject: undefined }, created_at: '2026-01-01' }),
        ];
        await render(hbs`<Layout::NotificationPanel />`);
        await click(TRIGGER);

        assert.dom('[data-notif-row="n-titled"] .fb-notif-row-title').hasText('From the title');
        assert.dom('[data-notif-row="n-bare"] .fb-notif-row-title').hasText('Notification', 'the fallback title');
        assert.dom('[data-notif-row="n-bare"] .fb-notif-row-meta').doesNotExist('no Date, no time');
        assert.dom('[data-notif-group="earlier"] [data-notif-row="n-bare"]').exists('no date is not today');
    });

    test('a single deleted notification, not in a list, leaves too', async function (assert) {
        seed(this);
        await render(hbs`<Layout::NotificationPanel />`);
        await click(TRIGGER);

        this.handlers['notifications.deleted'](this.invoice);
        await settled();
        assert.dom('[data-notif-row="n-invoice"]').doesNotExist();
    });

    test('notificationCategory and notificationModule', function (assert) {
        const n = (data, type) => ({ data, type });
        assert.strictEqual(notificationCategory(n({ type: 'pallet.transfer_received_short' })), 'alert');
        assert.strictEqual(notificationCategory(n({}, 'Fleetbase\\Ledger\\Notifications\\InvoiceOverdue')), 'alert', 'overdue is an alert first');
        assert.strictEqual(notificationCategory(n({ type: 'ledger.invoice_paid' })), 'billing');
        assert.strictEqual(notificationCategory(n({ subject: 'Kenji mentioned you' })), 'mention');
        assert.strictEqual(notificationCategory(n({ type: 'storefront.order_created' })), 'order');
        assert.strictEqual(notificationCategory(n({ type: 'iam.user_invited' })), 'other');
        assert.strictEqual(notificationCategory(null), 'other');

        assert.strictEqual(notificationModule(n({ type: 'pallet.transfer' })), 'Pallet');
        assert.strictEqual(notificationModule(n({ type: 'fleet-ops.order' })), 'Fleet-Ops');
        assert.strictEqual(notificationModule(n({}, 'Fleetbase\\FleetOps\\Notifications\\OrderDispatched')), 'Fleet-Ops');
        assert.strictEqual(notificationModule(n({}, 'Fleetbase\\RegistryBridge\\Notifications\\Installed')), 'Extensions');
        assert.strictEqual(notificationModule(n({ type: 'campaign' }, 'Short')), null, 'neither a dotted type nor a namespace');
        assert.strictEqual(notificationModule(n({}, 'Fleetbase\\Notifications\\UserInvited')), null, 'core’s own notifications');
        assert.strictEqual(notificationModule(undefined), null);
        assert.deepEqual(
            NOTIFICATION_FILTERS.map((f) => f.id),
            ['all', 'alert', 'order', 'billing', 'mention']
        );
    });

    module('in the shell', function (hooks) {
        setupShellTheme(hooks);

        eachShellTheme((theme) => {
            test(`the card sits under the top bar, flush right, with its arrow on the bell, in ${theme}`, async function (assert) {
                seed(this);
                await renderShell(hbs`<Layout::Canvas><:chrome><Layout::TopBar /></:chrome></Layout::Canvas>`, { theme });
                await click(TRIGGER);

                const cardElement = find('.fb-notification-panel .fb-chrome-popover');
                const bar = find('.fb-top-bar').getBoundingClientRect();
                const card = cardElement.getBoundingClientRect();
                const bell = find(TRIGGER).getBoundingClientRect();
                const arrow = find('.fb-notif-arrow').getBoundingClientRect();
                const scale = card.width / cardElement.offsetWidth;
                assert.strictEqual(cardElement.offsetWidth, 432);
                assert.strictEqual(Math.round((card.top - bar.bottom) / scale), 8, `8px under the bar (${card.top} vs ${bar.bottom})`);
                assert.strictEqual(Math.round((bar.right - card.right) / scale), 0, 'flush with its right edge');
                assert.true(Math.abs(arrow.left + arrow.width / 2 - (bell.left + bell.width / 2)) / scale <= 2, 'the arrow points at the bell');
                assert.strictEqual(getComputedStyle(find('.fb-notif-open')).minWidth, 'auto', 'the tray’s 34px icon-button sizing stays out of the card');
            });
        });
    });
});
