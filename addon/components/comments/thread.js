import Component from '@glimmer/component';
import { action } from '@ember/object';
import { threadDays } from '../../utils/comment-list';

/** `Comments::Thread`: all of a record's comments, oldest first by day, with the line to write on under them. */
export default class CommentsThreadComponent extends Component {
    get days() {
        return threadDays(this.args.source.comments);
    }

    get count() {
        return this.args.source.comments.length;
    }

    /** The newest are at the bottom. */
    @action toEnd(element) {
        element.scrollTop = element.scrollHeight;
    }
}
