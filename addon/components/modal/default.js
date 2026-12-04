import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { modalZIndex } from '../../utils/layers';

/** The tones a dialog can take (B4); each colours its eyebrow, and critical also marks the top edge. */
const TONES = ['info', 'critical', 'progress', 'bulk'];

export default class ModalDefaultComponent extends Component {
    /** What has been typed into the typed confirmation, when `options.confirmText` asks for one. */
    @tracked typedConfirmation = '';

    get modalZIndex() {
        return this.args.options?._zIndex ?? this.args.zIndex ?? modalZIndex();
    }

    /**
     * The dialog's tone: `options.tone` when it names one; otherwise critical for a dialog whose
     * accept button is a danger button; otherwise the layout's own `@tone`, if any.
     */
    get tone() {
        const options = this.args.options ?? {};
        if (TONES.includes(options.tone)) {
            return options.tone;
        }

        if ((options.acceptButtonScheme ?? options.acceptButtonType) === 'danger') {
            return 'critical';
        }

        return this.args.tone ?? null;
    }

    /** The eyebrow over the title: `options.eyebrow`, else the layout's `@eyebrow`. */
    get eyebrow() {
        return this.args.options?.eyebrow ?? this.args.eyebrow ?? null;
    }

    /** The text the user must type before a destructive dialog can be accepted. */
    get confirmText() {
        return this.args.options?.confirmText ?? null;
    }

    get isAwaitingConfirmation() {
        return Boolean(this.confirmText) && this.typedConfirmation.trim() !== this.confirmText;
    }

    /** Something has been typed, and it is not the confirmation text. */
    get isMismatched() {
        return this.typedConfirmation !== '' && this.isAwaitingConfirmation;
    }

    @action updateTypedConfirmation(event) {
        this.typedConfirmation = event.target.value;
    }

    /** Accept, unless a typed confirmation is still owed. */
    @action confirm(...args) {
        if (this.isAwaitingConfirmation || typeof this.args.confirm !== 'function') {
            return;
        }

        this.args.confirm(...args);
    }
}
