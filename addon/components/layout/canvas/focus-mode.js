import Component from '@glimmer/component';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { schedule } from '@ember/runloop';
import { hasCommandModifier, isTypingTarget, modifierKeyLabel } from '../../../utils/shell';

/**
 * Something open that Esc should close first: a modal, the shell's own dialogs,
 * a sheet, a backdropped overlay or a dropdown. Not every `role="dialog"`: the
 * map drawer and the order list overlay always have one.
 */
export const OPEN_OVERLAY = [
    '.flb--default-modal',
    '[role="alertdialog"]',
    '.fb-command-palette',
    '.fb-shortcuts-backdrop',
    '.fb-dock-customizer-backdrop',
    '.fb-sheet:not(.is-hidden)',
    '.next-content-overlay:not(.no-backdrop)',
    '.ember-basic-dropdown-content',
].join(', ');

/**
 * `Layout::Canvas::FocusMode` — focus mode for the canvas (E4).
 *
 * ⇧⌘F (⇧Ctrl F elsewhere) turns it on and off; while it is on, the canvas
 * hides the dock, the tabs, the top bar and the chat, and this renders a small
 * bar at the top right that says so, with the way out. Esc leaves focus mode
 * too, unless something else is open for it to close first, or the user is
 * typing.
 */
export default class LayoutCanvasFocusModeComponent extends Component {
    @service shell;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.onKeydown);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('keydown', this.onKeydown);
        // Leaving the canvas leaves focus mode; not mid-teardown, where the canvas just read it.
        if (this.shell.isFocusMode) {
            schedule('actions', this.shell, this.shell.exitFocusMode);
        }
    }

    get isOn() {
        return this.shell.isFocusMode;
    }

    get shortcut() {
        return `⇧${modifierKeyLabel().trim()}F`;
    }

    @action exit() {
        this.shell.exitFocusMode();
    }

    @action onKeydown(event) {
        if (hasCommandModifier(event) && event.shiftKey && !event.altKey && event.key?.toLowerCase() === 'f') {
            event.preventDefault();
            this.shell.toggleFocusMode();
            return;
        }

        if (event.key !== 'Escape' || !this.isOn || event.defaultPrevented || isTypingTarget(event.target)) {
            return;
        }

        if (document.querySelector(OPEN_OVERLAY)) {
            return;
        }

        this.shell.exitFocusMode();
    }
}
