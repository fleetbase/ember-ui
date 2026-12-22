import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { guidFor } from '@ember/object/internals';
import { later, cancel, schedule } from '@ember/runloop';
import {
    activateItem,
    activeLock,
    dockEntry,
    hasCommandModifier,
    isDockPinned,
    isOpenUnderLock,
    isRouteActive,
    modifierKeyLabel,
    moveFocus,
    optionalService,
    pinDockLast,
} from '../../utils/shell';
import { currentSettings } from '../../utils/settings-page';

/** How long the pointer rests on a module before "open flyout on hover" opens it. */
export const HOVER_OPEN_DELAY = 150;

/** Auto-hide: how long the pointer rests on the screen edge before the dock slides in. */
export const REVEAL_DELAY = 90;

/** Auto-hide: how long after the pointer (or focus) leaves the dock before it slides away. */
export const HIDE_DELAY = 450;

/**
 * `Layout::Dock` — the canvas shell's icon-only module dock.
 *
 * Modules come from ember-core's `dock` service (`items`, in the user's order,
 * already filtered to what they may see; `lockedIds`). Without that service the
 * dock falls back to `universe.headerMenuItems`, the classic header's source.
 * `@items` overrides both.
 *
 * Each module is an icon button. Its name, ⌘ shortcut and status show in a
 * tooltip beside it, towards the screen's centre, while it is hovered or has
 * keyboard focus (not focus a click or the flyout's close left behind); a
 * press, a scroll, leaving the window or a route change takes it away. They are
 * also its accessible name. The module of the current route is filled in its colour and carries an
 * indicator. Choosing a module navigates to it and opens its flyout of pages
 * (choosing the current one toggles the flyout). Pinned, as it is by default on
 * a wide window (`dock-preferences.isRailPinned`), an opened flyout stays beside
 * the page as a rail until it is closed; the rail can be collapsed to a strip of
 * its pages' icons, a choice it shares with the settings rail
 * (`dock-preferences.settingsRail`) so moving between the two keeps the width.
 *
 * Keyboard: ↑/↓, Home and End move between modules; → opens the focused
 * module's flyout; Escape closes it. ⌘1–⌘9 (Ctrl elsewhere) jump to the first
 * nine modules and ⌘0 opens "All apps" (`Layout::Dock::Apps`): every module the person
 * can open, the ones left out of the dock too, with "Customize dock" at its foot, which
 * opens the customizer as a panel extending from it.
 * A dock taller than the window scrolls.
 *
 * Position (`dock-preferences.position`) puts the dock on the left or right
 * edge; the flyout, settings rail and tooltips open towards the centre, and the
 * canvas moves its content inset to that side (shell.css). With
 * `dock-preferences.autoHide` the dock slides off its edge: resting the pointer
 * on a strip along that edge (or tabbing into the dock) brings it back, and it
 * goes again shortly after the pointer and focus leave, unless its flyout or
 * the customizer is open.
 *
 * Extensions (`DOCK_PINNED_LAST`) always sits last, below every other module.
 *
 * While the console is locked (ember-core's `console-lock`), the modules it keeps
 * shut are greyed out: they open neither their page nor their flyout, and their
 * tooltip says why.
 *
 * The flyout always renders, hidden while closed, because it holds
 * `#sidebar-menu-items`: engines that still use `Layout::YieldSidebar` wormhole
 * their sidebar into it.
 */
export default class LayoutDockComponent extends Component {
    @service router;
    @service universe;
    @service dockPreferences;

    @tracked flyoutId = null;
    @tracked tooltipId = null;
    // Set together with tooltipId; the tooltip renders (and reads it) only once that is set.
    @tracked tooltipAnchor;
    @tracked focusedId = null;
    @tracked isCustomizerOpen = false;
    @tracked isAppsOpen = false;
    // Auto-hide: the dock has been brought in from its edge.
    @tracked isRevealed = false;

