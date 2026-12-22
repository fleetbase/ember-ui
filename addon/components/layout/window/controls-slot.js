import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { next } from '@ember/runloop';

/** A title kept at least this wide (or whole, if shorter) before the controls fold into ⋯. */
export const MIN_TITLE_WIDTH = 96;

/**
 * The slot a window bar or a split pane header offers a page's controls
 * (`Layout::Window::Controls`), with the ⋯ they fold into when they do not
 * fit beside a readable title: ⋯ opens them as a menu under it.
 *
 * Whether they fit is measured, not guessed from a breakpoint, as the bar
 * resizes and as the controls change; they unfold once the bar has the room
 * they needed.
 *
 * @argument {Function} onInsert  Called with the slot element once it is in the DOM.
 * @argument {Function} onDestroy Called with it as it leaves.
 */
export default class LayoutWindowControlsSlotComponent extends Component {
    @tracked isOpen = false;
    @tracked isFolded = false;

    /** The bar width the controls needed when they folded. */
    #needed = 0;
    #resizeObserver = null;
    #mutationObserver = null;

    @action toggle() {
        this.isOpen = !this.isOpen;
    }

    @action onKeydown(event) {
        if (event.key === 'Escape' && this.isOpen) {
            event.preventDefault();
            this.isOpen = false;
            event.currentTarget.querySelector('.fb-window-overflow-toggle').focus();
        }
    }

    /** Closes the menu when the focus or a click leaves it. */
    @action onFocusOut(event) {
        if (!this.isOpen || event.currentTarget.contains(event.relatedTarget)) {
            return;
        }
        // A focused control a render removes fires focusout during that render, where state cannot change.
        next(() => {
            if (!this.isDestroying && !this.isDestroyed) {
                this.isOpen = false;
            }
        });
    }

    // ── Folding ──────────────────────────────────────────────────────────

    @action observe(element) {
        const bar = element.closest('.fb-window-bar, .fb-pane-header');
        const slot = element.querySelector('.fb-window-controls');
        const measure = () => this.#measure(bar, element, slot);
        this.#resizeObserver = new ResizeObserver(measure);
        this.#resizeObserver.observe(bar);
        // The controls arriving, leaving or changing (a longer label) can tip it too.
        this.#mutationObserver = new MutationObserver(measure);
        this.#mutationObserver.observe(slot, { childList: true, subtree: true, characterData: true });
    }

    @action unobserve() {
        this.#resizeObserver.disconnect();
        this.#mutationObserver.disconnect();
    }

    #measure(bar, element, slot) {
        if (this.isDestroying || this.isDestroyed) {
            return;
        }
        if (this.isFolded) {
            if (bar.clientWidth >= this.#needed) {
                this.#setFolded(element, false);
                // Unfolded, they are measured again: what changed while folded may fold them back.
                this.#measure(bar, element, slot);
            }
            return;
        }
        if (!slot.childElementCount) {
            return;
        }
        const title = bar.querySelector('.fb-window-title, .fb-pane-header-title');
        const titleDeficit = Math.max(0, Math.min(title.scrollWidth, MIN_TITLE_WIDTH) - title.clientWidth);
        const overflow = Math.max(0, bar.scrollWidth - bar.clientWidth);
        if (titleDeficit > 0 || overflow > 0) {
            this.#needed = bar.clientWidth + titleDeficit + overflow;
            this.#setFolded(element, true);
        }
    }

    /** Set on the element at once, so the next measure sees it; tracked for the template. */
    #setFolded(element, folded) {
        element.classList.toggle('is-folded', folded);
        this.isFolded = folded;
        if (!folded) {
            this.isOpen = false;
        }
    }
}
