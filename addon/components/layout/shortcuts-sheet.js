import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { getOwner } from '@ember/application';
import { isTypingTarget } from '../../utils/shell';
import { shortcutGroups, filterShortcutGroups } from '../../utils/keyboard-shortcuts';

/**
 * `Layout::ShortcutsSheet` — the keyboard shortcut sheet (K7). It opens on "?"
 * from anywhere you are not typing, and when `@isOpen` turns true (the account
 * menu's "Keyboard shortcuts"). Esc, × or a click on the backdrop close it.
 *
 * - `@isOpen` opens it from outside; `@onClose()` is called when it closes.
 */
export default class LayoutShortcutsSheetComponent extends Component {
    @tracked openedByKey = false;
    @tracked query = '';

    titleId = `${guidFor(this)}-title`;

    constructor() {
        super(...arguments);
        document.addEventListener('keydown', this.onDocumentKeydown);
    }

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('keydown', this.onDocumentKeydown);
    }

    /** Where the sheet renders: the document body. */
    get destination() {
        return document.body;
    }

    get isOpen() {
        return this.openedByKey || this.args.isOpen === true;
    }

    /** Whether a chat assistant is installed, so its ⌘J is listed. */
    get hasAssistant() {
        const registry = getOwner(this).lookup('service:universe/registry-service');
        return Boolean(registry?.getRenderableComponents?.('chat-assistant')?.length);
    }

    get groups() {
        return filterShortcutGroups(shortcutGroups({ assistant: this.hasAssistant }), this.query);
    }

    @action onDocumentKeydown(event) {
        if (event.key !== '?' || event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) {
            return;
        }

        event.preventDefault();
        if (this.isOpen) {
            this.close();
        } else {
            this.openedByKey = true;
        }
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.close();
        }
    }

    @action onBackdropClick(event) {
        if (event.target === event.currentTarget) {
            this.close();
        }
    }

    @action search(event) {
        this.query = event.target.value;
    }

    @action focusSearch(element) {
        element.querySelector('input')?.focus();
    }

    @action close() {
        this.openedByKey = false;
        this.query = '';
        this.args.onClose?.();
    }
}
