import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { isArray } from '@ember/array';
import { activateItem, activeLock, initials, isOpenUnderLock, modifierKeyLabel } from '../../utils/shell';
import { userTimezone } from '../../utils/zoned-time';

export const THEMES = Object.freeze([
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'Auto' },
]);

/**
 * `Layout::TopBar` — the canvas shell's top-right tray: search trigger, the
 * notifications card (`Layout::NotificationPanel`), the `ChatTray`, an environment chip, the
 * organization menu (invitations waiting, the person's organizations, adding one) and the
 * account menu (language, time zone, theme).
 *
 * It keeps the classic header's `#view-header-actions` and
 * `#view-header-tray-items` mount points, and renders
 * `RegistryYield @registry="header-tray-items"` inside the tray, so extensions
 * that add tray items keep working.
 *
 * Arguments:
 * - `@environment` — label for the environment chip (no chip without it);
 *   `@environmentTone` is `ok` (default), `warn` or `info`. While test mode
 *   (the `sandbox` service) is on, the chip reads "Test mode" in the warn tone
 *   with an Exit button, and a thin band runs along the top of the window.
 * - `@onAction(name, ...params)` — the same callback the classic header's menus
 *   use, called with `switchOrganization`, `createOrJoinOrg(step)`,
 *   `changeTimezone` and `invalidateSession`. (`showKeyboardShortcuts` and
 *   `viewChangelog` open the shortcut sheet and "What's new" here.)
 * - `@onClickNotification(notification)` — called when a notification is chosen.
 * - `@timezones` — the time zones offered (defaults to the browser's list).
 * - `@accountLinks` — extra account menu links, listed above Sign out:
 *   `[{ id, label, action, params? }]`. Choosing one closes the menu and calls
 *   `@onAction(action, ...params)`.
 * - `@version` — the console version, shown beside What’s new.
 *
 * Items extensions register with `registerOrganizationMenuItem` and
 * `registerUserMenuItem` (`universe.organizationMenuItems` / `userMenuItems`)
 * are listed where the classic header put them: the organization menu's after
 * its own links, the account menu's after What’s new and before
 * `@accountLinks`, each in `index` order (see `registeredMenuEntries`).
 *
 * The account menu (G3) lists the person's organizations, and opens a
 * searchable picker beside itself for the language and the time zone.
 */
/**
 * A locale key as the language service keeps it (`en-us`) as a BCP 47 tag (`en-US`).
 */
export function localeTag(locale) {
    const [language, ...rest] = String(locale ?? '').split(/[-_]/);
    return [language.toLowerCase(), ...rest.map((part) => (part.length === 2 ? part.toUpperCase() : part))].filter(Boolean).join('-');
}

/**
 * A language's name in `inLocale`, or null where the browser has none.
 */
export function languageName(tag, inLocale) {
    try {
        const name = new Intl.DisplayNames([inLocale], { type: 'language' }).of(tag);
        const code = tag.split('-')[0].toLowerCase();
        // A language the browser does not know comes back as its code ("xx (Unknown Region)").
        return name && name !== tag && !name.toLowerCase().startsWith(`${code} `) && name.toLowerCase() !== code ? name : null;
    } catch {
        return null;
    }
}

/**
 * A time zone's current UTC offset, e.g. `GMT+8`, or null where the browser cannot tell.
 */
export function timezoneOffset(timeZone, date = new Date()) {
    try {
        const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(date);
        // Asked for `timeZoneName: 'shortOffset'`, formatToParts always yields a timeZoneName part;
        // the fallback is for an Intl that ignores the option.
        const offset = parts.find((part) => part.type === 'timeZoneName');
        /* istanbul ignore next */
        return offset?.value ?? null;
    } catch {
        return null;
    }
}

/**
 * The params to pass on for an account link: an array as is, a single value
 * as a one-item list, and nothing for a missing value or the DOM event that
 * `{{fn}}` appends when the link has no params.
 */
export function menuParams(params) {
    if (Array.isArray(params)) {
        return params;
    }
    return params === undefined || params === null || params instanceof Event ? [] : [params];
}

