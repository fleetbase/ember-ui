/** Gap between an icon of a collapsed menu and its tooltip, in px: the dock's own. */
const GAP = 10;

/**
 * Tooltips for a menu collapsed to its icons: the name of any `[data-tip]`
 * inside `container` (and, dimmed after it, its `data-tip-note`) beside it, at
 * once, while it is hovered or has keyboard focus. It looks like the dock's own
 * tooltip, and opens away from the screen edge the menu is on.
 *
 * It is placed in the body, because the menu clips what leaves it. The icon's
 * `aria-label` is its accessible name, so the tooltip is hidden from screen readers.
 *
 * Returns a function that stops watching.
 */
export default function stripTooltips(container) {
    let anchor = null;
    let tooltip = null;

    const hide = () => {
        tooltip?.remove();
        tooltip = null;
        anchor = null;
    };

    const show = (element) => {
        if (element === anchor) {
            return;
        }

        hide();
        anchor = element;
        tooltip = document.createElement('div');
        tooltip.className = 'fb-dock-tooltip is-strip';
        tooltip.setAttribute('aria-hidden', 'true');
        tooltip.dataset.testStripTooltip = '';
        const name = document.createElement('strong');
        name.className = 'fb-dock-tooltip-name';
        name.textContent = element.dataset.tip;
        tooltip.append(name);
        if (element.dataset.tipNote) {
            const note = document.createElement('span');
            note.className = 'fb-dock-tooltip-status';
            note.textContent = element.dataset.tipNote;
            tooltip.append(note);
        }

        const rect = element.getBoundingClientRect();
        const onRight = rect.left + rect.width / 2 > window.innerWidth / 2;
        tooltip.classList.add(onRight ? 'is-left' : 'is-right');
        tooltip.style.top = `${rect.top + rect.height / 2}px`;
        tooltip.style.left = `${onRight ? rect.left - GAP : rect.right + GAP}px`;
        document.body.append(tooltip);
    };

    const tipOf = (event) => event.target.closest?.('[data-tip]') ?? null;
    const onOver = (event) => {
        const element = tipOf(event);
        if (element) {
            show(element);
        } else {
            hide();
        }
    };
    const onFocus = (event) => {
        const element = tipOf(event);
        // Not for the focus a click leaves behind.
        if (element?.matches(':focus-visible')) {
            show(element);
        }
    };

    container.addEventListener('pointerover', onOver);
    container.addEventListener('pointerleave', hide);
    container.addEventListener('pointerdown', hide);
    container.addEventListener('click', hide);
    container.addEventListener('focusin', onFocus);
    container.addEventListener('focusout', hide);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);

    return () => {
        hide();
        container.removeEventListener('pointerover', onOver);
        container.removeEventListener('pointerleave', hide);
        container.removeEventListener('pointerdown', hide);
        container.removeEventListener('click', hide);
        container.removeEventListener('focusin', onFocus);
        container.removeEventListener('focusout', hide);
        document.removeEventListener('scroll', hide, true);
        window.removeEventListener('blur', hide);
    };
}
