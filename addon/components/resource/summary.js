import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { getOwner } from '@ember/application';
import { task } from 'ember-concurrency';
import { next } from '@ember/runloop';
import { getResourceDescriptor, resolveResourceKey, canOpenResource, openResource, readDescriptor, allowsPermission } from '../../utils/resource-registry';
import { unwrapRecord, resourceTitle, resourceIdentifier, resourceImage, resourceOnline, resourceStatus, resourceFacts, makeTranslator } from '../../utils/resource-identity';

/** How tall a menu may get before it opens upwards instead (its CSS max-height). */
const MENU_ROOM = 264;

/** Values that read the same on the card: "in_progress" and "In progress". */
function normalized(value) {
    return String(value)
        .trim()
        .toLowerCase()
        .replace(/[-_\s]+/g, ' ');
}

/** Drops separators that separate nothing: first, last or doubled. */
function trimSeparators(items) {
    return items.filter((item, index) => !item.separator || (index > 0 && !items[index - 1].separator && items.slice(index + 1).some((other) => !other.separator)));
}

/**
 * The one card that says what a record is at a glance: in a table when its
 * name is hovered, and on a map for its marker. Image, name and identifier;
 * online state and status; a short list of facts; then Open, the record's
 * quick actions and a menu.
 *
 * Hydration runs only when the card is inserted, so a table costs nothing
 * until a row is actually paused on; while it runs the facts show as skeleton
 * rows, and a failed one leaves what the record already carries and says so.
 *
 * What a descriptor may add: `hydrate(record)`, `actions(record)` (buttons
 * beside Open: `{ key, label, icon, fn | href, permission }`) and
 * `menu(record)` (the same shape, `separator` and `danger` included).
 *
 * @arg resource, resourceType
 * @arg facts, actions, menu   Replace the descriptor's
 * @arg live      `[{ label, value }]`, a strip of readings above the facts
 * @arg notice    Shown instead of the online state, with the strip dimmed ("Reconnecting")
 * @arg note      Quiet text after the badges ("2 days ago")
 * @arg hydrate   False to show the record as it is
 * @arg onView, viewLabel, showView, onClose, onDismiss (shows the ✕)
 */
export default class ResourceSummaryComponent extends Component {
    @tracked hydrated = null;
    @tracked hydrateFailed = false;
    @tracked menuOpen = false;
    /** Set as the menu opens, which is before anything reads it. */
    @tracked menuAbove;
    element = null;

    translate = makeTranslator(getOwner(this));

    get owner() {
        return getOwner(this);
    }

    get record() {
        return this.hydrated ?? unwrapRecord(this.args.resource);
    }

    get key() {
        return resolveResourceKey(this.owner, this.record) ?? resolveResourceKey(this.owner, this.args.resourceType);
    }

    get descriptor() {
        return getResourceDescriptor(this.owner, this.key);
    }

    get title() {
        return resourceTitle(this.descriptor, this.record, this.args.titleFallback ?? '-');
    }

    get identifier() {
        return resourceIdentifier(this.descriptor, this.record);
    }

    get image() {
        const image = resourceImage(this.descriptor, this.record);

        if (!image.url && !image.icon && !image.component) {
            image.icon = readDescriptor(this.descriptor, 'icon') ?? 'cube';
        }

        return image;
    }

    get online() {
        return resourceOnline(this.descriptor, this.record);
    }

    get hasOnline() {
        return typeof this.online === 'boolean';
    }

    get status() {
        const status = resourceStatus(this.descriptor, this.record);

        return status === undefined || status === null || status === '' ? null : status;
    }

    get hasBadges() {
        return Boolean(this.args.notice) || this.hasOnline || Boolean(this.status) || Boolean(this.args.note);
    }

    get facts() {
        const shown = new Set([this.title, this.identifier, this.status].filter((value) => value !== null && value !== undefined).map(normalized));

        // A fact that only repeats the title, identifier or status is noise in a compact card.
        return resourceFacts(this.owner, this.descriptor, this.record, { translate: this.translate, facts: this.args.facts, limit: this.args.factLimit ?? 5 }).filter(
            (fact) => fact.pillComponent || fact.open || !shown.has(normalized(fact.value))
        );
    }

    /** Waiting on the rest of the record, and with room on the card for it. */
    get isLoading() {
        return this.hydrate.isRunning;
    }

