import Service, { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { next } from '@ember/runloop';

/** Where the name of the organization being opened waits for the page that opens it. */
const ARRIVAL_KEY = 'fb-organization-opened';

/** How long a loaded list of invitations is used before it is asked for again. */
const FRESH_FOR = 60 * 1000;

const unwrap = (response) => response?.data ?? response;

/**
 * OrganizationsService
 *
 * The organizations a person can go to: the invitations waiting for them, and
 * joining, creating and switching. Shared by the organization menu, the "Add an
 * organization" dialog and the Organizations page.
 *
 * Whatever puts the person in another organization opens it at once: the page
 * loads anew from the start, and says where they are (`announceArrival`).
 *
 * An invitation is `{ id, organization: { id, name, logo_url }, role, invited_by, expires_at }`.
 *
 * @class OrganizationsService
 * @extends Service
 */
export default class OrganizationsService extends Service {
    @service fetch;
    @service notifications;
    @service router;
    @service settingsDraft;

    /** The invitations waiting for this person. */
    @tracked invitations = [];

    /** The id of the invitation being answered. */
    @tracked answering = null;

    loadedAt = 0;

    /** Whether opening another organization would lose settings that were not saved. */
    get hasUnsavedSettings() {
        return this.settingsDraft.editedSources.length > 0 || Object.values(this.settingsDraft.changes).some((fields) => fields.length > 0);
    }

    /**
     * Loads the waiting invitations. A server without them has none: nothing is reported.
     *
     * @param {Object} [options]
     * @param {Boolean} [options.fresh=false] ask again, however new the list is
     */
    async loadInvitations({ fresh = false } = {}) {
        if (!fresh && Date.now() - this.loadedAt < FRESH_FOR) {
            return this.invitations;
        }

        this.loadedAt = Date.now();
        try {
            const invitations = unwrap(await this.fetch.get('auth/invitations'));
            this.invitations = Array.isArray(invitations) ? invitations : [];
        } catch {
            this.invitations = [];
        }

        return this.invitations;
    }

    /** The invitation a code from an email stands for. Rejects when there is none. */
    async findInvitation(code) {
        return unwrap(await this.fetch.post('auth/invitations/find', { code: code.trim() }));
    }

    /** Joins the organization of `invitation` and opens it. */
    async join(invitation) {
        const { id, name } = invitation.organization;

        this.answering = invitation.id;
        try {
            await this.fetch.post('auth/join-organization', { next: id });
        } catch (error) {
            this.answering = null;
            throw error;
        }

        this.open(name);
    }

    /** Turns `invitation` down. */
    async decline(invitation) {
        this.answering = invitation.id;
        try {
            await this.fetch.delete(`auth/invitations/${invitation.id}`);
            this.invitations = this.invitations.filter(({ id }) => id !== invitation.id);
        } finally {
            this.answering = null;
        }
    }

    /** Creates an organization and opens it. */
    async create(attributes) {
        await this.fetch.post('auth/create-organization', attributes);
        this.open(attributes.name);
    }

    /** Opens another of the person's organizations. */
    async switchTo(organization) {
        await this.fetch.post('auth/switch-organization', { next: organization.uuid ?? organization.id });
        this.open(organization.name);
    }

    /**
     * Loads the console anew, in the organization the server just put the person in.
     *
     * @param {String} [name] the organization, when it is known, to say so on arrival
     */
    open(name) {
        this.fetch.flushRequestCache?.('auth/organizations');
        try {
            if (name) {
                window.sessionStorage.setItem(ARRIVAL_KEY, name);
            }
        } catch {
            // Without storage nothing is announced.
        }
        this.reload();
    }

    /* istanbul ignore next -- leaves the page */
    reload() {
        window.location.assign(this.router.rootURL || '/');
    }

    /** Says which organization was just opened, once. */
    announceArrival() {
        let name = null;
        try {
            name = window.sessionStorage.getItem(ARRIVAL_KEY);
            window.sessionStorage.removeItem(ARRIVAL_KEY);
        } catch {
            return;
        }

        if (name) {
            next(this, () => this.notifications.success(`You are in ${name}`));
        }
    }
}
