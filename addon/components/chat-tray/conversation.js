import { action } from '@ember/object';
import ChatWindowComponent from '../chat-window';
import { initials } from '../../utils/shell';

/**
 * `ChatTray::Conversation` — the open conversation in the chat card (G2).
 *
 * The chat window's own logic (the channel's socket feed, sending, attachments)
 * with the card's layout: a header with the conversation's name and who is in
 * it, the message log, and a composer.
 *
 * Arguments:
 * - `@channel` — the chat channel.
 * - `@onPopOut(channel)` — open it in its own floating chat window.
 * - `@onClose()` — close the card.
 */
export default class ChatTrayConversationComponent extends ChatWindowComponent {
    /** Everyone in the conversation but the person reading it. */
    // others and subtitle are read only inside {{#if this.isVisible}}, which is set once the reader
    // is found among the channel's participants: there is always a participants list by then.
    get others() {
        return (this.channel?.participants ?? /* istanbul ignore next */ []).filter((participant) => participant.user_uuid !== this.currentUser.id);
    }

    get title() {
        return this.channel?.title || this.channel?.name || this.others.map((participant) => participant.name).join(', ') || 'Untitled Chat';
    }

    get initials() {
        return initials(this.title).slice(0, 2) || '#';
    }

    get isOnline() {
        return this.others.some((participant) => participant.is_online);
    }

    get subtitle() {
        const count = this.channel?.participants?.length ?? /* istanbul ignore next */ 0;
        const online = this.others.filter((participant) => participant.is_online).length;
        return [`${count} ${count === 1 ? 'participant' : 'participants'}`, online ? `${online} online` : null].filter(Boolean).join(' · ');
    }

    get placeholder() {
        return `Message ${this.title}`;
    }

    @action updateMessage(event) {
        this.pendingMessageContent = event.target.value;
    }

    @action popOut() {
        this.args.onPopOut?.(this.channel);
    }

    @action close() {
        this.args.onClose?.();
    }
}
