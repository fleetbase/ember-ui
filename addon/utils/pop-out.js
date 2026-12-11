import { shellState } from '../services/shell';
import { isSplitPane } from './split-pane';
import { hasMethod, optionalService } from './shell';

/**
 * ↗ Pop out (D): a record sheet in a window becomes a window of its own,
 * beside the page it was opened from, as the split's right window (C2). Its
 * page is left on the list. ↙ Dock back (`Layout::Canvas::Split`) undoes it.
 *
 * Only the main instance's framed window pops out: a map page has no window to
 * pop out of, and the split's right window has no room for another beside it.
 * A window that is already split pops the record out into a window of its own
 * (a tab whose window shows the record alone) rather than replace the split.
 *
 * @param {Object} owner
 * @returns {Boolean}
 */
export function canPopOut(owner) {
    return Boolean(shellState.isCanvas && shellState.hasWindow && !isSplitPane(owner) && hasMethod(optionalService(owner, 'workspace'), 'openSplit'));
}

/**
 * Open `url` in a window beside this one, and move this window to `leaveAt`.
 *
 * @param {Object} owner
 * @param {String} url The record's page
 * @param {Object} [options]
 * @param {String} [options.title]
 * @param {String} [options.leaveAt] Where this window goes: the list the record was opened from
 * @param {Object} [options.router] The router that moves this window (an engine's host router); the owner's by default
 * @returns {Object|null} The split
 */
export function popOut(owner, url, { title, leaveAt, router } = {}) {
    const workspace = optionalService(owner, 'workspace');
    // Already split: a third window cannot sit beside, so the record opens in a window of its own and the split stays.
    if (workspace.activeTab?.split && hasMethod(workspace, 'openRecordWindow')) {
        return workspace.openRecordWindow(url, { title, leaveAt });
    }

    const split = workspace.openSplit(url, title ? { title } : {});
    if (split && leaveAt) {
        (router ?? owner.lookup('service:router')).transitionTo(leaveAt);
    }
    return split;
}

/**
 * Whether the split's page is a record of the main window's page: a path
 * under it, as `/fleet-ops/manage/drivers/driver_1` is under
 * `/fleet-ops/manage/drivers`. Such a page docks back as a sheet over it.
 *
 * @param {String} url The split's page
 * @param {String} mainUrl The main window's page
 * @returns {Boolean}
 */
export function isRecordOf(url, mainUrl) {
    const path = (value) =>
        String(value ?? '')
            .split(/[?#]/)[0]
            .replace(/\/+$/, '');
    const main = path(mainUrl);
    // A module's own page (`/fleet-ops`, its map) holds no records: every page of the module is under it.
    return main.split('/').filter(Boolean).length > 1 && path(url).startsWith(`${main}/`);
}
