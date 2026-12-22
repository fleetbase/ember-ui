import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { isArray } from '@ember/array';
import { formatDistanceToNowStrict, isToday } from 'date-fns';
import NotificationTrayComponent from '../notification-tray';

/** The panel's filter chips, in order. `all` lists everything. */
export const NOTIFICATION_FILTERS = Object.freeze([
    { id: 'all', label: 'All' },
    { id: 'alert', label: 'Alerts' },
    { id: 'order', label: 'Orders' },
    { id: 'billing', label: 'Billing' },
    { id: 'mention', label: 'Mentions' },
]);

/** How many recent notifications the panel loads. */
export const NOTIFICATION_LIMIT = 30;

const CATEGORY_PATTERNS = [
    ['alert', /short|fail|stale|overdue|alert|error|warn|exception|expir|declin|reject|cancel/i],
    ['billing', /invoice|billing|payment|ledger|transaction|subscription|charge|payout|refund/i],
    ['mention', /mention|comment|chat|message|reply/i],
    ['order', /order|shipment|delivery|dispatch|transfer|pickup|dropoff/i],
];

/** Module names as the console spells them, keyed by the PHP namespace or type prefix. */
const MODULE_NAMES = { fleetops: 'Fleet-Ops', 'fleet-ops': 'Fleet-Ops', iam: 'IAM', registrybridge: 'Extensions' };

/**
 * What a notification is about: `alert`, `billing`, `mention`, `order` or
 * `other`, from its type (`pallet.transfer_received_short`, or the PHP class).
 */
export function notificationCategory(notification) {
    const text = `${notification?.data?.type ?? ''} ${notification?.type ?? ''} ${notification?.data?.subject ?? ''}`;
    return CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(text))?.[0] ?? 'other';
}

/**
 * The module a notification came from: the first part of its data type
 * (`pallet.…`), else the extension namespace of its class
 * (`Fleetbase\FleetOps\Notifications\…`; core's own `Fleetbase\Notifications\…`
 * has none), else null.
 */
