import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { localeTag, languageName } from '../top-bar';

/**
 * `Layout::AuthShell::Locale` — the language menu on the sign-in (B5) and set-up
 * (B6) pills: the current language in its own name, opening the top bar's
 * searchable language picker.
 */
export default class LayoutAuthShellLocaleComponent extends Component {
    @service language;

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
