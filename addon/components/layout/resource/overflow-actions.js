import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

/** Humanizes a Font Awesome icon name for a button that has no words of its own. */
function iconLabel(button) {
    const icon = button.querySelector('svg[data-icon]')?.getAttribute('data-icon');
    if (!icon) {
        return null;
    }
    const words = icon.replace(/-/g, ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/** What a folded control is called in the menu. */
export function labelOf(element) {
    const button = element.matches('button') ? element : element.querySelector('button');
    if (!button) {
        return null;
    }
    const text = button.innerText?.trim();
    return text || button.getAttribute('aria-label') || button.getAttribute('title') || iconLabel(button);
}

/**
 * `Layout::Resource::OverflowActions` — the ⋯ menu at the end of a canvas window's
 * header controls. While the controls fit it is hidden; when the window is too
 * narrow for them, secondary buttons fold into it one at a time, the last first,
 * and come back as the window widens. Choosing one in the menu clicks the folded
 * button, so it acts exactly as it would in the header.
 *
 * It watches its row's width and the controls coming and going, measured at most
 * once a frame, not the page.
 *
 * ```hbs
 * <:default>
 *     …header controls…
 *     <Layout::Resource::OverflowActions />
 * </:default>
 * ```
 */
export default class LayoutResourceOverflowActionsComponent extends Component {
    @tracked items = [];

    #row = null;
    #controls = null;
    #folded = [];
    #observer = null;
    #mutations = null;
    #frame = null;

    @action watch(element) {
        this.#controls = element.parentElement;
        // Rendered, the controls and their row are always in the page, and ResizeObserver is in
        // every browser the suite runs in: the guard is for a detached render or FastBoot.
        /* istanbul ignore next */
        this.#row = this.#controls?.parentElement ?? null;
        /* istanbul ignore if */
        if (!this.#row || typeof ResizeObserver === 'undefined') {
            return;
        }
        this.#observer = new ResizeObserver(this.schedule);
        this.#observer.observe(this.#row);
        // Controls coming and going (the selection bar, a loading button) change what fits.
        this.#mutations = new MutationObserver(this.schedule);
        this.#mutations.observe(this.#controls, { childList: true });
        this.schedule();
    }

    @action unwatch() {
        this.#observer?.disconnect();
        this.#mutations?.disconnect();
        if (this.#frame) {
            cancelAnimationFrame(this.#frame);
        }
        this.#unfold();
        this.#observer = this.#mutations = this.#frame = this.#row = this.#controls = null;
    }

    schedule = () => {
        if (this.#frame) {
            return;
        }
        this.#frame = requestAnimationFrame(() => {
            this.#frame = null;
            this.measure();
        });
    };

    /** Fold as few controls as needed for the rest to fit: unfold all, then fold from the end until they do. */
    measure() {
        const controls = this.#controls;
        /* istanbul ignore if -- unwatch (will-destroy) cancels the pending frame and clears the controls before they leave the page */
        if (!controls?.isConnected) {
            return;
        }

        this.#unfold();
        controls.removeAttribute('data-overflowing');
        if (this.#fits()) {
            this.#publish();
            return;
        }

        // The ⋯ trigger takes room of its own once anything folds.
        controls.setAttribute('data-overflowing', '');
        const candidates = this.#candidates();
        for (const element of candidates) {
            this.#fold(element);
            if (this.#fits()) {
                break;
            }
        }
        this.#publish();
    }

    /**
     * The controls that may fold, first to fold first: plain buttons that are not the
     * page's primary action, from the last one in, then the density toggle. Search,
     * dropdown triggers (columns, views, a layout choice) and the primary button stay.
     */
    #candidates() {
        const controls = this.#controls;
        const buttons = [...controls.querySelectorAll(':scope > span.btn-wrapper')].filter(
            (wrapper) => wrapper.querySelector(':scope > button.btn:not(.btn-primary)') && getComputedStyle(wrapper).display !== 'none'
        );
        const density = controls.querySelector(':scope > button.fb-density-toggle');
        return [...buttons.reverse(), ...(density ? [density] : [])];
    }

    /** The controls fit when neither they nor the row they sit in scroll sideways. */
    #fits() {
        const controls = this.#controls;
        const row = this.#row;
        return controls.scrollWidth <= controls.clientWidth + 1 && row.scrollWidth <= row.clientWidth + 1 && !this.#searchSquashed();
    }

    /** A search box narrower than this is too narrow to type in: buttons fold before it gets there. */
    #searchSquashed() {
        const search = this.#controls.querySelector(':scope > input');
        return Boolean(search) && search.offsetWidth < 140;
    }

    #fold(element) {
        element.style.display = 'none';
        element.setAttribute('data-folded', '');
        this.#folded.push(element);
    }

    #unfold() {
        for (const element of this.#folded) {
            element.style.removeProperty('display');
            element.removeAttribute('data-folded');
        }
        this.#folded = [];
    }

    /** The menu lists the folded controls in their header order. */
    #publish() {
        const items = [...this.#folded]
            .reverse()
            .map((element) => {
                const button = element.matches('button') ? element : element.querySelector('button');
                const label = labelOf(element);
                const svg = button?.querySelector('svg[data-icon]');
                return label && button
                    ? { label, icon: svg?.getAttribute('data-icon') ?? null, prefix: svg?.getAttribute('data-prefix') ?? null, disabled: button.disabled, action: () => button.click() }
                    : null;
            })
            .filter(Boolean);

        const same = items.length === this.items.length && items.every((item, index) => item.label === this.items[index].label && item.disabled === this.items[index].disabled);
        if (!same) {
            this.items = items;
        }
    }
}
