import Component from '@glimmer/component';
import { action } from '@ember/object';

export const PRIVACY_URL = 'https://www.fleetbase.io/privacy-policy';
export const TERMS_URL = 'https://www.fleetbase.io/terms';

/**
 * `Layout::AuthShell` — the page around every signed-out screen: signing in, a
 * forgotten password, an invitation, creating an account, an app's consent.
 *
 * One card in the middle of the dot canvas with the logo above it, the language
 * menu in the top-right corner, and the attribution, privacy and terms links at
 * the bottom. A screen with more than one step asks one thing at a time and ends
 * its card with `<Layout::AuthShell::Steps @current={{1}} @total={{2}} />`, the
 * dots under the card.
 *
 * Arguments (all optional):
 * - `@brand` — the brand record `LogoIcon` takes (it loads it when absent).
 * - `@label` — the accessible name of the card (`<main>`).
 * - `@wide` — a 460px card instead of 400px, for content that needs the room.
 * - `@status` — `{ text, tone }` for a status chip left of the language menu,
 *   `tone` one of `ok` (default), `warn` or `critical`. Nothing shows without it.
 * - `@step` — what the card is showing. The shell scrolls itself (the console's page does
 *   not), so when this changes it goes back to the top of the new card.
 * - `@privacyUrl`, `@termsUrl` — the footer links.
 *
 * Content inside the card uses the `fb-auth-*` classes in `layout/auth.css`.
 */
export default class LayoutAuthShellComponent extends Component {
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

    @action scrollToTop(element) {
        element.scrollTop = 0;
    }
}