export function notificationModule(notification) {
    const dataType = notification?.data?.type;
    const classParts = String(notification?.type ?? '').split('\\');
    const key = typeof dataType === 'string' && dataType.includes('.') ? dataType.split('.')[0] : classParts.length > 3 ? classParts[1] : null;
    if (!key) {
        return null;
    }

    return MODULE_NAMES[key.toLowerCase()] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

const TILES = {
    alert: { glyph: '▲', tone: 'warn' },
    billing: { glyph: '$', tone: 'critical' },
    mention: { glyph: '@', tone: 'mention' },
    order: { tone: 'info' },
    other: { tone: 'ok' },
};

/**
 * `Layout::NotificationPanel` — the canvas shell's notifications (G1): a bell
 * in the top bar that opens a floating card under it.
 *
 * It is the classic `NotificationTray` (the same socket channels, sound and
 * universe events) with the Map-Canvas+ card: filter chips (All, Alerts,
 * Orders, Billing, Mentions), the unread alerts first under "Needs action",
 * then today's and earlier notifications, Mark all read, and the full list as
 * a workspace tab.
 *
 * Choosing a notification marks it read and, when it names a route
 * (`data.route` with `data.id`), opens that page.
 *
 * @class LayoutNotificationPanelComponent
 */
export default class LayoutNotificationPanelComponent extends NotificationTrayComponent {
    @service router;
    @service workspace;

    /** The recent notifications, read and unread, newest first. */
    @tracked items = [];
    @tracked filter = 'all';

    get filters() {
        const unread = this.items.filter((notification) => notification.unread);
        return NOTIFICATION_FILTERS.map((filter) => {
            const count = filter.id === 'all' ? unread.length : unread.filter((notification) => notificationCategory(notification) === filter.id).length;
            return { ...filter, count, isSelected: filter.id === this.filter };
        });
    }

    get unreadCount() {
        return this.notifications.length;
    }

    get rows() {
        return this.items
            .filter((notification) => this.filter === 'all' || notificationCategory(notification) === this.filter)
            .map((notification) => {
                const category = notificationCategory(notification);
                const module = notificationModule(notification);
                const tile = TILES[category];
                const route = notification.data?.route;
                const createdAt = notification.created_at instanceof Date ? notification.created_at : null;
                return {
                    notification,
                    id: notification.id,
                    category,
                    title: notification.data?.subject ?? notification.data?.title ?? 'Notification',
                    message: notification.data?.message ?? notification.data?.body ?? null,
                    meta: [module, createdAt ? `${formatDistanceToNowStrict(createdAt)} ago` : null].filter(Boolean).join(' · '),
                    glyph: tile.glyph ?? (module ?? '•').charAt(0),
                    tone: tile.tone,
                    unread: notification.unread,
                    route: typeof route === 'string' && route ? route : null,
                    needsAction: notification.unread && category === 'alert',
                    isToday: createdAt ? isToday(createdAt) : false,
                };
            });
    }

    /** The rows under their headings: unread alerts, then today, then earlier. */
    get groups() {
        const rows = this.rows;
        return [
            { id: 'action', label: 'Needs action', rows: rows.filter((row) => row.needsAction) },
            { id: 'today', label: 'Today', rows: rows.filter((row) => !row.needsAction && row.isToday) },
            { id: 'earlier', label: 'Earlier', rows: rows.filter((row) => !row.needsAction && !row.isToday) },
        ].filter((group) => group.rows.length);
    }

    fetchNotificationsFromStore() {
        return this.store.query('notification', { sort: '-created_at', limit: NOTIFICATION_LIMIT }).then((notifications) => {
            this.items = [...notifications];
            this.mutateNotifications(this.items);

            if (typeof this.args.onNotificationsLoaded === 'function') {
                this.args.onNotificationsLoaded(this.notifications);
            }
        });
    }

    insertNotifications(notification) {
        this.items = [notification, ...this.items.filter((item) => item.id !== notification.id)];
        super.insertNotifications(notification);
    }

    /** Deleted elsewhere (the notifications page): gone from the panel too. */
    removeNotifications(notifications) {
        const doomed = new Set(isArray(notifications) ? notifications : [notifications]);
        this.items = this.items.filter((item) => !doomed.has(item));
        super.removeNotifications(notifications);
    }

    /** Re-render the rows and the unread count after notifications were read here. */
    refresh() {
        this.items = [...this.items];
        this.mutateNotifications(this.items);
    }

    /** Read: it stays listed, no longer bold, and leaves the unread count. */
    async markRead(notification) {
        if (!notification.unread) {
            return;
        }

        notification.set('read_at', new Date());
        this.refresh();
        await this.persistRead([notification]);
        this.universe.trigger('notifications.read', [notification]);
    }

    /** The card's arrow points at the bell, wherever the tray puts it. */
    @action placeArrow(element) {
        const trigger = element.closest('.fb-chrome-menu')?.querySelector('.fb-chrome-menu-trigger');
        /* istanbul ignore if -- the card is the panel of this component's own (not detached) ChromeMenu, beside its trigger */
        if (!trigger) {
            return;
        }

        const card = element.getBoundingClientRect();
        const bell = trigger.getBoundingClientRect();
        // In CSS pixels, whatever zoom the page is under.
        // did-insert runs on the open, laid-out card, so it always has a width.
        /* istanbul ignore next */
        const scale = element.offsetWidth ? card.width / element.offsetWidth : 1;
        element.style.setProperty('--fb-notif-arrow-right', `${Math.round((card.right - (bell.left + bell.width / 2)) / scale - 6)}px`);
    }

    @action setFilter(id) {
        this.filter = id;
    }

    @action async open(menu, row) {
        menu.close();
        if (row.route) {
            try {
                this.router.transitionTo(row.route, ...(row.notification.data?.id ? [row.notification.data.id] : []));
            } catch (error) {
                // A route the console does not have (an extension that is not installed).
                console.warn('[notifications] cannot open', row.route, error);
            }
        }

        if (typeof this.args.onClickNotification === 'function') {
            this.args.onClickNotification(row.notification);
        }

        await this.markRead(row.notification);
    }

    @action dismiss(row) {
        return this.markRead(row.notification);
    }

    @action async markAllRead() {
        const unread = this.items.filter((notification) => notification.unread);
        if (!unread.length) {
            return;
        }

        await this.fetch.put('notifications/mark-all-read');
        const now = new Date();
        unread.forEach((notification) => notification.set('read_at', now));
        this.refresh();
        this.universe.trigger('notifications.all_read');
    }

    @action openSettings(menu) {
        menu.select({ route: 'console.settings.notifications' });
    }

    @action openAsTab(menu) {
        menu.close();
        if (typeof this.workspace?.openTab === 'function') {
            this.workspace.openTab('console.notifications', { title: 'Notifications' });
        } else {
            this.router.transitionTo('console.notifications');
        }
    }
}