    id = guidFor(this);
    hoverTimer = null;
    lastActiveId = null;
    revealTimer = null;
    hideTimer = null;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.onDocumentKeydown);
        // A tooltip never outlives the place it was shown in.
        document.addEventListener('scroll', this.hideTooltip, true);
        window.addEventListener('blur', this.hideTooltip);
        this.router.on('routeDidChange', this, this.onRouteChange);
        this.lastActiveId = this.activeEntry?.id ?? null;
    }

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('keydown', this.onDocumentKeydown);
        document.removeEventListener('scroll', this.hideTooltip, true);
        window.removeEventListener('blur', this.hideTooltip);
        this.router.off('routeDidChange', this, this.onRouteChange);
        cancel(this.hoverTimer);
        cancel(this.revealTimer);
        cancel(this.hideTimer);
    }

    get dock() {
        return optionalService(getOwner(this), 'dock');
    }

    get tooltipElementId() {
        return `${this.id}-tooltip`;
    }

    get entries() {
        let items = this.args.items || (this.dock && this.dock.items) || this.universe.headerMenuItems.filter((item) => !item._isShortcut);
        // A pinned module (Extensions) cannot be removed: one hidden before the pin came back.
        const hiddenPinned = (this.dock?.hiddenItems ?? []).filter((item) => isDockPinned(item.id) && !items.some((shown) => shown.id === item.id));
        if (hiddenPinned.length) {
            items = [...items, ...hiddenPinned];
        }
        const lockedIds = (this.dock && this.dock.lockedIds) || [];
        const modifierKey = modifierKeyLabel();
        const lock = activeLock(getOwner(this));

        return pinDockLast(items, (item) => item.id).map((item, index) => {
            const entry = dockEntry(item, index, { lockedIds, modifierKey });
            entry.isActive = isRouteActive(this.router, entry.route);
            entry.isShut = !isOpenUnderLock(lock, item);
            if (entry.isShut) {
                entry.status = { tone: 'warn', text: lock.reason || 'Not available' };
                entry.badge = null;
                entry.shortcut = null;
                entry.label = `${entry.title}, ${entry.status.text}`;
            }
            return entry;
        });
    }

    /** Modules the person can open that are not in the dock ("More apps" in All apps). */
    get moreEntries() {
        const shown = new Set(this.entries.map((entry) => entry.id));
        const lock = activeLock(getOwner(this));
        return (this.dock?.hiddenItems ?? [])
            .filter((item) => !shown.has(item.id))
            .map((item) => {
                const entry = dockEntry(item, Infinity);
                entry.isActive = isRouteActive(this.router, entry.route);
                entry.isShut = !isOpenUnderLock(lock, item);
                if (entry.isShut) {
                    entry.status = { tone: 'warn', text: lock.reason || 'Not available' };
                }
                return entry;
            });
    }

    /** Every module the person can open: the dock's, then those left out of it. */
    get allEntries() {
        return [...this.entries, ...this.moreEntries];
    }

    /** The current module, in the dock or not: its menu shows either way (pinned as the rail, or opened). */
    get activeEntry() {
        return this.allEntries.find((entry) => entry.isActive) || null;
    }

    get isPinned() {
        return this.dockPreferences.isRailPinned;
    }

    /** The current module's pinned menu is open beside the page. */
    get showsRail() {
        return this.isPinned && this.dockPreferences.railOpen && !this.showsSettingsRail;
    }

    /**
     * On a settings page (B1), its settings: the current module's, or those of a
     * settings scope that belongs to no module (`registerSettingsScope`), such as
     * the console's organization settings or the account. The settings rail lists
     * their pages. Null elsewhere, or for a module that registers none.
     */
    get settings() {
        return currentSettings(this.universe, this.router, this.activeEntry, optionalService(getOwner(this), 'abilities'));
    }

    get showsSettingsRail() {
        return this.settings !== null;
    }

    /**
     * The module whose pages the flyout shows: the one opened, else (pinned and
     * open) the current one, unless the settings rail takes the rail's place.
     */
    get flyoutEntry() {
        const entry = this.flyoutId ? this.allEntries.find(({ id }) => id === this.flyoutId) : this.showsRail ? this.activeEntry : null;
        return entry && !entry.isShut ? entry : null;
    }

    /** The menus' shared choice: the whole menu, or a strip of its pages' icons (the settings rail's too). */
    get isMenuCollapsed() {
        return this.dockPreferences.settingsRail === 'collapsed';
    }

    /** The pinned menu takes only the strip's room, even while a whole menu is open over it. */
    get isRailCollapsed() {
        return this.isPinned && this.isMenuCollapsed;
    }

    /** The menu shows as its strip: the rail itself, not a menu opened over it. */
    get isFlyoutCollapsed() {
        return this.isRailCollapsed && this.flyoutId === null;
    }

    /** A module's menu is open over the settings rail. */
    get coversSettingsRail() {
        return this.showsSettingsRail && this.isFlyoutOpen;
    }

    get isFlyoutOpen() {
        return this.flyoutEntry !== null;
    }

    /** The engine sidebar wormholed into the flyout belongs to the current module only. */
    get showsAdapter() {
        const active = this.activeEntry;
        return this.isFlyoutOpen && active !== null && this.flyoutEntry.id === active.id;
    }

    get tooltipEntry() {
        return this.entries.find((entry) => entry.id === this.tooltipId) || null;
    }

    /** The one module button in the tab order: the focused, else the current, else the first. */
    get tabbableId() {
        const entries = this.entries;
        if (entries.some((entry) => entry.id === this.focusedId)) {
            return this.focusedId;
        }

        const active = this.activeEntry;
        if (active) {
            return active.id;
        }

        return entries.length ? entries[0].id : null;
    }

    get isAutoHide() {
        return this.dockPreferences.autoHide;
    }

    /**
     * Auto-hide: whether the dock is in view (always, without auto-hide). A
     * flyout opened from it keeps it in; a pinned rail alone does not.
     */
    get isShown() {
        return !this.isAutoHide || this.isRevealed || this.flyoutId !== null || this.isCustomizerOpen || this.isAppsOpen;
    }

    /** The side tooltips open on: towards the screen's centre. */
    get tooltipSide() {
        return this.dockPreferences.position === 'right' ? 'left' : 'right';
    }

    get dockClass() {
        const { position, size } = this.dockPreferences;
        return [
            'fb-dock fb-chrome-surface',
            `is-${position}`,
            `is-${size}`,
            this.dockPreferences.showBadges ? 'shows-badges' : '',
            this.isCustomizerOpen ? 'is-customizing' : '',
            this.isAutoHide ? 'is-auto-hide' : '',
            this.isShown ? '' : 'is-tucked',
        ]
            .filter(Boolean)
            .join(' ');
    }

    get edgeElementId() {
        return `${this.id}-edge`;
    }

    /**
     * Auto-hide: the pointer reached the dock's edge; it slides in once the
     * pointer rests there. The strip stays while the dock is in, and the
     * pointer on it keeps the dock in, so it never flickers there.
     */
    @action onEdgeEnter() {
        cancel(this.hideTimer);
        cancel(this.revealTimer);
        if (!this.isRevealed) {
            this.revealTimer = later(this, this.reveal, REVEAL_DELAY);
        }
    }

    /**
     * Leaving the strip towards the centre (the way to the dock) brings the
     * dock in at once; leaving it any other way before the delay is a pointer
     * passing by, and the dock stays out.
     */
    @action onEdgeLeave(event) {
        const pending = this.revealTimer !== null;
        cancel(this.revealTimer);
        this.revealTimer = null;
        const rect = event.currentTarget.getBoundingClientRect();
        const inward = this.dockPreferences.position === 'right' ? event.clientX < rect.left : event.clientX > rect.right;
        if (pending && !this.isRevealed && inward) {
            this.reveal();
        }
        this.scheduleHide();
    }

    @action reveal() {
        this.revealTimer = null;
        cancel(this.hideTimer);
        this.isRevealed = true;
    }

    /** Auto-hide: slides the dock away shortly, unless the pointer or focus comes back first. */
    @action scheduleHide() {
        if (!this.isAutoHide) {
            return;
        }

        cancel(this.hideTimer);
        this.hideTimer = later(
            this,
            () => {
                const nav = document.getElementById(this.id);
                const edge = document.getElementById(this.edgeElementId);
                if ((nav && (nav.matches(':hover') || nav.contains(document.activeElement))) || (edge && edge.matches(':hover'))) {
                    return;
                }
                this.isRevealed = false;
                this.hideTooltip();
            },
            HIDE_DELAY
        );
    }

    @action onDockEnter() {
        if (this.isAutoHide) {
            this.reveal();
        }
    }

    @action onDockLeave() {
        this.hideTooltip();
        this.scheduleHide();
    }

    @action onDockFocusIn() {
        if (this.isAutoHide) {
            this.reveal();
        }
    }

    @action onDockFocusOut(event) {
        if (!event.currentTarget.contains(event.relatedTarget)) {
            this.scheduleHide();
        }
    }

    /**
     * Choosing a module that is not current navigates to it and opens its
     * flyout. Choosing the current module only toggles its flyout (a collapsed
     * rail opens whole over its strip), so it never pulls the user out of the
     * page they are on.
     */
    @action activate(entry) {
        if (entry.isShut) {
            return;
        }

        if (entry.isActive) {
            if (this.flyoutId === entry.id) {
                this.flyoutId = null;
            } else if (this.flyoutId === null && this.showsRail && !this.isRailCollapsed) {
                this.dockPreferences.update('railOpen', false);
            } else {
                this.openFlyout(entry);
            }
            return;
        }

        this.flyoutId = entry.id;
        activateItem(this.router, entry.item);
    }

    /**
     * Pinned, the rail follows the current module: once the user lands in
     * another module, however they got there (dock, taskbar, palette, a link),
     * a module opened over the rail gives way and the rail shows the new
     * module's pages. Moving within the module keeps it open.
     */
    @action onRouteChange() {
        this.hideTooltip();
        const activeId = this.activeEntry?.id ?? null;
        const moduleChanged = activeId !== this.lastActiveId;
        this.lastActiveId = activeId;
        if (this.isPinned && this.flyoutId !== null && (moduleChanged || this.flyoutId === activeId)) {
            // The menu opened is the one landed in: it stays, as the rail.
            if (this.flyoutId === activeId && !this.dockPreferences.railOpen) {
                this.dockPreferences.update('railOpen', true);
            }
            this.flyoutId = null;
        }
    }

    /** Pinned, the current module's menu opens as the rail; any other opens over the page (or the rail). */
    @action openFlyout(entry) {
        if (entry.isShut) {
            return;
        }

        if (this.isPinned && !this.dockPreferences.railOpen && !this.showsSettingsRail && entry.id === this.activeEntry?.id) {
            this.dockPreferences.update('railOpen', true);
            this.flyoutId = null;
            return;
        }

        this.flyoutId = entry.id;
    }

    /**
     * Closes the flyout and returns focus to its module. Closing the rail
     * keeps it pinned: opened again, it is the rail again. Closing a module
     * opened over the rail goes back to the rail.
     */
    @action closeFlyout() {
        const entry = this.flyoutEntry;
        if (this.flyoutId) {
            this.flyoutId = null;
        } else {
            this.dockPreferences.update('railOpen', false);
        }
        // Back to its dock button; a module left out of the dock has none, so to "All apps".
        (document.querySelector(`[data-dock-item="${entry.id}"]`) ?? document.querySelector('[data-dock-item="__all-apps"]')).focus();
    }

    /** Pinning the current module's flyout makes it the rail itself, not a module opened over it. Unpinned, it stays open over the page. */
    @action togglePin() {
        // The pin is in the header of an open menu, so there is one.
        const openId = this.flyoutEntry.id;
        this.dockPreferences.toggle('pinRail');
        if (!this.isPinned) {
            this.flyoutId = openId;
            return;
        }

        if (this.isPinned && this.flyoutId !== null && this.flyoutId === this.activeEntry?.id) {
            this.flyoutId = null;
        }
    }

    /** Collapses the current module's menu to its icons, which stay: it is pinned with them. Again brings the menu back. */
    @action toggleFlyoutCollapsed() {
        if (this.isFlyoutCollapsed) {
            this.dockPreferences.update('settingsRail', 'open');
            return;
        }

        this.dockPreferences.update('settingsRail', 'collapsed');
        // Already pinned, by default or by choice, it only has to be open; the default is not made a choice.
        this.dockPreferences.update(this.isPinned ? 'railOpen' : 'pinRail', true);
        this.flyoutId = null;
    }

    @action showTooltip(entry, event) {
        this.tooltipId = entry.id;
        this.tooltipAnchor = event.currentTarget;
    }

    @action hideTooltip() {
        // Called on every scroll: only a shown tooltip changes state.
        if (this.tooltipId !== null) {
            this.tooltipId = null;
            this.tooltipAnchor = null;
        }
    }

    @action onPointerEnter(entry, event) {
        this.showTooltip(entry, event);
        if (this.dockPreferences.openOnHover) {
            cancel(this.hoverTimer);
            this.hoverTimer = later(this, this.openFlyout, entry, HOVER_OPEN_DELAY);
        }
    }

    @action onPointerLeave() {
        cancel(this.hoverTimer);
        this.hideTooltip();
    }

    /**
     * Hides the module's tooltip when it loses focus. Deferred to the end of
     * the run loop: removing a focused module from the dock blurs it in the
     * middle of rendering, where tracked state must not change. Only that
     * module's tooltip is hidden, so moving focus never hides the next one.
     */
    @action onBlur(entry) {
        schedule('actions', this, () => {
            if (this.tooltipId === entry.id) {
                this.hideTooltip();
            }
        });
    }

    /**
     * Keyboard focus shows the module's tooltip; focus a click or the flyout's
     * close leaves behind does not, or the tooltip would stay after the pointer has gone.
     */
    @action onFocus(entry, event) {
        this.focusedId = entry.id;
        const target = event.currentTarget;
        let visible = true;
        try {
            visible = target.matches(':focus-visible');
        } catch {
            // A browser without :focus-visible shows it on every focus.
        }
        if (visible) {
            this.showTooltip(entry, event);
        }
    }

    @action onKeydown(event) {
        const steps = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity };
        if (event.key in steps) {
            event.preventDefault();
            moveFocus(event.currentTarget.querySelectorAll('[data-dock-item]'), steps[event.key]);
            return;
        }

        const id = event.target.getAttribute('data-dock-item');
        const entry = this.entries.find((candidate) => candidate.id === id);
        if (event.key === 'ArrowRight' && entry) {
            event.preventDefault();
            this.openFlyout(entry);
            this.hideTooltip();
        } else if (event.key === 'Escape') {
            this.hideTooltip();
            if (this.flyoutId) {
                this.closeFlyout();
            }
        }
    }

    @action onDocumentKeydown(event) {
        if (!hasCommandModifier(event) || event.altKey || event.shiftKey || !/^[0-9]$/.test(event.key)) {
            return;
        }

        event.preventDefault();
        if (event.key === '0') {
            this.toggleApps();
            return;
        }

        const entry = this.entries[Number(event.key) - 1];
        if (entry && !entry.isShut) {
            activateItem(this.router, entry.item);
        }
    }

    @action toggleApps() {
        if (this.isAppsOpen) {
            this.closeApps();
        } else {
            this.isAppsOpen = true;
        }
    }

    /** All apps closes with the customizer that extends from it. */
    @action closeApps() {
        this.isAppsOpen = false;
        this.isCustomizerOpen = false;
        this.scheduleHide();
    }

    /** From All apps: any module opens as if chosen in the dock, its menu with it; the current one toggles its menu. */
    @action openApp(entry) {
        this.isAppsOpen = false;
        this.isCustomizerOpen = false;
        this.activate(entry);
        this.scheduleHide();
    }

    /** The customizer opens as a panel beside All apps, which stays open; again closes it. */
    @action openCustomizer() {
        this.isAppsOpen = true;
        this.isCustomizerOpen = !this.isCustomizerOpen;
    }

    @action closeCustomizer() {
        this.isCustomizerOpen = false;
        this.scheduleHide();
    }
}
