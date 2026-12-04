import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { localeTag, languageName } from './top-bar';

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
    @service language;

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

    /** Each language in its own name, with its English name beside it where that differs. */
    get languageOptions() {
        return (this.language.languages || []).map((entry) => {
            const tag = localeTag(entry.locale);
            const label = languageName(tag, tag) ?? entry.language;
            const english = languageName(tag, 'en');
            return { value: entry.locale, label, hint: english && english !== label ? english : null, lang: tag };
        });
    }

    get currentLocale() {
        return this.language.currentLocale;
    }

    /** The trigger's text: the current language in its own name, else its tag. */
    get currentLanguageLabel() {
        const current = this.languageOptions.find((option) => option.value === this.currentLocale);
        return current?.label ?? languageName(localeTag(this.currentLocale), localeTag(this.currentLocale)) ?? 'Language';
    }

    @action pickLanguage(menu, locale) {
        menu.close();
        this.language.changeLocale(locale);
    }
}
