import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { repliesOf } from '../../utils/comment-list';

/** `Comments::Conversation`: a comment, its replies on one level, and the field for another. */
export default class CommentsConversationComponent extends Component {
    @tracked isReplying = false;

    get replies() {
        return repliesOf(this.args.comment);
    }

    @action reply() {
        this.isReplying = true;
    }

    @action stopReplying() {
        this.isReplying = false;
    }

    @action async send(content) {
        await this.args.source.post(content, this.args.comment);
        this.isReplying = false;
    }
}
