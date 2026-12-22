import Component from '@glimmer/component';
import { countComments, latestComments } from '../../utils/comment-list';

const SHOWN = 2;

/**
 * `Comments::Glance`: a record's latest two comments and a line to write on, for a sheet.
 * `@onOpen` shows the whole thread, `@source` is a `CommentSource`.
 */
export default class CommentsGlanceComponent extends Component {
    get latest() {
        return latestComments(this.args.source.comments, SHOWN);
    }

    get earlier() {
        return Math.max(0, countComments(this.args.source.comments) - SHOWN);
    }
}
