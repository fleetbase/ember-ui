import { tracked } from '@glimmer/tracking';
import { shellState } from '../services/shell';

/**
 * Which module refused entry (K10 "no access"), for `Layout::NoAccess` to say
 * so. Set by `denyAccess`, cleared when the card is closed.
 */
class AccessState {
    @tracked denied = null;
}

export const accessState = new AccessState();

/**
 * Tells the user they can't open a module: `{ module: 'Fleet-Ops' }`. In the
 * canvas, `Layout::NoAccess` shows a card and this returns true; in the
 * classic layout it returns false, so the caller shows its toast as before.
 *
 *     if (!denyAccess({ module: 'Fleet-Ops' })) {
 *         this.notifications.warning(this.intl.t('common.unauthorized-access'));
 *     }
 */
export function denyAccess(details = {}) {
    if (!shellState.isCanvas) return false;

    accessState.denied = { module: details.module ?? null };
    return true;
}

export function clearDeniedAccess() {
    accessState.denied = null;
}
