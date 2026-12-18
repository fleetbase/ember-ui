import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { getOwner } from '@ember/application';
import { rootInstanceOf } from '../../utils/split-pane';
import { watchSettingsEdits } from '../../utils/settings-page';

/**
 * `Settings::Draft` — a part of a settings page that keeps and saves its own
 * values, such as a System admin page or a section an extension adds. While it
 * has unsaved changes the page's one settings bar (`Layout::Canvas::SettingsBar`)
 * shows them, and its Save and Discard (and ⌘S) run `@onSave` and `@onDiscard`.
 *
 * A component that knows what is changed passes the names of the changed
 * settings; it keeps the list itself, so a save that worked empties it:
 *
 *     <Settings::Draft @changes={{this.changes}} @onSave={{perform this.save}} @onDiscard={{this.discard}} />
 *
 * One that does not wraps its fields instead, and every field edited in them counts until saved:
 *
 *     <Settings::Draft @onSave={{perform this.saveSettings}} @onDiscard={{perform this.loadSettings}}>
 *         …fields…
 *     </Settings::Draft>
 *
 * `@onSave` returns its promise (a task instance is one) and reports failures
 * through the notifications service, as any settings page's save does.
 */
export default class SettingsDraftComponent extends Component {
    /** Fields edited in the block, when `@changes` does not say. */
    @tracked edited = [];

    #unwatch = null;

    /** The console's own service: an engine rendering a section has another. */
    get drafts() {
        return rootInstanceOf(getOwner(this)).lookup('service:settings-draft');
    }

    @action attach(element) {
        this.#unwatch = watchSettingsEdits(element, this.markEdited);
        this.drafts.addSource(this);
    }

    @action detach() {
        this.#unwatch?.();
        this.drafts.removeSource(this);
    }

    get fields() {
        return this.args.changes ?? this.edited;
    }

    markEdited = (field) => {
        if (!this.edited.includes(field)) {
            this.edited = [...this.edited, field];
        }
    };

    save() {
        return this.args.onSave?.();
    }

    discard() {
        return this.args.onDiscard?.();
    }

    /** Its changes are saved or discarded. */
    clear() {
        this.edited = [];
    }
}
