import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';
import { initials } from '../../utils/shell';
import { commentAuthor, commentTime, isEdited, repliesOf } from '../../utils/comment-list';

/**
 * `Comments::Item`: one comment. Reply is for everyone, edit and delete for who wrote it.
 *
 * - `@comment`, `@source` (`CommentSource`)
 * - `@onReply`: shows Reply
 * - `@isShort`: two lines of it, `@inReplyTo` under them
 */
export default class CommentsItemComponent extends Component {
    @service notifications;
    @tracked isEditing = false;
    @tracked isDeleting = false;

    get isMine() {
        return Boolean(this.args.comment.editable);
    }

    get author() {
        return this.isMine ? 'You' : commentAuthor(this.args.comment);
    }

    get initials() {
        return initials(commentAuthor(this.args.comment));
    }

    get time() {
        return commentTime(this.args.comment.created_at);
    }

    get isEdited() {
        return isEdited(this.args.comment);
    }

    get isNew() {
        return this.args.source?.newestId === this.args.comment.id;
    }

    /** What goes with it when it is deleted. */
    get deletes() {
        const count = repliesOf(this.args.comment).length;
        if (!count) {
            return { title: 'Delete this comment?', text: 'It is gone for everyone. This cannot be undone.' };
        }
        const replies = count === 1 ? 'its reply' : `its ${count} replies`;
        return { title: `Delete this comment and ${replies}?`, text: 'They are gone for everyone. This cannot be undone.' };
    }

    @action edit() {
        this.isDeleting = false;
        this.isEditing = true;
    }

    @action stopEditing() {
        this.isEditing = false;
    }

    @action askDelete() {
        this.isDeleting = true;
    }

    @action keep() {
        this.isDeleting = false;
    }

    @action focus(element) {
        element.focus();
    }

    @action async save(content) {
        await this.args.source.update(this.args.comment, content);
        this.isEditing = false;
    }

    @task({ drop: true }) *remove() {
        try {
            yield this.args.source.remove(this.args.comment);
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}
