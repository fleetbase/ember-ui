import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';

const TITLES = {
    choose: 'Add an organization',
    code: 'Join with a code',
    create: 'Create an organization',
};

/** The time zones of a country, or none where the browser cannot tell. */
export function countryTimezones(country) {
    try {
        const locale = new Intl.Locale('und', { region: country });
        return locale.getTimeZones?.() ?? locale.timeZones ?? [];
    } catch {
        return [];
    }
}

/** `America/New_York` as `New York`. */
export function timezoneCity(timezone) {
    return String(timezone ?? '')
        .split('/')
        .pop()
        .replace(/_/g, ' ');
}

const message = (error, fallback) => (typeof error === 'string' ? error : (error?.message ?? error?.errors?.[0])) || fallback;

/**
 * The "Add an organization" dialog: the invitations waiting, creating one, or
 * joining one with the code from an email. Joining or creating opens the
 * organization at once.
 *
 * `@options.step` opens it further on: `create` or `code`.
 */
export default class ModalsCreateOrJoinOrgComponent extends Component {
    @service currentUser;
    @service fetch;
    @service notifications;
    @service organizations;

    /** The constructor sets these from the open organization before anything reads them. */
    @tracked step;
    @tracked error = null;

    @tracked code = '';
    /** Found by a code, before the confirm step that alone reads it. */
    @tracked invitation;

    @tracked name = '';
    @tracked country;
    @tracked currency;
    @tracked timezone;
    @tracked phone = null;
    @tracked description = '';
    @tracked hasDetails = false;
    /** Whether the country has several time zones and none of them is this browser's. */
    @tracked mustPickTimezone = false;
    @tracked timezoneError = null;

    constructor() {
        super(...arguments);
        const { step } = this.args.options ?? {};
        this.step = step in TITLES ? step : 'choose';

        const open = [...(this.currentUser.organizations ?? [])].find(({ id }) => id === this.currentUser.companyId);
        const country = open?.country || this.currentUser.country || null;
        this.country = country;
        this.currency = open?.currency || null;
        this.timezone = open?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (country && !open?.currency) {
            this.lookUpCurrency(country);
        }
        this.organizations.loadInvitations({ fresh: true });
    }

    get title() {
        return this.step === 'confirm' ? `Join ${this.invitation.organization.name}?` : TITLES[this.step];
    }

    get isBusy() {
        return this.join.isRunning || this.create.isRunning || this.find.isRunning || this.decline.isRunning;
    }

    get timezones() {
        const timezones = Intl.supportedValuesOf('timeZone');
        return !this.timezone || timezones.includes(this.timezone) ? timezones : [this.timezone, ...timezones];
    }

    /** What choosing the country settles. */
    get countryHint() {
        if (!this.country) {
            return null;
        }
        const settled = [this.currency, this.timezone && `${timezoneCity(this.timezone)} time`].filter(Boolean);
        return settled.length ? `Sets ${settled.join(' and ')}.` : null;
    }

    @action go(step) {
        this.step = step;
        this.error = null;
    }

    @action back() {
        this.go(this.step === 'confirm' && this.code ? 'code' : 'choose');
    }

    /** False keeps the dialog: what it is doing may still fail, and has to say so. */
    @action close() {
        if (this.isBusy) {
            return false;
        }
        this.args.onDecline?.();
    }

    @action focus(element) {
        element.focus();
    }

    @action updateField(field, event) {
        this[field] = event.target.value;
        this.error = null;
    }

    @action toggleDetails() {
        this.hasDetails = !this.hasDetails;
    }

    @action setPhone(phone) {
        this.phone = phone;
    }

    @action setCurrency(currency) {
        this.currency = currency;
    }

    @action setTimezone(timezone) {
        this.timezone = timezone;
        this.mustPickTimezone = false;
        this.timezoneError = null;
    }

    /** The country select here cannot be cleared, so there is always one. */
    @action async chooseCountry(country) {
        this.country = country;
        const timezones = countryTimezones(country);
        const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (timezones.length) {
            this.mustPickTimezone = timezones.length > 1 && !timezones.includes(own);
            this.timezone = this.mustPickTimezone ? null : timezones.includes(own) ? own : timezones[0];
            this.timezoneError = null;
            this.hasDetails = this.hasDetails || this.mustPickTimezone;
        }

        await this.lookUpCurrency(country);
    }

    async lookUpCurrency(country) {
        try {
            const found = await this.fetch.get(`lookup/country/${country}`);
            if (this.country === country && found?.currency) {
                this.currency = found.currency;
            }
        } catch {
            // The currency stays as it is, and can be chosen under More details.
        }
    }

    @task *find(event) {
        event?.preventDefault?.();
        if (!this.code.trim()) {
            this.error = 'Enter the code from the email.';
            return;
        }

        try {
            this.invitation = yield this.organizations.findInvitation(this.code);
            this.go('confirm');
        } catch (error) {
            this.error = message(error, 'This code was not found.');
        }
    }

    @task *join(invitation) {
        try {
            yield this.organizations.join(invitation);
            // The page is leaving: stay busy until it has.
            yield new Promise(() => {});
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *decline(invitation) {
        try {
            yield this.organizations.decline(invitation);
            this.notifications.success(`Invitation from ${invitation.organization.name} declined`);
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @task *create(event) {
        event?.preventDefault?.();
        const name = this.name.trim();
        if (!name) {
            this.error = 'Give it a name.';
            return;
        }

        if (this.mustPickTimezone) {
            this.timezoneError = 'Choose its time zone.';
            return;
        }

        const { country, currency, timezone, phone } = this;
        try {
            yield this.organizations.create({ name, country, currency, timezone, phone, description: this.description.trim() || null });
            yield new Promise(() => {});
        } catch (error) {
            this.error = message(error, 'The organization could not be created.');
        }
    }
}
