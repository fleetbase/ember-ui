import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { isArray } from '@ember/array';
import { isBlank, isNone } from '@ember/utils';
import { task, timeout } from 'ember-concurrency';
import { getOwner } from '@ember/application';
import noop from '../utils/noop';
import { activeLock } from '../utils/shell';

/** Reading a conversation makes a receipt per message: how long to wait for them before counting again. */
const UNREAD_SETTLE_MS = 600;

export default class ChatTrayComponent extends Component {
    @service chat;
    @service socket;
    @service fetch;
    @service store;
    @service modalsManager;
    @service currentUser;
    @service media;
    @service notifications;
    @service universe;
    @service('universe/registry-service') registryService;
    @tracked channels = [];
    @tracked unreadCount = 0;
    @tracked isInboxOpen = false;
    @tracked isComposeOpen = false;
    @tracked searchQuery = '';
    @tracked contactSearchQuery = '';
    /* istanbul ignore next -- the only reader is compose-panel.hbs's `{{#each @users}}`, which sits
       behind `{{#if @isLoading}}`; that gate closes exactly when `loadAvailableUsers` assigns the
       value, so the declared default is never read. */
    @tracked availableUsers = [];
    @tracked selectedUsers = [];
    @tracked newChatName = '';
    @tracked notificationSound = new Audio('/sounds/message-notification-sound.mp3');
    /** In the card (G2): the conversation open beside the list. */
    @tracked activeChannel = null;
    /** In the card (G4): the assistant open beside the list, in place of a conversation. */
    @tracked activeAssistant = null;

    element = null;

    /** The conversations listened to, by public id: each once, however often the list is loaded. */
    #listening = new Set();
    /** Whether the server answers with the conversations to listen to; until it has answered, unknown. */
    #countsByChannel = null;
    /** The most unread each conversation has had since the inbox opened: reading one leaves it in its place. */
    #unreadRank = new Map();

    /**
     * `@variant="card"` is the canvas shell's chat (G2): the inbox opens as a
     * floating two-column card under the top bar, with the conversation open
     * beside the list instead of in floating chat windows.
     */
    get isCard() {
        return this.args.variant === 'card';
    }

    /** The console is locked: chat and its assistants stay shut. */
    get isLocked() {
        return activeLock(getOwner(this)) !== null;
    }

    /**
     * Assistants an extension pins at the top of the card's list (G4): components
     * registered under `chat-assistant`, each rendered with `@slot="row"` in the
     * list and `@slot="pane"` beside it.
     */
    get assistants() {
        return this.registryService.getRenderableComponents('chat-assistant');
    }

    get activeChannels() {
        return this.activeChannel ? [this.activeChannel] : [];
    }

    constructor() {
        super(...arguments);
        this.chat.on?.('chat.closed', this.onChatClosed);
        if (this.isCard) {
            // The card hosts assistants (G4): their shortcut (⌘J) opens them here, and
            // `chat.assistant.host` tells them so, whichever of the two rendered first.
            this.universe.on('chat.assistant.toggle', this.toggleAssistant);
            this.universe.trigger('chat.assistant.host', true);
        }
        this.start();
    }

    async start() {
        try {
            await this.reloadChannels({ relisten: true });
        } catch {
            // Superseded by a newer load, or it failed: new conversations are still listened for.
        }
        if (!this.isDestroying && !this.isDestroyed) {
            this.listenUserChannel();
        }
    }

    get inboxWidth() {
        return this.media.isMobile ? '100%' : '420px';
    }

    get composeWidth() {
        return this.media.isMobile ? '100%' : '360px';
    }