/**
 * The rows for the menu items extensions register: ordered by `index` (then
 * as registered), labelled by `text`, `title` or `label` (or `intl`), and
 * disabled while a console lock keeps their route shut (`isOpenUnderLock`),
 * with the lock's reason to say why.
 *
 * @param {Array} items universe.organizationMenuItems or universe.userMenuItems
 * @param {Object|null} lock from `activeLock`
 */
export function registeredMenuEntries(items, lock) {
    if (!isArray(items)) {
        return [];
    }

    return [...items]
        .filter((item) => item && (item.text || item.title || item.label || item.intl))
        .map((item, position) => ({ item, position, index: Number(item.index) || 0 }))
        .sort((a, b) => a.index - b.index || a.position - b.position)
        .map(({ item }) => {
            const isShut = !isOpenUnderLock(lock, item);
            return {
                item,
                id: item.slug || item.id,
                label: item.text || item.title || item.label,
                intl: item.intl,
                icon: item.icon || 'circle-dot',
                disabled: item.disabled === true || isShut,
                reason: isShut ? lock.reason || 'Not available' : null,
            };
        });
}

export default class LayoutTopBarComponent extends Component {
    @service currentUser;
    @service router;
    @service universe;
    @service commandPalette;
    @service language;
    @service theme;
    @service docsPanel;
    @service shell;
    @service sandbox;
    @service notifications;
    @service('organizations') memberships;

    /** The submenu open beside the account menu: `language`, `timezone` or null. */
    @tracked picker = null;

    /** Whether the keyboard shortcut sheet (K7) was opened from the account menu. */
    @tracked shortcutsOpen = false;

    /** Whether the "What's new" dialog (K7) is open. */
    @tracked whatsNewOpen = false;

    id = guidFor(this);

    constructor() {
        super(...arguments);
        this.memberships.announceArrival();
    }

    get searchShortcut() {
        return `${modifierKeyLabel()}K`;
    }

    get focusShortcut() {
        return `⇧${modifierKeyLabel().trim()}F`;
    }

    get environmentTone() {
        return this.args.environmentTone || 'ok';
    }

    /** Whether the console shows sandbox (test) data: the account menu switches it. */
    get isSandbox() {
        return this.sandbox?.isEnabled === true;
    }

    /** Whether test mode is being switched (the windows reload). */
    get isSwitchingSandbox() {
        return this.sandbox?.toggle?.isRunning === true;
    }

    /** Where the test-mode band goes: the body, so the bar's glass can't contain it. */
    get bandDestination() {
        return document.body;
    }

    get companyInitial() {
        return initials(this.currentUser.companyName).charAt(0);
    }

    get userInitials() {
        return initials(this.currentUser.name);
    }

    get organizations() {
        return [...(this.currentUser.organizations || [])].map((organization) => ({
            id: organization.id,
            name: organization.name,
            isCurrent: organization.id === this.currentUser.companyId,
            record: organization,
        }));
    }

    get languages() {
        return this.language.languages || [];
    }

    /** Each language in its own name, with its English name beside it where that differs. */
    get languageOptions() {
        return this.languages.map((entry) => {
            const tag = localeTag(entry.locale);
            const label = languageName(tag, tag) ?? entry.language;
            const english = languageName(tag, 'en');
            return { value: entry.locale, label, hint: english && english !== label ? english : null, lang: tag };
        });
    }

    get currentLanguageLabel() {
        return this.languageOptions.find((option) => option.value === this.currentLocale)?.label ?? '';
    }

    get currentLocale() {
        return this.language.currentLocale;
    }

    get timezones() {
        const timezones = this.args.timezones || Intl.supportedValuesOf('timeZone');
        const current = this.currentTimezone;
        return timezones.includes(current) ? timezones : [current, ...timezones];
    }

    get timezoneOptions() {
        const now = new Date();
        return this.timezones.map((timezone) => ({ value: timezone, label: timezone.replace(/_/g, ' '), hint: timezoneOffset(timezone, now) }));
    }

    get currentTimezone() {
        // The same zone every calendar shows (utils/zoned-time).
        return userTimezone(this.currentUser);
    }

    /** Items extensions registered for the organization menu. */
    get organizationMenuEntries() {
        return registeredMenuEntries(this.universe.organizationMenuItems, activeLock(getOwner(this)));
    }

    /** Items extensions registered for the account menu. */
    get userMenuEntries() {
        return registeredMenuEntries(this.universe.userMenuItems, activeLock(getOwner(this)));
    }