    /** A descriptor's or the caller's items, as this user may use them, with their labels resolved. */
    #items(list) {
        return (Array.isArray(list) ? list : [])
            .filter((item) => item && (!item.permission || allowsPermission(this.owner, item.permission)))
            .map((item) => ({ ...item, label: item.label ?? item.text ?? (item.labelKey ? this.translate(item.labelKey) : null) }))
            .filter((item) => item.separator || item.label);
    }

    get quickActions() {
        return this.#items(this.args.actions ?? readDescriptor(this.descriptor, 'actions', this.record));
    }

    get menuItems() {
        const items = trimSeparators(this.#items(this.args.menu ?? readDescriptor(this.descriptor, 'menu', this.record)));

        return items.map((item) => ({ ...item, danger: item.danger ?? /text-(red|danger)/.test(item.class ?? '') }));
    }

    get hasFooter() {
        return this.showView || this.quickActions.length > 0 || this.menuItems.length > 0;
    }

    get canOpen() {
        return canOpenResource(this.owner, this.record, { resourceType: this.args.resourceType });
    }

    get showView() {
        if (this.args.showView === false) {
            return false;
        }

        return typeof this.args.onView === 'function' || this.canOpen;
    }

    get viewLabel() {
        return this.args.viewLabel ?? this.translate('resource-summary.open') ?? 'Open';
    }

    get onlineLabel() {
        return this.online ? (this.translate('resource-summary.online') ?? 'Online') : (this.translate('resource-summary.offline') ?? 'Offline');
    }

    get closeLabel() {
        return this.translate('resource-summary.close') ?? 'Close';
    }

    get moreLabel() {
        return this.translate('resource-summary.more') ?? 'More actions';
    }

    get failedLabel() {
        return this.translate('resource-summary.failed') ?? 'Could not load the rest';
    }

    @action setup(element) {
        this.element = element;

        if (this.args.hydrate !== false) {
            this.hydrate.perform();
        }
    }

    @task *hydrate() {
        const record = unwrapRecord(this.args.resource);

        if (!record) {
            return;
        }

        try {
            let loaded = null;

            if (typeof this.descriptor?.hydrate === 'function') {
                loaded = yield this.descriptor.hydrate(record, this.owner);
            } else if (typeof record.loadResource === 'function') {
                loaded = yield record.loadResource();
            }

            if (loaded && typeof loaded === 'object') {
                this.hydrated = unwrapRecord(loaded);
            }
        } catch {
            this.hydrateFailed = true;
        }
    }

    @action view(event) {
        event?.preventDefault?.();
        event?.stopPropagation?.();

        // Closing the card destroys this component, so read everything first
        // and start the open before letting the host tear the popover down.
        const { onView, onClose, resource, resourceType } = this.args;
        const owner = this.owner;
        const record = this.record;
        const result = typeof onView === 'function' ? onView(record, event) : openResource(owner, resource, { event, resourceType });

        if (typeof onClose === 'function') {
            onClose();
        }

        return result;
    }

    /** Runs an action or a menu item; the card has done its job, unless the item says to keep it. */
    @action run(item, event) {
        event?.preventDefault?.();
        event?.stopPropagation?.();
        this.menuOpen = false;

        const { onClose } = this.args;
        const result = item.fn?.(this.record, event);

        if (!item.keepOpen && typeof onClose === 'function') {
            onClose();
        }

        return result;
    }

    @action followed(event) {
        const { onClose } = this.args;

        if (typeof onClose === 'function' && event.target.closest('a, button')) {
            // After the link's own handler, which still needs its element.
            next(() => onClose());
        }
    }

    @action toggleMenu(event) {
        event.stopPropagation();

        if (!this.menuOpen) {
            const bottom = this.element.getBoundingClientRect().bottom;
            this.menuAbove = bottom + MENU_ROOM > window.innerHeight && bottom > MENU_ROOM;
        }

        this.menuOpen = !this.menuOpen;
    }

    @action focusMenu(element) {
        element.querySelector('button')?.focus({ preventScroll: true });
    }

    /** Esc closes the menu first, then the card; arrows move through the menu. */
    @action onKeydown(event) {
        if (event.key === 'Escape') {
            if (this.menuOpen) {
                this.menuOpen = false;
                this.element.querySelector('.resource-summary-more')?.focus();
            } else if (typeof this.args.onClose === 'function') {
                this.args.onClose();
            } else {
                return;
            }
            event.stopPropagation();
            return;
        }

        if (this.menuOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            const items = [...this.element.querySelectorAll('.resource-summary-menu button')];
            const step = event.key === 'ArrowDown' ? 1 : -1;
            items.at((items.indexOf(document.activeElement) + step) % items.length)?.focus();
            event.preventDefault();
        }
    }
}
