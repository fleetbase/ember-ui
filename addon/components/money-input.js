import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { isNone } from '@ember/utils';
import { next } from '@ember/runloop';
import numbersOnly from '../utils/numbers-only';
import getCurrency from '../utils/get-currency';
import AutoNumeric from 'autonumeric';

export default class MoneyInputComponent extends Component {
    @service fetch;
    @service currentUser;
    @tracked currency;
    @tracked currencyData;
    @tracked autonumeric;

    constructor() {
        super(...arguments);

        // The first currency that names one: the field's, the organization's, the visitor's
        // (whois, which is blank on a local address), else USD.
        const whois = this.currentUser.getOption('whois');
        this.currency = this.args.currency || this.currentUser.company?.currency || whois?.currency?.code || 'USD';
        this.currencyData = getCurrency(this.currency);
    }

    /** What an empty field shows: a zero amount as the currency writes it. */
    get placeholder() {
        const { decimalSeparator, precision } = this.currencyData ?? {};
        return decimalSeparator ? `0${decimalSeparator}${'0'.repeat(precision || 2)}` : '0';
    }

    @action autoNumerize(element) {
        const { onCurrencyChange } = this.args;
        let currency = this.currencyData;
        let value = numbersOnly(this.args.value ?? 0);

        // CRITICAL: Conditional division based on currency precision
        // - Currencies with decimals (precision > 0): divide by 100 (stored in cents)
        // - Currencies without decimals (precision = 0): use as-is (stored in main unit)
        let amount = !currency.decimalSeparator ? value : value / 100;

        this.autonumeric = new AutoNumeric(element, amount, this.getCurrencyFormatOptions(currency));

        // Default the consumer's currency from ours, but after this render: {{did-insert}} runs
        // inside the render that already read @currency, and writing it back there is the
        // "already used in the same computation" assertion.
        if (typeof onCurrencyChange === 'function') {
            next(() => {
                /* istanbul ignore if -- render() settles the run loop, so this fires before any
                   test can tear the component down */
                if (this.isDestroying || this.isDestroyed) {
                    return;
                }

                this.#reportCurrency(currency);
            });
        }

        // Use rawValueModified for better change detection
        element.addEventListener('autoNumeric:rawValueModified', ({ detail }) => {
            if (typeof this.args.onChange === 'function') {
                // Convert back to storage format
                let rawValue = detail.newRawValue;
                // For precision > 0: multiply by 100 to get cents
                // For precision = 0: use as-is (main unit)
                let storedValue = !currency.decimalSeparator ? rawValue : Math.round(rawValue * 100);
                this.args.onChange(storedValue, detail);
            }
        });
    }

    /**
     * The user picked a currency: apply it and tell the consumer.
     * @action
     */
    @action setCurrency(currency) {
        this.#applyCurrency(currency);
        this.#reportCurrency(currency);
    }

    #applyCurrency(currency) {
        /* istanbul ignore else -- autoNumerize runs from {{did-insert}} on the amount field, so
           the instance exists before the currency selector can be reached */
        if (this.autonumeric) {
            let value = this.autonumeric.getNumber();
            this.autonumeric.update(this.getCurrencyFormatOptions(currency));
            // Re-set the value to ensure it's formatted correctly with new currency
            this.autonumeric.set(value);
        }

        this.currency = currency.code;
        this.currencyData = currency;
    }

    #reportCurrency(currency) {
        if (typeof this.args.onCurrencyChange === 'function') {
            this.args.onCurrencyChange(currency.code, currency);
        }
    }

    @action getCurrencyFormatOptions(currency) {
        /* istanbul ignore next -- every entry in get-currency.js declares a symbol */
        const currencySymbol = isNone(currency.symbol) ? '$' : currency.symbol;
        /* istanbul ignore next -- every entry in get-currency.js declares a precision */
        const decimalPlaces = isNone(currency.precision) ? 2 : currency.precision;
        /* istanbul ignore next -- every entry in get-currency.js declares a thousandSeparator */
        const digitGroupSeparator = isNone(currency.thousandSeparator) ? ',' : currency.thousandSeparator;

        let options = {
            currencySymbol,
            currencySymbolPlacement: currency.symbolPlacement === 'before' ? 'p' : 's',
            // Truthiness, not isNone: 16 zero-decimal currencies in get-currency.js carry
            // `decimalSeparator: ''`, and an empty decimalCharacter makes AutoNumeric build the
            // broken character class /[^-0123456789\]/ and throw. The rest of this component
            // already tests the separator with `!currency.decimalSeparator`.
            decimalCharacter: currency.decimalSeparator || '.',
            decimalPlaces,
            digitGroupSeparator,
        };

        // decimal and thousand seperator cannot be the same, if they are revert the thousand seperator
        if (options.decimalCharacter === options.digitGroupSeparator) {
            options.digitGroupSeparator = ',';
        }

        return options;
    }

    /**
     * `@currency` changed from outside: reformat, but do not echo it back. The consumer set
     * it, and writing to their model from inside a render is the "already used in the same
     * computation" assertion (seen after a save, when the server's value replaced the local one).
     * @action
     */
    @action handleCurrencyChanges(el, [currency]) {
        this.#applyCurrency(getCurrency(currency));
    }
}
