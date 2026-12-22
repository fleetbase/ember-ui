import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { next } from '@ember/runloop';

/**
 * Glimmer component for handling OTP (One-Time Password) input.
 * This component is responsible for rendering an OTP input field and managing its state.
 *
 * @class OtpInputComponent
 * @extends Component
 */
export default class OtpInputComponent extends Component {
    /**
     * Tracks the size of the OTP, typically the number of characters the OTP should have.
     * @property size
     * @type {Number}
     * @default 6
     */
    /* istanbul ignore next -- @tracked initializer: the value is assigned before it is ever
       read, so this lazy initializer is never invoked. */
    @tracked size = 6;

    /**
     * Tracks the current value entered by the user in the OTP input.
     * @property value
     * @type {String}
     */
    @tracked value;

    /**
     * The placeholder for the OTP input.
     *
     * @type {String}
     * @memberof OtpInputComponent
     */
    @tracked placeholder;

    /**
     * Whether the boxes field has focus; the box the next digit goes in is highlighted only then.
     * @type {Boolean}
     */
    @tracked isFocused = false;

    /**
     * `@variant="boxes"` draws one box per digit (B5) instead of a single wide field.
     * @type {Boolean}
     */
    get isBoxes() {
        return this.args.variant === 'boxes';
    }

    /**
     * The boxes: each its digit, and whether it is where the next digit goes. When the code
     * is complete the last box stays highlighted.
     * @type {Array<{char: String, isActive: Boolean}>}
     */
    get cells() {
        const chars = String(this.value ?? '').split('');
        const hints = String(this.placeholder ?? '').split('');
        const active = Math.min(chars.length, this.size - 1);
        // An empty box shows its character of the placeholder, faintly, like a plain input's placeholder.
        return Array.from({ length: this.size }, (_, index) => ({ char: chars[index] ?? '', hint: hints[index] ?? '', isActive: this.isFocused && index === active }));
    }

    /**
     * Component constructor that initializes the component with specified properties.
     * Allows setting the initial `size` and `value` of the OTP input upon component instantiation.
     *
     * @constructor
     * @param owner The owner object of this component instance.
     * @param {Object} args Component arguments.
     */
    constructor(owner, { size, value, placeholder }) {
        super(...arguments);
        this.value = value;
        // Do not let an absent @size clobber the default: an undefined size collapses the
        // placeholder to '' and makes `value.length === this.size` permanently false, so
        // `@onInputCompleted` would never fire.
        this.size = size ?? 6;
        this.placeholder = placeholder ?? '0'.repeat(this.size);
    }

    /**
     * Focus action that sets the focus on the given HTML element.
     * Typically used to focus the input element when the component is rendered.
     *
     * @method focus
     * @param {HTMLElement} el The element to be focused.
     */
    @action markFocused() {
        this.isFocused = true;
    }

    @action markBlurred() {
        this.isFocused = false;
    }

    @action setup(inputEl) {
        inputEl.focus();
        // The focus listener is not attached yet when the field focuses on insert, so
        // read the focus once rendering is done (tracked state cannot change mid-render).
        next(() => {
            this.isFocused = document.activeElement === inputEl;
        });
    }

    /**
     * Validates the input as the user types into the OTP field.
     * Checks the length of the entered value and triggers appropriate callbacks on certain conditions.
     *
     * @method validate
     * @param {Event} event The input event that triggered this action.
     */
    @action validate({ target }) {
        const value = target.value;

        // Update value
        this.value = value;

        // Call the onInput function if provided in the component's arguments.
        if (typeof this.args.onInput === 'function') {
            this.args.onInput(value);
        }

        // Check if the entered value meets the required size and if so, trigger the onInputCompleted callback.
        if (typeof value === 'string' && value.length === this.size) {
            if (typeof this.args.onInputCompleted === 'function') {
                this.args.onInputCompleted(value);
            }
        }
    }
}
