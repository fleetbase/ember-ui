import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { next, scheduleOnce } from '@ember/runloop';
import { sheetStack } from '../utils/sheet-stack';

export const FLYOUT_WIDTH = 372;
const GAP = 12;
const INSET = 16;
const EDGE = 12;

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Where a fly-out goes: on the sheet's left when there is room, else on its right, else over it.
 *
 * @param {{ left: Number, top: Number, right: Number, bottom: Number, width: Number, height: Number }} sheet
 * @param {Number} width The fly-out's width
 * @param {{ left: Number, right: Number }} area What the page's own chrome leaves free, viewport px
 * @returns {{ left: Number, top: Number, width: Number, height: Number, isOver: Boolean }}
 */
export function flyoutBox(sheet, width, area) {
    const beside = { top: sheet.top + INSET, width, height: Math.max(0, sheet.height - INSET * 2), isOver: false };
    if (sheet.left - GAP - width >= area.left) {
        return { ...beside, left: sheet.left - GAP - width };
    }
    if (sheet.right + GAP + width <= area.right) {
        return { ...beside, left: sheet.right + GAP };
    }
    return { left: sheet.left, top: sheet.top, width: sheet.width, height: sheet.height, isOver: true };
}

/**
 * `SheetFlyout`: a panel that opens beside the `Sheet` it is used in, for what deserves more
 * room than a row of it (a stop, a chat, an order's items). The sheet stays in use.
 *
 * ```hbs
 * <SheetFlyout @title="Holland Village" @onClose={{this.close}}>
 *     <:lead>…</:lead> <:badge>…</:badge>
 *     <:body>…</:body>
 *     <:footer>…</:footer>
 * </SheetFlyout>
 * ```
 *
 * - `@title`, `@onClose`
 * - `@width` px (372)
 * - `@bodyClass`
 *
 * It follows the sheet as its window moves, resizes, or is minimized. With no room on either
 * side (a phone, a narrow window) it covers the sheet and has a back button. ⤢ takes it off
 * the sheet: it is then dragged by its header and resized from its corner. Escape closes it
 * before the sheet.
 */
export default class SheetFlyoutComponent extends Component {
    @tracked host = null;
    @tracked placement = null;
    @tracked popped = null;
    @tracked isAway = false;

    id = guidFor(this);
    /** The front of the sheet stack: the last sheet opened at depth 0 answers Escape. */
    depth = 0;
    #sheet = null;
    #element = null;
    #previousFocus = null;
    #resizes = null;
    #mutations = null;
    #drag = null;

    get titleId() {
        return `${this.id}-title`;
    }

    get isPopped() {
        return this.popped !== null && !this.isOver;
    }

    get isOver() {
        return this.placement?.isOver === true;
    }

    get box() {
        const box = this.isPopped ? { ...this.placement, ...this.popped } : this.placement;
        const px = (value) => `${Math.round(value ?? 0)}px`;
        return { left: px(box?.left), top: px(box?.top), width: px(box?.width), height: px(box?.height) };
    }

    @action registerAnchor(anchor) {
        this.#sheet = anchor.closest('.fb-sheet');
        this.#previousFocus = document.activeElement;
        // Outside the sheet, which clips, and outside its window, which is a containing block of its own.
        const canvases = document.querySelectorAll('.fb-canvas:not([data-console-layout="pane"])');
        const host = canvases[0] ?? document.body;

        next(() => {
            if (this.isDestroying || this.isDestroyed) {
                return;
            }
            this.place();
            this.host = host;
        });

        if (this.#sheet) {
            this.#resizes = new ResizeObserver(this.place);
            this.#resizes.observe(this.#sheet);
            // Windows move by their attributes (zone, drag, minimized), not by resizing.
            this.#mutations = new MutationObserver(this.placeSoon);
            for (let parent = this.#sheet; parent && parent !== document.body; parent = parent.parentElement) {
                this.#mutations.observe(parent, { attributes: true, attributeFilter: ['class', 'style', 'aria-hidden', 'data-zone'] });
                parent.addEventListener('transitionend', this.place);
            }
        }
        window.addEventListener('resize', this.place);
    }

