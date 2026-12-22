import { tracked } from '@glimmer/tracking';
import { rootInstanceOf } from './split-pane';

/**
 * Where a page's window controls go (`Layout::Window::Controls`): the slot in
 * its window's bar, between the title and the system controls. Each
 * application instance has one, so a page in the split's right window fills
 * its pane header, never the main window's bar.
 *
 * `Layout::Window` (main instance) and `Layout::Canvas::Split` (for the pane
 * instance) register their slot element; the controls follow it as it comes
 * and goes, so a page that claims its frame after it renders still lands in
 * the bar.
 */
class WindowControlsSlot {
    @tracked element = null;
}

const SLOTS = new WeakMap();

/**
 * The slot holder of an owner's application instance, or null without one.
 *
 * @param {Object} owner Any owner: an engine answers for its application instance
 * @returns {WindowControlsSlot|null}
 */
export function windowControlsSlot(owner) {
    const root = rootInstanceOf(owner);
    if (!root || typeof root !== 'object') {
        return null;
    }

    let slot = SLOTS.get(root);
    if (!slot) {
        slot = new WindowControlsSlot();
        SLOTS.set(root, slot);
    }
    return slot;
}

/**
 * Make `element` the slot of an owner's instance.
 *
 * @param {Object} owner
 * @param {HTMLElement|null} element
 */
export function setWindowControlsSlot(owner, element) {
    const slot = windowControlsSlot(owner);
    if (slot && slot.element !== element) {
        slot.element = element;
    }
}

/**
 * Forget `element` as an owner's slot, unless another has taken its place.
 *
 * @param {Object} owner
 * @param {HTMLElement} element
 */
export function clearWindowControlsSlot(owner, element) {
    const slot = windowControlsSlot(owner);
    if (slot && slot.element === element) {
        slot.element = null;
    }
}
