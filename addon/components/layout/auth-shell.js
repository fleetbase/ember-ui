import Component from '@glimmer/component';

export const PRIVACY_URL = 'https://www.fleetbase.io/privacy-policy';
export const TERMS_URL = 'https://www.fleetbase.io/terms';

/**
 * `Layout::AuthShell` — the page around the sign-in and two-factor cards (B5).
 *
 * A muted street map fills the viewport under a veil; the brand sits top-left
 * and the language menu top-right, each on a floating pill; the yielded card
 * sits in the left third; the attribution, privacy and terms links sit centred
 * at the bottom.
 *
 * Arguments (all optional):
 * - `@brand` — the brand record `LogoIcon` takes (it loads it when absent).
 * - `@brandName` — the name beside the logo; "Fleetbase" by default.
 * - `@label` — the accessible name of the card (`<main>`).
 * - `@status` — `{ text, tone }` for a status chip left of the language menu,
 *   `tone` one of `ok` (default), `warn` or `critical`. Nothing shows without it.
 * - `@privacyUrl`, `@termsUrl` — the footer links.
 *
 * Content inside the card uses the `fb-auth-*` classes in `layout/auth.css`.
 */
export default class LayoutAuthShellComponent extends Component {
    get brandName() {
        return this.args.brandName ?? 'Fleetbase';
    }

    get privacyUrl() {
        return this.args.privacyUrl ?? PRIVACY_URL;
    }

    get termsUrl() {
        return this.args.termsUrl ?? TERMS_URL;
    }

    get statusTone() {
        const tone = this.args.status?.tone;
        return ['warn', 'critical'].includes(tone) ? tone : 'ok';
    }
}
