import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { guidFor } from '@ember/object/internals';
import { schedule } from '@ember/runloop';
import { modifier } from 'ember-modifier';
import { hasMethod, isDockPinned, modifierKeyLabel, optionalService, pinDockLast } from '../../utils/shell';

export const PERSONAL = 'personal';

/** How long a row takes to slide to its new place, in ms. */
export const REORDER_DURATION = 220;

function prefersReducedMotion() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * `Layout::DockCustomizer` — choose, order and lock the dock's modules (K6).
 *
 * People reorder the dock (drag, the ↑/↓ buttons, or Alt+↑/↓ on a row), remove
 * modules to "All apps" and add them back. Changes are a draft until Done;
 * Cancel and Escape discard them. Locked modules — set by an admin for the
 * person's role — cannot be removed. Extensions (`DOCK_PINNED_LAST`) is pinned
 * to the bottom: it cannot be removed, dragged or moved, and everything else stays above it.
 *
 * Rows are keyed by module id, so a row keeps its element while the list sorts
 * under a drag (re-rendering it would end the browser's drag). Every reorder
 * slides the rows to their new places (FLIP), unless reduced motion is asked for.
 *
 * When `dock.canManageRoles`, a role picker switches the draft from "Just for
 * me" to a role's default dock (`dock.roleDefaults(roleId)` →
 * `{ order, locked }`), where each module also gets a lock toggle; Done saves it
 * with `dock.setRoleDefaults(roleId, { order, locked })`. Roles come from
 * `@roles` (`[{ id, name }]`) or `dock.roles`.
 *
 * The behaviour toggles (badges, open on hover, pinned rail, position, size)
 * belong to `dock-preferences` and apply immediately, so the dock behind the
 * dialog previews them.
 *
 * Everything that changes the dock itself needs ember-core's `dock` service;
 * without it the dialog says so and offers only the behaviour toggles.
 */
export default class LayoutDockCustomizerComponent extends Component {
    @service dockPreferences;

    @tracked mode = PERSONAL;
    // Filled by load() from the constructor; read only when the dock service exists.
    @tracked order;
    @tracked locked;
    @tracked dragId = null;

    id = guidFor(this);
    initialOrder = [];
    listElement = null;

    /** Keeps the "In the dock" list, whose rows a reorder animates. */
    registerList = modifier((element) => {
        this.listElement = element;
        return () => {
            this.listElement = null;
        };
    });

    constructor() {
        super(...arguments);
        this.load();
    }

    get dock() {
        return optionalService(getOwner(this), 'dock');
    }

    get titleId() {
        return `${this.id}-title`;
    }

    get isRoleMode() {
        return this.mode !== PERSONAL;
    }

    get canManageRoles() {
        return Boolean(this.dock && this.dock.canManageRoles);
    }

    get roles() {
        return this.args.roles || (this.dock && this.dock.roles) || [];
    }

    get firstShortcut() {
        return `${modifierKeyLabel()}1`;
    }

    get allAppsShortcut() {
        return `${modifierKeyLabel()}0`;
    }

    get canReset() {
        return !this.isRoleMode && hasMethod(this.dock, 'resetToDefault');
    }

    /** Every module the dock knows about, visible or hidden, by id. */
    get modules() {
        const modules = new Map();
        for (const item of [...(this.dock.items || []), ...(this.dock.hiddenItems || [])]) {
            modules.set(item.id, item);
        }
        return modules;
    }

    get inDock() {
        const modules = this.modules;
        const modifierKey = modifierKeyLabel();

        const ids = this.order.filter((id) => modules.has(id));
        const lastMovable = ids.filter((id) => !isDockPinned(id)).length - 1;

        return ids.map((id, index) => ({
            id,
            item: modules.get(id),
            shortcut: index < 9 ? `${modifierKey}${index + 1}` : null,
            isLocked: this.locked.includes(id),
            isPinned: isDockPinned(id),
            isFirst: index === 0,
            isLast: index >= lastMovable,
            isDragging: this.dragId === id,
        }));
    }

    get available() {
        return [...this.modules.values()].filter((item) => !this.order.includes(item.id));
    }

    /** (Re)reads the draft from the dock: the person's own dock, or the selected role's default. */
    load() {
        if (!this.dock) {
            return;
        }

        if (this.isRoleMode) {
            // A role's saved default may name modules that are no longer installed.
            const modules = this.modules;
            const defaults = (hasMethod(this.dock, 'roleDefaults') && this.dock.roleDefaults(this.mode)) || {};
            this.order = pinDockLast((defaults.order || []).filter((id) => modules.has(id)));
            this.locked = (defaults.locked || []).filter((id) => modules.has(id));
        } else {
            const pinnedHidden = (this.dock.hiddenItems || []).map((item) => item.id).filter((id) => isDockPinned(id));
            this.order = pinDockLast([...(this.dock.items || []).map((item) => item.id), ...pinnedHidden]);
            this.locked = [...(this.dock.lockedIds || [])];
        }

        this.initialOrder = [...this.order];
    }

    @action selectMode(event) {
        this.mode = event.target.value;
        this.load();
    }

    @action focusFirst(element) {
        element.querySelector('button, select, input').focus();
    }

    /** Moves a module by `offset` places, never onto or past a pinned one. */
    move(id, offset) {
        if (isDockPinned(id)) {
            return;
        }

        const order = [...this.order];
        const from = order.indexOf(id);
        const movable = order.filter((candidate) => !isDockPinned(candidate)).length;
        const to = Math.min(Math.max(from + offset, 0), movable - 1);
        if (to === from) {
            return;
        }
        order.splice(from, 1);
        order.splice(to, 0, id);
        this.reorder(order, id);
    }

