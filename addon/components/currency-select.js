import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import getCurrency from '../utils/get-currency';

export default class CurrencySelectComponent extends Component {
    @service currentUser;
    @tracked currencies = getCurrency();
    @tracked currency;
    @tracked currencyData;

    constructor() {
        super(...arguments);

        let whois = this.currentUser.getOption('whois');

        // `||`, not `??`: an empty code ('' from a user without a whois currency) falls back too.
        // Otherwise getCurrency('') returns the whole list, which the trigger drew as a blank "-" choice.
        this.currency = this.args.currency || this.args.value || whois?.currency?.code || 'USD';
        this.currencyData = this.args.currencyData ?? getCurrency(this.currency);
    }

    /** The owner chose another currency (picking a country does): show it. */
    @action follow(element, [currency]) {
        if (currency && currency !== this.currency) {
            this.currency = currency;
            this.currencyData = getCurrency(currency);
        }
    }

    @action onChange(currency) {
        const { onChange, onCurrencyChange, onSelect } = this.args;

        this.currency = currency.code;
        this.currencyData = currency;

        if (typeof onCurrencyChange === 'function') {
            onCurrencyChange(currency.code, currency);
        }

        if (typeof onSelect === 'function') {
            onSelect(currency.code, currency);
        }

        if (typeof onChange === 'function') {
            onChange(currency);
        }
    }

    @action searchCurrencies(currency, term) {
        /* istanbul ignore if -- power-select only calls a @matcher with the string the user has
           typed, and only once there is something to match */
        if (!term || typeof term !== 'string') {
            return -1;
        }

        let name = `${currency.title} ${currency.code} ${currency.iso2}`.toLowerCase();

        return name.indexOf(term.toLowerCase());
    }
}