    get themes() {
        return THEMES;
    }

    get currentTheme() {
        return this.currentUser.getOption('theme-mode') || this.theme.activeTheme;
    }

    runAction(name, ...params) {
        // The shortcut sheet (K7) lives here, beside the "?" it answers to.
        if (name === 'showKeyboardShortcuts') {
            this.shortcutsOpen = true;
            return;
        }

        // Focus mode (E4) is the canvas shell's own.
        if (name === 'enterFocusMode') {
            this.shell.enterFocusMode();
            return;
        }

        // So is the "What's new" dialog that takes the changelog's place.
        if (name === 'viewChangelog') {
            this.whatsNewOpen = true;
            return;
        }

        if (typeof this.args.onAction === 'function') {
            return this.args.onAction(name, ...params);
        }
    }

    @action closeShortcuts() {
        this.shortcutsOpen = false;
    }

    @action closeWhatsNew() {
        this.whatsNewOpen = false;
    }

    @action openSearch() {
        this.commandPalette.open();
    }

    /** From the account menu on a phone: the organization menu takes its place. */
    @action openOrganizationMenu(menu) {
        menu.close();
        document.querySelector('.fb-top-bar-org-trigger').click();
    }

    /** The menu closed: it opens again without a picker. */
    @action resetPicker() {
        this.picker = null;
    }

    @action togglePicker(name) {
        this.picker = this.picker === name ? null : name;
    }

    /** Escape in a picker: close it and go back to its row. */
    @action closePicker(name) {
        this.picker = null;
        document.querySelector(`[data-account-row="${name}"]`)?.focus();
    }

    @action pickLanguage(locale) {
        this.picker = null;
        this.language.changeLocale(locale);
    }

    @action pickTimezone(timezone) {
        this.picker = null;
        this.currentUser.setOption('timezone', timezone);
        this.runAction('changeTimezone', timezone);
    }

    /** The organization menu is about to open: see who invited this person. */
    @action loadInvitations() {
        this.memberships.loadInvitations();
    }

    @action async joinOrganization(invitation) {
        try {
            await this.memberships.join(invitation);
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action async declineInvitation(invitation) {
        try {
            await this.memberships.decline(invitation);
            this.notifications.success(`Invitation from ${invitation.organization.name} declined`);
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action switchOrganization(menu, organization) {
        menu.close();
        if (!organization.isCurrent) {
            this.runAction('switchOrganization', organization.record);
        }
    }

    /**
     * Light and Dark set the theme. Auto follows the operating system's colour
     * scheme now and is remembered as the person's choice.
     */
    @action changeTheme(value) {
        this.currentUser.setOption('theme-mode', value);
        if (value === 'system') {
            this.theme.setTheme(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        } else {
            this.theme.setTheme(value);
        }
    }

    /** The account menu's Test mode switch, and the chip's Exit. */
    @action toggleSandbox(enabled) {
        if (this.isSwitchingSandbox) return;
        return this.sandbox.toggle.perform(typeof enabled === 'boolean' ? enabled : !this.isSandbox);
    }

    @action openDocs(menu) {
        menu.close();
        this.docsPanel.open('https://www.fleetbase.io/docs', { title: 'Fleetbase Documentation', source: 'account-menu' });
    }

    /**
     * Runs an account menu link. Bound as `(fn this.menuAction menu name params?)`,
     * so a link without params receives the click event in `params`: only an
     * array (or a single non-event value) is passed on.
     */
    @action menuAction(menu, name, params) {
        menu.close();
        this.runAction(name, ...menuParams(params));
    }

    /**
     * Opens an item an extension registered, as the classic header did: a named
     * `action` goes to `@onAction`, otherwise its `onClick` runs or its route
     * opens (`activateItem`); a bare `href` opens in a new tab. A shut one is rendered
     * disabled, so it never gets here.
     */
    @action openRegisteredItem(menu, entry) {
        menu.close();
        const { item } = entry;
        if (typeof item.action === 'string') {
            return this.runAction(item.action, ...menuParams(item.params));
        }

        if (typeof item.onClick !== 'function' && !item.route && item.href) {
            window.open(item.href, item.target || '_blank', 'noopener');
            return;
        }

        return activateItem(this.router, item);
    }
}
