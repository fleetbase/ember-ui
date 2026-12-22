import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';

/**
 * `Layout::Dock::Apps` — "All apps": every module the person can open, beside the dock.
 *
 * The dock only holds the modules chosen for it; the rest ("More apps") are reached here,
 * as is every module when the dock is too short to show them all. A search narrows both
 * lists; Enter opens the first match. "Customize dock" opens the dock customizer.
 *
 * @argument {Array} entries The dock's entries (`Layout::Dock#entries`)
 * @argument {Array} moreEntries Modules not in the dock, as entries
 * @argument {Function} onOpen Called with the entry to open
 * @argument {Function} onCustomize Opens the dock customizer
 * @argument {Function} onClose Closes the launcher
 */
export default class LayoutDockAppsComponent extends Component {
    @tracked query = '';
    id = guidFor(this);

    get matches() {
        const query = this.query.trim().toLowerCase();
        return (entry) => !query || entry.title.toLowerCase().includes(query);
    }

    get inDock() {
        return (this.args.entries ?? []).filter(this.matches);
    }

    get more() {
        return (this.args.moreEntries ?? []).filter(this.matches);
    }

    get isEmpty() {
        return this.inDock.length === 0 && this.more.length === 0;
    }

    @action focusSearch(element) {
        element.focus();
    }

    @action search(event) {
        this.query = event.target.value;
    }

    @action open(entry) {
        if (entry.isShut) {
            return;
        }
        this.args.onOpen(entry);
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            this.args.onClose();
        } else if (event.key === 'Enter' && event.target.matches('input')) {
            const first = [...this.inDock, ...this.more].find((entry) => !entry.isShut);
            if (first) {
                event.preventDefault();
                this.open(first);
            }
        }
    }
}
