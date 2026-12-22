import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action, get } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import { format, isSameDay } from 'date-fns';
import { hasCommandModifier, modifierKeyLabel } from '../utils/shell';

export const FEED_FILTERS = [
    { id: 'all', label: 'All', empty: 'No activity yet' },
    { id: 'comments', label: 'Comments', empty: 'No comments yet' },
    { id: 'changes', label: 'Changes', empty: 'No changes yet' },
];

/** A feed time: `18:03` today, `2 Dec, 15:42` before. Empty for no date. */
export function feedTime(value, now = new Date()) {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) {
        return '';
    }

    return isSameDay(date, now) ? format(date, 'HH:mm') : format(date, 'd MMM, HH:mm');
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A record's uuid: its `uuid`, or its `id` when the record is keyed by uuid. */
export function subjectUuid(subject) {
    if (subject?.uuid) {
        return subject.uuid;
    }

    return UUID_PATTERN.test(subject?.id ?? '') ? subject.id : undefined;
}

const timeOf = (value) => new Date(value ?? 0).getTime() || 0;

/**
 * The feed's items, oldest first so the newest sits by the composer:
 * `changes` (`{ title, detail, at }`) and top-level `comments`, as `filter`
 * (`all`, `comments` or `changes`) lets through.
 */
export function feedItems({ changes = [], comments = [], filter = 'all', now = new Date() } = {}) {
    const items = [];
    if (filter !== 'comments') {
        changes.forEach((change) => items.push({ kind: 'change', at: change.at, time: feedTime(change.at, now), change }));
    }
    if (filter !== 'changes') {
        comments.forEach((comment) => items.push({ kind: 'comment', at: comment.created_at, comment }));
    }

    return items.sort((a, b) => timeOf(a.at) - timeOf(b.at));
}

/**
 * `ActivityFeed` — a record's activity on the canvas (K1): its changes and
 * its comments in one feed, oldest first, filtered to All, Comments or
 * Changes, with a composer at the bottom that sends on ⌘⏎ and replies to a
 * comment.
 *
 * `@subject` is the record (its `uuid` keys the comments) and `@subjectType`
 * its comment subject type, e.g. `fleet-ops:order`. `@changes` are
 * `{ title, detail, at }`. `@canComment={{false}}` hides the composer.
 */
export default class ActivityFeedComponent extends Component {
    @service store;
    @service notifications;

    @tracked filter = 'all';
    @tracked input = '';
    @tracked replyTo = null;
    @tracked comments = [];
    @tracked loadFailed = false;

    inputElement = null;

    constructor() {
        super(...arguments);
        this.loadComments.perform();
    }

    get filters() {
        return FEED_FILTERS.map((filter) => ({ ...filter, isSelected: filter.id === this.filter }));
    }

    get items() {
        return feedItems({ changes: this.args.changes ?? [], comments: this.comments, filter: this.filter });
    }

    get emptyText() {
        return FEED_FILTERS.find((filter) => filter.id === this.filter).empty;
    }

    get showsComposer() {
        return this.args.canComment !== false;
    }

    get canSend() {
        return this.input.trim().length > 1 && !this.send.isRunning;
    }

    get sendHint() {
        return `${modifierKeyLabel().trim()}⏎ to send`;
    }

    get replyToName() {
        // `author` is an async belongsTo, a proxy: only `get` reads through it.
        // The template reads it only inside {{#if this.replyTo}}: the null is for other readers.
        // eslint-disable-next-line ember/no-get
        return this.replyTo ? get(this.replyTo, 'author.name') || 'comment' : /* istanbul ignore next */ null;
    }

    @task *loadComments() {
        try {
            const comments = yield this.store.query('comment', {
                subject_uuid: subjectUuid(this.args.subject),
                subject_type: this.args.subjectType,
                withoutParent: 1,
                sort: '-created_at',
            });
            this.comments = [...comments];
            this.loadFailed = false;
        } catch {
            this.loadFailed = true;
        }
    }

    @task *send() {
        const content = this.input.trim();
        // A reply still names the subject: the comments table requires it.
        const record = this.store.createRecord('comment', {
            content,
            subject_uuid: subjectUuid(this.args.subject),
            subject_type: this.args.subjectType,
            ...(this.replyTo ? { parent_comment_uuid: this.replyTo.uuid } : {}),
        });

        try {
            yield record.save();
        } catch (error) {
            this.notifications.serverError(error);
            return;
        }

        this.input = '';
        this.replyTo = null;
        yield this.loadComments.perform();
    }

    @task *remove(comment) {
        try {
            yield comment.destroyRecord();
        } catch (error) {
            this.notifications.serverError(error);
            return;
        }

        yield this.loadComments.perform();
    }

    @action setFilter(id) {
        this.filter = id;
    }

    @action registerInput(element) {
        this.inputElement = element;
    }

    @action updateInput(event) {
        this.input = event.target.value;
    }

    @action onKeydown(event) {
        if (event.key !== 'Enter' || !hasCommandModifier(event)) {
            return;
        }

        event.preventDefault();
        if (this.canSend) {
            this.send.perform();
        }
    }

    @action reply(comment) {
        this.replyTo = comment;
        this.inputElement.focus();
    }

    @action cancelReply() {
        this.replyTo = null;
    }
}
