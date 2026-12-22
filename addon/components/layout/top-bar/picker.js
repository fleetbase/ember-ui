import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';

/**
 * `Layout::TopBar::Picker` — the searchable submenu the account menu opens
 * beside itself for the language and the time zone (G3).
 *
 * Arguments:
 * - `@label` — the menu's accessible name; `@placeholder` — the search field's.
 * - `@options` — `[{ value, label, hint?, lang? }]`; the search matches the
 *   label, the hint and the value.
 * - `@value` — the chosen value, checked in the list.
 * - `@onPick(value)` — called with the option chosen.
 * - `@onClose()` — Escape closes the picker, not the whole account menu.
 * - A block renders as the picker's footnote.
 */
export default class LayoutTopBarPickerComponent extends Component {
    @tracked query = '';

    get matches() {
        const options = this.args.options ?? [];
        const query = this.query.trim().toLowerCase();
        if (!query) {
            return options;
        }

        return options.filter((option) =>
            [option.label, option.hint, option.value].some((text) =>
                String(text ?? '')
                    .toLowerCase()
                    .includes(query)
            )
        );
    }

    @action search(event) {
        this.query = event.target.value;
    }

    @action focus(input) {
        input.focus();
    }

    @action pick(value) {
        this.args.onPick?.(value);
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.args.onClose?.();
        }
    }
}