    /**
     * Sets the order, sliding each row from where it was to where it lands
     * (FLIP). `movedId`, the row moved by ↑/↓, also gets a brief lift so the
     * move reads at a glance.
     */
    reorder(order, movedId = null) {
        const before = this.#rowRects();
        this.order = order;
        if (!before || prefersReducedMotion()) {
            return;
        }

        schedule('afterRender', this, this.#slide, before, movedId);
    }

    #rows() {
        // A reorder comes only from the list's own rows and buttons, rendered with it.
        /* istanbul ignore next */
        return this.listElement ? [...this.listElement.querySelectorAll('[data-dock-row]')] : [];
    }

    #rowRects() {
        const rows = this.#rows();
        // A reorder needs a row to start it (its buttons, keys or drag), and a dragged row removed mid-drag sends no dragend.
        /* istanbul ignore if */
        if (rows.length === 0) {
            return null;
        }
        return new Map(rows.map((row) => [row.getAttribute('data-dock-row'), row.getBoundingClientRect().top]));
    }

    #slide(before, movedId) {
        for (const row of this.#rows()) {
            const id = row.getAttribute('data-dock-row');
            const dy = before.has(id) ? before.get(id) - row.getBoundingClientRect().top : 0;
            if (dy === 0 || typeof row.animate !== 'function') {
                continue;
            }

            const lifted = id === movedId;
            row.animate(
                [
                    { transform: `translateY(${dy}px)${lifted ? ' scale(1.02)' : ''}`, zIndex: lifted ? 1 : 0 },
                    { transform: 'none', zIndex: lifted ? 1 : 0 },
                ],
                { duration: REORDER_DURATION, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
            );
            if (lifted) {
                // Restarted on the next frame when the same row moves again.
                row.classList.remove('is-moved');
                window.requestAnimationFrame(() => row.classList.add('is-moved'));
            }
        }
    }

    @action moveUp(id) {
        this.move(id, -1);
    }

    @action moveDown(id) {
        this.move(id, 1);
    }

    @action onRowKeydown(id, event) {
        if (!event.altKey) {
            return;
        }

        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            this.move(id, event.key === 'ArrowUp' ? -1 : 1);
        }
    }

    @action remove(id) {
        if (isDockPinned(id) || (!this.isRoleMode && this.locked.includes(id))) {
            return;
        }

        this.order = this.order.filter((candidate) => candidate !== id);
        this.locked = this.locked.filter((candidate) => candidate !== id);
    }

    @action add(id) {
        this.order = pinDockLast([...this.order, id]);
    }

    @action toggleLock(id) {
        this.locked = this.locked.includes(id) ? this.locked.filter((candidate) => candidate !== id) : [...this.locked, id];
    }

    /* A drag sorts the list as it goes: each row the dragged one passes over makes
       room for it (dragged down it lands after the row, up before it), so the list
       shows where it will drop. A drag abandoned (Escape, dropped outside) puts the
       list back as it was. */
    #orderBeforeDrag = null;
    #lastTarget = null;
    #dropped = false;

    @action dragStart(id, event) {
        if (isDockPinned(id)) {
            event.preventDefault();
            return;
        }
        this.dragId = id;
        this.#orderBeforeDrag = [...this.order];
        this.#lastTarget = null;
        this.#dropped = false;
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', id);
        }
    }

    @action dragOver(targetId, event) {
        event.preventDefault();
        if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'move';
        }
        this.#moveOnto(targetId);
    }

    @action drop(targetId, event) {
        event.preventDefault();
        this.#moveOnto(targetId);
        this.#dropped = Boolean(this.dragId);
        this.dragId = null;
    }

    @action dragEnd() {
        if (this.dragId && !this.#dropped && this.#orderBeforeDrag) {
            this.reorder(this.#orderBeforeDrag);
        }
        this.dragId = null;
        this.#orderBeforeDrag = null;
        this.#lastTarget = null;
    }

    #moveOnto(targetId) {
        const dragId = this.dragId;
        if (!dragId || targetId === this.#lastTarget) {
            return;
        }
        this.#lastTarget = targetId;
        // Nothing lands below a pinned module.
        if (dragId === targetId || isDockPinned(targetId)) {
            return;
        }

        const after = this.order.indexOf(dragId) < this.order.indexOf(targetId);
        const order = this.order.filter((id) => id !== dragId);
        order.splice(order.indexOf(targetId) + (after ? 1 : 0), 0, dragId);
        this.reorder(order);
    }

    @action setPreference(key, value) {
        this.dockPreferences.update(key, value);
    }

    @action togglePreference(key) {
        this.dockPreferences.toggle(key);
    }

    @action reset() {
        this.dock.resetToDefault();
        this.load();
    }

    @action save() {
        if (this.dock) {
            if (this.isRoleMode) {
                this.dock.setRoleDefaults(this.mode, { order: pinDockLast([...this.order]), locked: [...this.locked] });
            } else {
                for (const id of this.order.filter((candidate) => !this.initialOrder.includes(candidate))) {
                    this.dock.show(id);
                }
                for (const id of this.initialOrder.filter((candidate) => !this.order.includes(candidate))) {
                    this.dock.hide(id);
                }
                this.dock.reorder(pinDockLast([...this.order]));
            }
        }

        this.close();
    }

    @action close() {
        if (typeof this.args.onClose === 'function') {
            this.args.onClose();
        }
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.close();
        }
    }
}