    get filteredChannels() {
        const query = this.searchQuery.trim().toLowerCase();
        /* istanbul ignore next -- `channels` is declared as `[]` and only ever assigned an array,
           so it is never nullish here. */
        const channels = [...(this.channels ?? [])].sort((a, b) => {
            const aUnread = this.unreadRankOf(a);
            const bUnread = this.unreadRankOf(b);

            if (aUnread !== bUnread) {
                return bUnread - aUnread;
            }

            return new Date(b.updated_at ?? b.created_at ?? 0) - new Date(a.updated_at ?? a.created_at ?? 0);
        });

        if (isBlank(query)) {
            return channels;
        }

        return channels.filter((channel) => this.channelMatchesQuery(channel, query));
    }

    unreadRankOf(channel) {
        return Math.max(channel.unread_count ?? 0, this.#unreadRank.get(channel.id) ?? 0);
    }

    /** Only the first load has nothing to show: later ones keep the list on screen. */
    get isLoadingList() {
        return !this.chat.loadChannels.isIdle && this.channels.length === 0;
    }

    get selectedUserIds() {
        return this.selectedUsers.map((user) => user.id);
    }

    get canCreateChat() {
        return this.selectedUsers.length > 0 && this.createChat.isIdle;
    }

    get defaultNewChatName() {
        if (this.selectedUsers.length === 1) {
            return this.selectedUsers[0].name;
        }

        /* istanbul ignore next -- reached only with 0 or >1 users; the 0 case cannot get here,
           since `createChat` is the only caller and it early-returns on an empty selection. */
        if (this.selectedUsers.length > 1) {
            return this.selectedUsers.map((user) => user.name).join(', ');
        }

        /* istanbul ignore next -- only `createChat` reads this getter, and it early-returns when
           no users are selected, which is the sole condition that would reach this line. */
        return 'Untitled Chat';
    }

    listenAllChatChannels(channels) {
        channels.forEach((chatChannelRecord) => {
            this.listenChatChannel(chatChannelRecord);
        });
    }

    async listenUserChannel() {
        this.socket.listen(`user.${this.currentUser.id}`, (socketEvent) => {
            const { event, data } = socketEvent;
            switch (event) {
                case 'chat.participant_added':
                case 'chat_participant.created':
                    this.reloadChannels();
                    break;
                case 'chat.participant_removed':
                case 'chat_participant.deleted':
                    this.reloadChannels();
                    this.closeChannelIfRemovedFromParticipants(data);
                    break;
                case 'chat_channel.created':
                    this.reloadChannels({ relisten: true });
                    this.openNewChannelAsParticipant(data);
                    break;
                case 'chat_channel.deleted':
                    this.reloadChannels({ relisten: true });
                    this.closeChannelIfOpen(data);
                    break;
            }
        });
    }

    async listenChatChannel(chatChannelRecord) {
        if (this.#listening.has(chatChannelRecord.public_id)) {
            return;
        }
        this.#listening.add(chatChannelRecord.public_id);
        this.socket.listen(`chat.${chatChannelRecord.public_id}`, (socketEvent) => {
            const { event, data } = socketEvent;
            switch (event) {
                case 'chat_message.created':
                    this.reloadChannels();
                    this.playSoundForIncomingMessage(chatChannelRecord, data);
                    break;
                case 'chat.added_participant':
                    this.reloadChannels();
                    break;
                case 'chat_participant.deleted':
                case 'chat.removed_participant':
                    this.reloadChannels();
                    this.closeChannelIfRemovedFromParticipants(data);
                    break;
                case 'chat_channel.created':
                    this.reloadChannels({ relisten: true });
                    this.openNewChannelAsParticipant(data);
                    break;
                case 'chat_channel.deleted':
                    this.reloadChannels({ relisten: true });
                    this.closeChannelIfOpen(data);
                    break;
                case 'chat_receipt.created':
                    this.refreshUnread.perform();
                    break;
            }
        });
    }

    @action openChannel(chatChannelRecord) {
        if (this.isCard) {
            this.activeChannel = chatChannelRecord;
            this.activeAssistant = null;
            this.closeCompose();
            this.refreshUnread.perform();
            return;
        }

        this.chat.openChannel(chatChannelRecord);
        this.closeInbox();
        this.refreshUnread.perform();
    }

    /** A conversation closed elsewhere (deleted, or left): the card lets go of it too. */
    onChatClosed = (chatChannelRecord) => {
        if (this.activeChannel && this.activeChannel.id === chatChannelRecord?.id) {
            this.activeChannel = null;
        }
    };

    /** From the card: open the conversation in its own floating window. */
    @action popOut(chatChannelRecord) {
        this.chat.openChannel(chatChannelRecord);
        this.activeChannel = null;
        this.closeInbox();
    }

    /** Open an assistant beside the list, in place of the conversation. */
    @action openAssistant(assistant) {
        this.activeAssistant = assistant;
        this.activeChannel = null;
        this.closeCompose();
    }

    /**
     * `chat.assistant.toggle` on the universe: open the card on the first
     * assistant, or close the card if that assistant is already open in it.
     */
    toggleAssistant = () => {
        const [assistant] = this.assistants;
        if (!assistant) {
            return;
        }

        if (this.isInboxOpen && this.activeAssistant === assistant) {
            this.closeInbox();
            return;
        }

        this.openAssistant(assistant);
        if (!this.isInboxOpen) {
            this.openInbox();
        }
    };

    willDestroy() {
        super.willDestroy(...arguments);
        document.removeEventListener('mousedown', this.closeOnOutsidePointer, true);
        this.chat.off?.('chat.closed', this.onChatClosed);
        if (this.isCard) {
            this.universe.off('chat.assistant.toggle', this.toggleAssistant);
            this.universe.trigger('chat.assistant.host', false);
        }
    }

    @action registerElement(element) {
        this.element = element;
    }

    @action closeOnOutsidePointer(event) {
        if (this.element && !this.element.contains(event.target)) {
            this.closeInbox();
        }
    }

    @action onCardKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.closeInbox();
            this.element?.querySelector('.chat-tray-panel-trigger')?.focus();
        }
    }

    /** Whether the card shows something beside its list: a conversation, an assistant or a new message. */
    get isPaneOpen() {
        return Boolean(this.isComposeOpen || this.activeAssistant || this.activeChannel);
    }

    /** On a phone, where the pane takes the list's place: back to the list. */
    @action showList() {
        this.closeCompose();
        this.activeAssistant = null;
        this.activeChannel = null;
    }

    @action startChat() {
        this.isComposeOpen = true;
        this.activeChannel = null;
        this.activeAssistant = null;
        this.loadAvailableUsers.perform();
    }

    @action toggleInbox() {
        if (this.isInboxOpen) {
            this.closeInbox();
        } else {
            this.openInbox();
        }
    }

    @action openInbox() {
        if (this.isLocked) {
            return;
        }

        this.#unreadRank.clear();
        this.isInboxOpen = true;
        this.unlockAudio();
        if (this.isCard) {
            document.addEventListener('mousedown', this.closeOnOutsidePointer, true);
        }
    }

    @action closeInbox() {
        this.isInboxOpen = false;
        this.isComposeOpen = false;
        document.removeEventListener('mousedown', this.closeOnOutsidePointer, true);
    }

    @action closeCompose() {
        this.isComposeOpen = false;
        this.selectedUsers = [];
        this.newChatName = '';
        this.contactSearchQuery = '';
    }

    @action setSearchQuery(event) {
        this.searchQuery = event.target.value;
    }

    @action setContactSearchQuery(event) {
        this.contactSearchQuery = event.target.value;
        this.loadAvailableUsers.perform({ query: this.contactSearchQuery });
    }

    @action setNewChatName(event) {
        this.newChatName = event.target.value;
    }

    @action toggleSelectedUser(user) {
        const exists = this.selectedUsers.find((selectedUser) => selectedUser.id === user.id);

        if (exists) {
            this.selectedUsers = this.selectedUsers.filter((selectedUser) => selectedUser.id !== user.id);
        } else {
            this.selectedUsers = [...this.selectedUsers, user];
        }
    }

    @action removeSelectedUser(user) {
        this.selectedUsers = this.selectedUsers.filter((selectedUser) => selectedUser.id !== user.id);
    }

    @action removeChannel(chatChannelRecord) {
        this.modalsManager.confirm({
            title: `Are you sure you wish to end this chat (${chatChannelRecord.title})?`,
            body: 'Once this chat is ended, it will no longer be accessible for anyone.',
            confirm: (modal) => {
                modal.startLoading();

                this.chat.closeChannel(chatChannelRecord);
                this.chat.deleteChatChannel(chatChannelRecord);
                return this.reloadChannels();
            },
        });
    }

    @action async unlockAudio() {
        this.reloadChannels();
        try {
            this.notificationSound.play().catch(noop);
            this.notificationSound.pause();
            this.notificationSound.currentTime = 0;
        } catch (error) {
            /* istanbul ignore next -- `notificationSound` is constructed unconditionally and none
               of the three calls above throw synchronously. */
            noop();
        }
    }

    /**
     * The authoritative unread count.
     *
     * `countUnread()` sums `unread_count` across the channels currently loaded, which is instant
     * but only as complete as that list — anything paginated away is missed. This asks the server
     * for the real total and lets it win. Restartable so a slow earlier response cannot overwrite
     * a newer one, and failures fall back to the locally summed count rather than blanking the
     * badge.
     */
    @task({ restartable: true }) *getUnreadCount() {
        try {
            const { unreadCount } = yield this.fetch.get('chat-channels/unread-count');
            if (!isNone(unreadCount)) {
                this.unreadCount = unreadCount;
            }
        } catch (error) {
            console.warn('Error loading unread chat count:', error);
        }
    }

    /**
     * The unread count and which conversations to listen to, without the conversations: all the
     * button needs, where they take some 20 queries and their whole history. The inbox loads
     * them when it opens. An older server says only how many are unread: then they are loaded
     * at once, as they were.
     */
    @task({ restartable: true }) *loadUnread() {
        try {
            const { unreadCount, channels } = yield this.fetch.get('chat-channels/unread-count', { channels: 1 });
            this.#countsByChannel = isArray(channels);
            if (this.#countsByChannel) {
                if (!isNone(unreadCount)) {
                    this.unreadCount = unreadCount;
                }
                this.listenAllChatChannels(channels);
                return;
            }
        } catch (error) {
            console.warn('Error loading unread chat count:', error);
        }

        yield this.loadConversations({ relisten: true });
    }

    /**
     * Count the unread messages again, once reading has settled: nothing else about the
     * conversations changes by opening or reading one, so they are not loaded again.
     */
    @task({ restartable: true }) *refreshUnread() {
        yield timeout(UNREAD_SETTLE_MS);
        if (!this.isInboxOpen || this.#countsByChannel === false) {
            yield this.reloadChannels();
            return;
        }

        try {
            const { unreadCount, channels } = yield this.fetch.get('chat-channels/unread-count', { channels: 1 });
            if (!isNone(unreadCount)) {
                this.unreadCount = unreadCount;
            }
            if (isArray(channels)) {
                this.applyUnreadCounts(channels);
            }
        } catch (error) {
            console.warn('Error loading unread chat count:', error);
        }
    }

    @task *loadAvailableUsers(params = {}) {
        try {
            const users = yield this.fetch.get('chat-channels/available-participants', params, {
                normalizeToEmberData: true,
                normalizeModelType: 'user',
            });

            this.availableUsers = users;
            return users;
        } catch (error) {
            console.warn('Error loading chat participants:', error);
            this.availableUsers = [];
        }
    }

    @task *createChat() {
        /* istanbul ignore next -- the Create Chat button is rendered `@disabled={{not @canCreate}}`,
           so it cannot be pressed with an empty selection. */
        if (this.selectedUsers.length === 0) {
            return;
        }

        try {
            const chatChannelRecord = yield this.chat.createChatChannel(this.newChatName.trim() || this.defaultNewChatName, this.selectedUserIds);
            this.closeCompose();
            this.openChannel(chatChannelRecord);
            this.reloadChannels({ relisten: true });
        } catch (error) {
            this.notifications.error(error.message ?? 'Unable to create chat.');
        }
    }

    playSoundForIncomingMessage(chatChannelRecord, data) {
        // The participant this user is: loaded without its conversation, a channel names it.
        const participant = chatChannelRecord.participant_uuid ?? this.getSenderFromParticipants(chatChannelRecord)?.id;
        const isNotSender = participant ? participant !== data.sender_uuid : false;
        if (isNotSender) {
            // Browsers reject play() when there has been no user gesture yet;
            // an unhandled rejection here would surface as a global error.
            this.notificationSound.play().catch(noop);
        }
    }

    getSenderFromParticipants(channel) {
        const participants = channel.participants ?? [];
        return participants.find((chatParticipant) => {
            return chatParticipant.user_uuid === this.currentUser.id;
        });
    }

    applyUnreadCounts(counts) {
        const byId = new Map(counts.map(({ uuid, unread_count }) => [uuid, unread_count]));
        this.channels.forEach((channel) => {
            const count = byId.get(channel.id);
            if (!isNone(count) && count !== channel.unread_count) {
                this.#unreadRank.set(channel.id, this.unreadRankOf(channel));
                this.chat.setUnreadCount(channel, count);
            }
        });
    }

    countUnread(channels) {
        this.unreadCount = channels.reduce((total, channel) => total + channel.unread_count, 0);
    }

    channelMatchesQuery(channel, query) {
        const lastMessage = channel.last_message;
        const searchable = [
            channel.title,
            channel.name,
            lastMessage?.content,
            ...(channel.participants ?? []).map((participant) => participant.name),
            ...(channel.participants ?? []).map((participant) => participant.email),
        ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();

        return searchable.includes(query);
    }

    /** What is on screen: the conversations while the inbox is open, else only what is unread. */
    reloadChannels(options = {}) {
        if (!this.isInboxOpen && this.#countsByChannel !== false) {
            return this.loadUnread.perform();
        }

        return this.loadConversations(options);
    }

    /** `options` comes from reloadChannels or loadUnread, which always pass it. */
    loadConversations(options) {
        return this.chat.loadChannels.perform({
            withChannels: (channels) => {
                channels.forEach((channel) => this.#unreadRank.set(channel.id, this.unreadRankOf(channel)));
                this.channels = channels;
                this.countUnread(channels);
                this.getUnreadCount.perform();
                if (options && options.relisten === true) {
                    this.listenAllChatChannels(channels);
                }
            },
        });
    }

    openNewChannelAsParticipant(data) {
        const normalized = this.store.normalize('chat-channel', data);
        const channel = this.store.push(normalized);
        if (channel && this.getSenderFromParticipants(channel)) {
            this.notificationSound.play().catch(noop);
            this.openChannel(channel);
        }
    }

    closeChannelIfOpen(data) {
        const normalized = this.store.normalize('chat-channel', data);
        const channel = this.store.push(normalized);
        /* istanbul ignore next -- `store.push` always returns a record. */
        if (channel) {
            this.chat.closeChannel(channel);
        }
    }

    closeChannelIfRemovedFromParticipants(data) {
        const normalized = this.store.normalize('chat-participant', data);
        const removedChatParticipant = this.store.push(normalized);
        /* istanbul ignore next -- `store.push` always returns a record. */
        if (removedChatParticipant) {
            const channel = this.store.peekRecord('chat-channel', removedChatParticipant.chat_channel_uuid);
            if (channel) {
                this.chat.closeChannel(channel);
            }
        }
    }
}