    @action didInsert(element) {
        this.#element = element;
        sheetStack.register(this);
        element.focus({ preventScroll: true });
    }

    willDestroy() {
        super.willDestroy(...arguments);
        sheetStack.unregister(this);
        this.#resizes?.disconnect();
        this.#mutations?.disconnect();
        window.removeEventListener('resize', this.place);
        for (let parent = this.#sheet; parent; parent = parent.parentElement) {
            parent.removeEventListener('transitionend', this.place);
        }
        this.#endDrag();

        const previous = this.#previousFocus;
        if (previous?.isConnected && (this.#element?.contains(document.activeElement) || document.activeElement === document.body)) {
            previous.focus({ preventScroll: true });
        }
        this.#sheet = null;
        this.#element = null;
    }

    placeSoon = () => {
        scheduleOnce('afterRender', this, this.place);
    };

    place = () => {
        if (this.isDestroying || this.isDestroyed) {
            return;
        }
        const rect = this.#sheet?.getBoundingClientRect?.();
        const isAway = Boolean(this.#sheet) && (!rect || rect.width === 0 || this.#sheet.closest('[aria-hidden="true"]') !== null);
        if (isAway !== this.isAway) {
            this.isAway = isAway;
        }
        if (isAway) {
            return;
        }

        const width = Number(this.args.width) || FLYOUT_WIDTH;
        const area = this.#freeArea();
        const sheet = rect ?? { left: area.right, right: area.right, top: 64, bottom: window.innerHeight - 80, width: 0, height: window.innerHeight - 144 };
        const placed = flyoutBox(sheet, width, area);
        const current = this.placement;
        if (!current || Object.keys(placed).some((key) => placed[key] !== current[key])) {
            this.placement = placed;
        }
    };

    /** Between the page's rail and its right edge. */
    #freeArea() {
        const stage = document.querySelector('.fb-canvas-stage') ?? document.querySelector('.fb-canvas');
        const inset = stage ? parseFloat(getComputedStyle(stage).getPropertyValue('--fb-inset-left')) : 0;
        return { left: Number.isFinite(inset) ? inset : EDGE, right: window.innerWidth - EDGE };
    }

    @action close() {
        this.args.onClose?.();
    }

    /** Called by the sheet stack on Escape. A modal over the page gets it first. */
    escape() {
        if (typeof this.args.onClose !== 'function' || document.querySelector('.flb--modal-backdrop')) {
            return false;
        }
        this.close();
        return true;
    }

    @action togglePopped() {
        if (this.popped) {
            this.popped = null;
            return;
        }
        const { left, top } = this.placement;
        this.popped = { left: Math.max(EDGE, left - 28), top: top + 14 };
    }

    @action startDrag(event) {
        if (!this.isPopped || event.button !== 0 || event.target.closest('button')) {
            return;
        }
        event.preventDefault();
        this.#drag = { x: event.clientX, y: event.clientY, ...this.popped };
        window.addEventListener('pointermove', this.onDrag);
        window.addEventListener('pointerup', this.onDrop);
        window.addEventListener('pointercancel', this.onDrop);
    }

    onDrag = (event) => {
        const { x, y, left, top } = this.#drag;
        this.popped = {
            ...this.popped,
            left: clamp(left + event.clientX - x, EDGE - this.#element.offsetWidth / 2, window.innerWidth - 80),
            top: clamp(top + event.clientY - y, EDGE, window.innerHeight - 60),
        };
    };

    onDrop = () => this.#endDrag();

    #endDrag() {
        this.#drag = null;
        window.removeEventListener('pointermove', this.onDrag);
        window.removeEventListener('pointerup', this.onDrop);
        window.removeEventListener('pointercancel', this.onDrop);
    }
}
