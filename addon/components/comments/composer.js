import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { next } from '@ember/runloop';
import { task } from 'ember-concurrency';
import { hasCommandModifier, modifierKeyLabel } from '../../utils/shell';

const SHORTEST = 2;

/**
 * `Comments::Composer`: one line to write on that opens to a field. The text stays when it is
 * closed or cannot be sent.
 *
 * - `@onSubmit(content)`: a promise; what it throws is shown as "Not posted"
 * - `@label` (Post), `@placeholder`, `@value`, `@isTeamOnly`
 * - `@isOpen`: a field from the start, focused, which `@onCancel` takes away
 */
export default class CommentsComposerComponent extends Component {
    @tracked text = this.args.value ?? '';
    @tracked isOpened = Boolean(this.args.isOpen);
    @tracked hasFailed = false;

    #line = null;

    get canSubmit() {
        const text = this.text.trim();
        return text.length >= SHORTEST && text !== this.args.value && !this.submit.isRunning;
    }

    get label() {
        return this.args.label ?? 'Post';
    }

    get hint() {
        return `${this.label} (${modifierKeyLabel().trim()}⏎)`;
    }

    @action open() {
        this.isOpened = true;
    }

    @action focus(element) {
        element.focus();
        element.setSelectionRange(element.value.length, element.value.length);
        this.grow({ target: element });
    }

    @action registerLine(element) {
        this.#line = element;
    }

    @action grow({ target }) {
        target.style.height = 'auto';
        target.style.height = `${target.scrollHeight}px`;
    }

    @action write(event) {
        this.text = event.target.value;
        this.grow(event);
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            // Only the field closes, not the panel it is in.
            event.preventDefault();
            event.stopPropagation();
            this.close();
        } else if (event.key === 'Enter' && hasCommandModifier(event) && !event.isComposing) {
            event.preventDefault();
            if (this.canSubmit) {
                this.submit.perform();
            }
        }
    }

    /** Not while saving: the field and its Cancel are disabled then, so neither Escape nor a click reaches it. */
    @action close() {
        if (this.args.onCancel) {
            this.args.onCancel();
            return;
        }
        this.isOpened = false;
        next(() => this.#line?.focus());
    }

    @action cancel() {
        this.hasFailed = false;
        this.text = this.args.value ?? '';
        this.close();
    }

    @task({ drop: true }) *submit() {
        this.hasFailed = false;
        try {
            yield this.args.onSubmit(this.text.trim());
        } catch {
            this.hasFailed = true;
            return;
        }
        // A composer torn down meanwhile cancels the task, so it never gets here.
        this.text = '';
        if (!this.args.isOpen) {
            this.isOpened = false;
        }
    }
}
