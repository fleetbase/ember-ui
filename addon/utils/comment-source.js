import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { subjectUuid } from '../components/activity-feed';

/**
 * A record's comments, held once for every place that shows them: what is written in one is in
 * the others too. `post`, `update` and `remove` throw when the server refuses.
 */
export default class CommentSource {
    @tracked comments = [];
    @tracked isLoaded = false;
    @tracked hasFailed = false;
    /** The one last posted from here, to point at it. */
    @tracked newestId = null;

    #store;
    #asked = 0;

    constructor(store, subject, subjectType) {
        this.#store = store;
        this.subject = subject;
        this.subjectType = subjectType;
    }

    @action async load() {
        const asked = ++this.#asked;
        try {
            const comments = await this.#store.query('comment', {
                subject_uuid: subjectUuid(this.subject),
                subject_type: this.subjectType,
                withoutParent: 1,
                sort: '-created_at',
                limit: -1,
            });
            if (asked !== this.#asked) {
                return;
            }
            this.comments = [...comments];
            this.hasFailed = false;
            this.isLoaded = true;
        } catch {
            // Those already shown stay.
            if (asked === this.#asked) {
                this.hasFailed = !this.isLoaded;
            }
        }
    }

    /** A reply still names the subject: the comments table requires it. */
    @action async post(content, parent = null) {
        const record = this.#store.createRecord('comment', {
            content,
            subject_uuid: subjectUuid(this.subject),
            subject_type: this.subjectType,
            ...(parent ? { parent_comment_uuid: parent.uuid ?? parent.id } : {}),
        });
        try {
            await record.save();
        } catch (error) {
            record.unloadRecord?.();
            throw error;
        }
        this.newestId = record.id;
        await this.load();
    }

    @action async update(comment, content) {
        const before = comment.content;
        comment.content = content;
        try {
            await comment.save();
        } catch (error) {
            comment.content = before;
            throw error;
        }
        await this.load();
    }

    @action async remove(comment) {
        try {
            await comment.destroyRecord();
        } catch (error) {
            comment.rollbackAttributes?.();
            throw error;
        }
        await this.load();
    }
}
