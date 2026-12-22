import Component from '@glimmer/component';

const TONES = ['info', 'ok', 'warn', 'critical', 'neutral'];

/**
 * `EmptyState` — what a page, panel or card shows when there is nothing to
 * show (K10): a tinted icon tile, a title, a line or two on why and what to
 * do, and the actions to do it, which go in the block.
 *
 * - `@icon` — a Font Awesome icon (default `inbox`).
 * - `@tone` — `info` (default), `ok`, `warn`, `critical` or `neutral`.
 * - `@title`, `@description`.
 * - `@compact` — a smaller version, for panels and cards.
 * - `<:description>` replaces `@description`, for text with markup.
 */
export default class EmptyStateComponent extends Component {
    get tone() {
        return TONES.includes(this.args.tone) ? this.args.tone : 'info';
    }

    get icon() {
        return this.args.icon ?? 'inbox';
    }
}
