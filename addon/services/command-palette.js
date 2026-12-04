import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';

/**
 * Open state of the global command palette, so the top bar's search trigger,
 * the ⌘K binding and any engine can open it without holding a reference to the
 * component.
 *
 * `hosts` counts mounted `<CommandPalette />` components. While one is mounted
 * it owns ⌘K, and `Layout::Sidebar::Navigator` leaves the shortcut alone; in the
 * classic layout no palette is mounted and the navigator keeps it.
 */
export default class CommandPaletteService extends Service {
    @tracked isOpen = false;
    @tracked scope = null;
    /**
     * `null`, or `'new-tab'` when the taskbar's "+" opened the palette: a
     * chosen result then opens in a new workspace tab instead of navigating
     * the current one.
     */
    @tracked mode = null;
    // Not tracked: a palette registers from its constructor, mid-render, and
    // nothing re-renders on the count; it is read only from event handlers.
    hosts = 0;

    get hasHost() {
        return this.hosts > 0;
    }

    /**
     * Records a mounted palette. Returns the function that unregisters it.
     */
    register() {
        this.hosts++;
        let registered = true;

        return () => {
            if (registered) {
                registered = false;
                this.hosts--;
            }
        };
    }

    /**
     * Opens the palette, optionally scoped to one search provider.
     *
     * @param {String|null} [scope] a provider id
     * @param {Object} [options]
     * @param {String|null} [options.mode] `'new-tab'` to open the chosen result in a new tab
     */
    open(scope = null, { mode = null } = {}) {
        this.scope = scope;
        this.mode = mode;
        this.isOpen = true;
    }

    /** Opens the palette so the chosen result opens in a new workspace tab. */
    openInNewTab(scope = null) {
        this.open(scope, { mode: 'new-tab' });
    }

    get isNewTabMode() {
        return this.mode === 'new-tab';
    }

    /** Opens the palette to pick a page to show beside the current one (a split view, C2). */
    openInSplit(scope = null) {
        this.open(scope, { mode: 'split' });
    }

    get isSplitMode() {
        return this.mode === 'split';
    }

    close() {
        this.isOpen = false;
        this.mode = null;
    }

    toggle() {
        if (this.isOpen) {
            this.close();
        } else {
            this.open();
        }
    }
}
