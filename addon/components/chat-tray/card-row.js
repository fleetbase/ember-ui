import ChatTrayConversationRowComponent from './conversation-row';
import { initials } from '../../utils/shell';

/**
 * `ChatTray::CardRow` — a conversation in the chat card's list (G2): one
 * avatar, the name and time, the last message, and the unread count.
 * `@isCurrent` marks the conversation open beside the list.
 */
export default class ChatTrayCardRowComponent extends ChatTrayConversationRowComponent {
    /** A conversation without a name is named after the others in it. */
    get title() {
        const others = this.participants.filter((participant) => participant.user_uuid !== this.currentUser.id).map((participant) => participant.name);
        return this.channel?.title || this.channel?.name || others.join(', ') || 'Untitled Chat';
    }

    get isGroup() {
        return this.participants.length > 2;
    }

    get initials() {
        return this.isGroup ? '#' : initials(this.title).slice(0, 2) || '#';
    }

    get isOnline() {
        return this.participants.some((participant) => participant.user_uuid !== this.currentUser.id && participant.is_online);
    }
}
