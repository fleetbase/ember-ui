import Component from '@glimmer/component';
import { get } from '@ember/object';
import { initials } from '../../utils/shell';
import { feedTime } from '../activity-feed';

/**
 * `ActivityFeed::Comment` — one comment in the activity feed (K1): avatar,
 * author and time over a bubble, its replies indented under it, and Reply
 * (with `@onReply`) and Delete (when the comment is editable).
 */
export default class ActivityFeedCommentComponent extends Component {
    get author() {
        // `author` is an async belongsTo, a proxy: only `get` reads through it.
        // eslint-disable-next-line ember/no-get
        return get(this.args.comment, 'author.name') || 'Someone';
    }

    get initials() {
        return initials(this.author);
    }

    get time() {
        return feedTime(this.args.comment.created_at);
    }
}
