import Component from '@glimmer/component';
import { action } from '@ember/object';

/**
 * `Settings::Choice` — a segmented choice between a few options, for a setting
 * with two to four short answers (Kilometres · Miles). `@options` are
 * `{ label, value, icon? }` (or plain strings); the one equal to `@value` is
 * selected and `@onChange(value)` runs on a choice. Its options are radios, so
 * the settings bar counts a choice as an edit.
 */
export default class SettingsChoiceComponent extends Component {
    get options() {
        return (this.args.options || []).map((option) => {
            const normalized = typeof option === 'object' && option !== null ? option : { label: String(option), value: option };
            return { ...normalized, isSelected: normalized.value === this.args.value };
        });
    }

    @action choose(value) {
        if (value !== this.args.value) {
            this.args.onChange?.(value);
        }
    }
}
