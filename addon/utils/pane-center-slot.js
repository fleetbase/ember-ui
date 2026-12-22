import { tracked } from '@glimmer/tracking';
import { rootInstanceOf } from './split-pane';

/**
 * Where a split pane's page puts its centred chrome (its view switch): the main canvas's
 * top row, not the pane's own, which sits inside the right window. There is one view
 * switch at the top: the main window's while it is focused (LEFT PANE), the pane's while
 * the pane is (RIGHT PANE).
 *
 * `Layout::Canvas::Split` draws the pane's place in the main canvas's centre slot and
 * lends it to the pane instance here; `Layout::Canvas::CenterSlot` and
 * `Layout::Resource::LayoutSwitch` in the pane render into it. The element follows it as
 * it comes and goes.
 */
class PaneCenterSlot {
    @tracked element = null;
}

const SLOTS = new WeakMap();

function slotOf(owner) {
    const root = rootInstanceOf(owner);
    if (!root || typeof root !== 'object') {
        return null;
    }
    let slot = SLOTS.get(root);
    if (!slot) {
        slot = new PaneCenterSlot();
        SLOTS.set(root, slot);
    }
    return slot;
}

/**
 * The element lent to an owner's (pane) instance for its centred chrome, or null.
 *
 * @param {Object} owner
 * @returns {HTMLElement|null}
 */
export function paneCenterSlot(owner) {
    return slotOf(owner)?.element ?? null;
}

/**
 * Lend `element` to an owner's (pane) instance, or take it back with null.
 *
 * @param {Object} owner
 * @param {HTMLElement|null} element
 */
export function setPaneCenterSlot(owner, element) {
    const slot = slotOf(owner);
    if (slot && slot.element !== element) {
        slot.element = element;
    }
}
