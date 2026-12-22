import Component from '@glimmer/component';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { getOwner } from '@ember/application';
import { activeLock, activateItem, hasMethod, normalizeTone, optionalService } from '../../utils/shell';

/**
 * `Layout::ContextBar` — the canvas shell's top-left bar: logo, breadcrumbs and
 * context chips.
 *
 * Crumbs and chips come from ember-core's `context-bar` service (`crumbs`,
 * `chips`), which routes fill with `setCrumbs()` / `setChips()`. `@crumbs` and
 * `@chips` override the service, and the bar renders the logo alone when
 * neither is available.
 *
 * A crumb is `{ label, route?, models?, query?, menu?, split?, color? }`:
 * - a `menu` array renders the crumb as a menu button listing those items;
 * - `split` marks the second half of a split view, separated by ⧉ instead of ›;
 * - `color` (or the first crumb's module colour) tints the leading dot.
 * The last crumb is the current page. Earlier crumbs with a route are buttons
 * that navigate to it.
 *
 * A chip is `{ label, tone }` with tone `info`, `warn`, `ok` or `menu`; a menu
 * chip takes a `menu` array like a crumb.
 *
 * Where the workspace can split, the bar ends with a "Split view" button that
 * opens the palette to pick the page to show beside this one (also ⌘\).
 *
 * The bar keeps the classic header's `#view-header-left-content-a` and `-b`
 * mount points so content wormholed into them still lands.
 */
export default class LayoutContextBarComponent extends Component {
    @service router;
    @service commandPalette;

    get contextBar() {
        return optionalService(getOwner(this), 'context-bar');
    }

    get workspace() {
        const owner = getOwner(this);
        return activeLock(owner) ? null : optionalService(owner, 'workspace');
    }

    /** The active tab's split view (C2), if any. */
    get split() {
        return this.workspace?.activeTab?.split ?? null;
    }

    /** Without a split, the bar offers one (C2): a button that picks the page to open beside this one. */
    get canOpenSplit() {
        return !this.split && hasMethod(this.workspace, 'openSplit');
    }

    @action openSplit() {
        return this.commandPalette.openInSplit();
    }

    get crumbs() {
        let crumbs = this.args.crumbs || (this.contextBar && this.contextBar.crumbs) || [];
        if (this.split && !this.args.crumbs) {
            // "Fleet-Ops › Map ⧉ Scheduler": the module and the page, then the split page's
            // name after a ⧉. The crumbs between them make room for it.
            const kept = crumbs.length > 2 ? [crumbs[0], crumbs[crumbs.length - 1]] : crumbs;
            crumbs = [...kept, { label: this.split.title || this.split.url, split: true }];
        }

        return crumbs.map((crumb, index) => ({
            ...crumb,
            isFirst: index === 0,
            isCurrent: index === crumbs.length - 1,
            isMenu: Array.isArray(crumb.menu),
            isLink: Boolean(crumb.route) && index !== crumbs.length - 1,
        }));
    }

    get chips() {
        let chips = this.args.chips || (this.contextBar && this.contextBar.chips) || [];
        if (this.split && !this.args.chips) {
            chips = [...chips, this.splitChip];
        }

        return chips.map((chip) => {
            const tone = normalizeTone(chip.tone);
            return { ...chip, tone, isMenu: tone === 'menu' };
        });
    }

    /** "Split 60 / 40 ▾": the ratios, swap, the split page's own tab, and close. */
    get splitChip() {
        const workspace = this.workspace;
        const percent = Math.round(this.split.ratio * 100);
        const ratio = (value) => ({
            label: `${Math.round(value * 100)} / ${Math.round((1 - value) * 100)}`,
            checked: Math.abs(this.split.ratio - value) < 0.005,
            action: () => workspace.updateSplit({ ratio: value }),
        });

        return {
            label: `Split ${percent} / ${100 - percent}`,
            tone: 'menu',
            menu: [
                ratio(0.5),
                ratio(0.6),
                ratio(0.7),
                { separator: true },
                { label: 'Swap panes', action: () => workspace.swapSplit() },
                { label: 'Open split page as its own tab', action: () => workspace.openSplitAsTab() },
                { label: 'Close split', action: () => workspace.closeSplit() },
            ],
        };
    }

    @action navigate(crumb) {
        return activateItem(this.router, crumb);
    }
}
