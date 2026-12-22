import { get } from '@ember/object';
import { differenceInMinutes, format, isSameDay, isSameYear, subDays } from 'date-fns';

/** A comment is saved a moment after it is made; only later than that is it edited. */
const EDITED_AFTER_MS = 2000;

const timeOf = (value) => new Date(value ?? 0).getTime() || 0;
/** An async relationship is a promise around its records, not a list. */
const listOf = (value) => {
    const list = typeof value?.[Symbol.iterator] === 'function' ? value : value?.content;
    return list ? [...list] : [];
};
const oldestFirst = (comments) => comments.sort((a, b) => timeOf(a.created_at) - timeOf(b.created_at));

/** `just now`, `5 min ago` within the hour, `08:44` that day, `20 Dec, 16:40` before. */
export function commentTime(value, now = new Date()) {
    const at = timeOf(value);
    if (!at) {
        return '';
    }
    const minutes = differenceInMinutes(now, at);
    if (minutes < 1) {
        return 'just now';
    }
    if (minutes < 60) {
        return `${minutes} min ago`;
    }
    return isSameDay(at, now) ? format(at, 'HH:mm') : format(at, isSameYear(at, now) ? 'd MMM, HH:mm' : 'd MMM yyyy, HH:mm');
}

export function commentDay(value, now = new Date()) {
    const at = timeOf(value);
    if (isSameDay(at, now)) {
        return 'Today';
    }
    if (isSameDay(at, subDays(now, 1))) {
        return 'Yesterday';
    }
    return format(at, isSameYear(at, now) ? 'EEEE d MMMM' : 'd MMMM yyyy');
}

/** Only its author may change a comment, which is how the console knows it is yours. */
export function commentAuthor(comment) {
    // `author` is an async belongsTo, a proxy: only `get` reads through it.
    // eslint-disable-next-line ember/no-get
    return get(comment, 'author.name') || 'Someone';
}

export function isEdited(comment) {
    return timeOf(comment.updated_at) - timeOf(comment.created_at) > EDITED_AFTER_MS;
}

/** The replies under a comment, and theirs, on one level, oldest first. */
export function repliesOf(comment) {
    return oldestFirst(listOf(comment.replies).flatMap((reply) => [reply, ...repliesOf(reply)]));
}

/** Comments with their replies, oldest first: `{ comment, replies }`. */
export function commentThreads(comments) {
    return oldestFirst(listOf(comments)).map((comment) => ({ comment, replies: repliesOf(comment) }));
}

/** The threads by the day they began. */
export function threadDays(comments, now = new Date()) {
    const days = [];
    commentThreads(comments).forEach((thread) => {
        const label = commentDay(thread.comment.created_at, now);
        const last = days[days.length - 1];
        if (last?.label === label) {
            last.threads.push(thread);
        } else {
            days.push({ label, threads: [thread] });
        }
    });
    return days;
}

export function countComments(comments) {
    return commentThreads(comments).reduce((sum, { replies }) => sum + 1 + replies.length, 0);
}

/** The newest ones, replies too, the last at the bottom: `{ comment, inReplyTo }`. */
export function latestComments(comments, most = 2) {
    const all = commentThreads(comments).flatMap(({ comment, replies }) => [
        { comment, inReplyTo: null },
        ...replies.map((reply) => ({ comment: reply, inReplyTo: comment.editable ? 'you' : commentAuthor(comment) })),
    ]);
    return all.sort((a, b) => timeOf(a.comment.created_at) - timeOf(b.comment.created_at)).slice(-most);
}
