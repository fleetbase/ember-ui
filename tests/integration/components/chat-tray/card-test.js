import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, fillIn, find, findAll, render, settled, triggerEvent, triggerKeyEvent, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { set } from '@ember/object';
import { setupShellTheme, eachShellTheme, renderShell } from '@fleetbase/ember-ui/test-support';
import { setupShellStubs } from '../../../helpers/shell-stubs';
import { tracked } from '@glimmer/tracking';

function participant(id, userId, name, extra = {}) {
    return { id, user_uuid: userId, name, avatar_url: null, ...extra };
}

function channels() {
    return [
        {
            id: 'chat-1',
            public_id: 'chat_public_1',
            name: '',
            unread_count: 2,
            created_by_uuid: 'test-user-1',
            participants: [participant('p-self', 'test-user-1', 'Test User'), participant('p-kenji', 'user-2', 'Kenji Tan', { is_online: true })],
            last_message: { content: 'Gate says 15 min wait', createdAgo: '2 min', sender: { name: 'Kenji Tan' }, attachments: [] },
            feed: [
                {
                    type: 'message',
                    record: {
                        id: 'm-1',
                        sender_uuid: 'p-kenji',
                        sender: { name: 'Kenji Tan', avatar_url: null },
                        content: 'Arrived at Changi Airfreight',
                        createdAgo: '3 minutes ago',
                        attachments: [],
                        receipts: [],
                        doesntHaveReadReceipt: () => false,
                    },
                },
            ],
            reloadParticipants() {},
        },
        {
            id: 'chat-2',
            public_id: 'chat_public_2',
            title: 'dispatch',
            unread_count: 0,
            created_by_uuid: 'user-9',
            participants: [participant('p-self-2', 'test-user-1', 'Test User'), participant('p-a', 'user-3', 'Amara Chen'), participant('p-b', 'user-4', 'Mira Rahman')],
            last_message: null,
            createdAgo: 'Mon',
            feed: [],
            reloadParticipants() {},
        },
        {
            id: 'chat-3',
            public_id: 'chat_public_3',
            name: 'Not mine',
            unread_count: 0,
            participants: [participant('p-x', 'user-7', 'Someone Else')],
            feed: [],
            reloadParticipants() {},
        },
    ];
}

const TRIGGER = '.chat-tray-panel-trigger';

/** A channel whose unread count is tracked, as on a chat-channel record. */
class TrackedChannel {
    @tracked unread_count;

    constructor(attributes) {
        Object.assign(this, attributes);
    }
}

module('Integration | Component | chat-tray (card)', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);

    hooks.beforeEach(function () {
        this.list = channels();
        this.chat = this.owner.lookup('service:chat');
        this.chat.loadChannels.perform = ({ withChannels } = {}) => {
            withChannels?.(this.list);
            return Promise.resolve(this.list);
        };
        this.chat.reloadChannels = () => Promise.resolve(this.list);
        this.fetch = this.owner.lookup('service:fetch');
        this.fetch.responses = { ...(this.fetch.responses ?? {}), 'chat-channels/unread-count': { unreadCount: 2 } };
    });

    test('the trigger opens a two-column card: conversations, and an empty pane', async function (assert) {
        await render(hbs`<ChatTray @variant="card" />`);

        assert.dom(TRIGGER).hasClass('fb-top-bar-icon-button').hasAttribute('aria-haspopup', 'dialog').hasAttribute('aria-expanded', 'false');
        assert.dom('.fb-chat-card').doesNotExist();

        await click(TRIGGER);
        assert.dom(TRIGGER).hasAttribute('aria-expanded', 'true');
        assert.dom('.fb-chat-card').hasAttribute('role', 'dialog').hasAttribute('aria-label', 'Chat');
        assert.dom('.fb-chat-list-title').hasText('Chat');
        assert.dom('.chat-inbox-panel').doesNotExist('not the classic drawer');

        const kenji = '[data-chat-row="chat-1"]';
        assert.dom(`${kenji} .fb-chat-row-title`).hasText('Kenji Tan', 'an unnamed conversation is named after the others in it');
        assert.dom(`${kenji} .fb-chat-row-time`).hasText('2 min');
        assert.dom(`${kenji} .fb-chat-row-preview`).hasText('Kenji Tan: Gate says 15 min wait');
        assert.dom(`${kenji} .fb-chat-row-unread`).hasText('2').hasAttribute('aria-label', '2 unread');
        assert.dom(`${kenji}`).hasClass('has-unread');
        assert.dom(`${kenji} .fb-chat-presence`).exists('someone in it is online');
        assert.dom(`${kenji} .fb-chat-avatar`).doesNotHaveClass('is-group');

        const dispatch = '[data-chat-row="chat-2"]';
        assert.dom(`${dispatch} .fb-chat-avatar`).hasClass('is-group').hasText('#');
        assert.dom(`${dispatch} .fb-chat-row-preview`).hasText('No messages yet');
        assert.dom(`${dispatch} .fb-chat-row-time`).hasText('Mon');
        assert.dom(`${dispatch} .fb-chat-row-unread`).doesNotExist();
        assert.dom(`${dispatch} .fb-chat-presence`).doesNotExist();

        assert.dom('.fb-chat-empty').containsText('Choose a conversation, or start a new one.');
    });

    test('a conversation opens beside the list, and its composer sends', async function (assert) {
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);
        await click('[data-chat-row="chat-1"]');

        assert.dom('[data-chat-row="chat-1"]').hasAttribute('aria-current', 'true');
        assert.dom('.fb-chat-card').exists('the card stays open');
        assert.notOk(
            this.chat.calls.some((call) => call.method === 'openChannel'),
            'no floating window'
        );
        assert.dom('.fb-chat-conversation-title').hasText('Kenji Tan', 'named after the others in it');
        assert.dom('.fb-chat-conversation-subtitle').hasText('2 participants · 1 online');
        assert.dom('.fb-chat-conversation-header .fb-chat-avatar').hasText('KT');
        assert.dom('.fb-chat-conversation-header .fb-chat-presence').exists();
        assert.dom('.fb-chat-log').hasAttribute('role', 'log').hasAttribute('aria-label', 'Messages in Kenji Tan');
        assert.dom('.fb-chat-log .chat-message-content-bubble').hasText('Arrived at Changi Airfreight');

        assert.dom('[data-test-chat-input]').hasAttribute('placeholder', 'Message Kenji Tan');
        assert.dom('[data-test-chat-send]').isDisabled('nothing to send yet');
        assert.dom('input[type="file"][data-test-chat-attach]').hasAttribute('aria-label', 'Attach file').doesNotHaveAttribute('hidden', 'the file input takes focus');
        await fillIn('[data-test-chat-input]', 'Thanks, bay B');
        assert.dom('.fb-chat-input').hasClass('has-text');
        assert.dom('[data-test-chat-send]').isNotDisabled();
        await click('[data-test-chat-send]');
        const sent = this.chat.calls.find((call) => call.method === 'sendMessage');
        assert.strictEqual(sent.args[2], 'Thanks, bay B');
        assert.dom('[data-test-chat-input]').hasValue('', 'cleared once sent');

        await fillIn('[data-test-chat-input]', 'On my way');
        await triggerKeyEvent('[data-test-chat-input]', 'keypress', 13);
        assert.strictEqual(this.chat.calls.filter((call) => call.method === 'sendMessage').length, 2, 'Enter sends too');

        await click('[data-chat-row="chat-2"]');
        assert.dom('.fb-chat-conversation-title').hasText('dispatch');
        assert.dom('.fb-chat-conversation-subtitle').hasText('3 participants');
        assert.dom('.fb-chat-conversation-header .fb-chat-presence').doesNotExist();
    });

    test('pop out, close, Escape and a click outside', async function (assert) {
        await render(hbs`<button type="button" class="elsewhere">elsewhere</button><ChatTray @variant="card" />`);
        await click(TRIGGER);
        await click('[data-chat-row="chat-1"]');

        await click('[data-test-chat-pop-out]');
        const opened = this.chat.calls.filter((call) => call.method === 'openChannel');
        assert.strictEqual(opened.length, 1, 'popped out into its own window');
        assert.strictEqual(opened[0].args[0].id, 'chat-1');
        assert.dom('.fb-chat-card').doesNotExist('and the card closes');

        await click(TRIGGER);
        assert.dom('.fb-chat-empty').exists('popping out let go of the conversation');
        await click('[data-chat-row="chat-1"]');
        await click('[data-test-chat-close]');
        assert.dom('.fb-chat-card').doesNotExist();

        await click(TRIGGER);
        assert.dom('.fb-chat-conversation').exists('it opens again where it was');
        await triggerKeyEvent('.fb-chat-card', 'keydown', 'Enter');
        assert.dom('.fb-chat-card').exists('other keys leave it');
        await triggerKeyEvent('.fb-chat-card', 'keydown', 'Escape');
        assert.dom('.fb-chat-card').doesNotExist('Escape closes it');
        assert.dom(TRIGGER).isFocused('and focus goes back to the trigger');

        await click(TRIGGER);
        await triggerEvent('.fb-chat-card', 'mousedown');
        assert.dom('.fb-chat-card').exists('a click inside keeps it');
        await triggerEvent('.elsewhere', 'mousedown');
        assert.dom('.fb-chat-card').doesNotExist('a click outside closes it');

        await click(TRIGGER);
        await click(TRIGGER);
        assert.dom('.fb-chat-card').doesNotExist('the trigger toggles it');
    });

    test('a conversation closed elsewhere leaves the card; one you are not in says so', async function (assert) {
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);
        await click('[data-chat-row="chat-1"]');

        this.chat.trigger('chat.closed', { id: 'chat-2' });
        await settled();
        assert.dom('.fb-chat-conversation').exists('another conversation closing changes nothing');
        this.chat.trigger('chat.closed', this.list[0]);
        await settled();
        assert.dom('.fb-chat-conversation').doesNotExist();
        assert.dom('.fb-chat-empty').exists();

        // The chat window shows it is not theirs, then lets go of it (after 300ms, which click waits out).
        await click('[data-chat-row="chat-3"]');
        assert.true(
            this.chat.calls.some((call) => call.method === 'closeChannel' && call.args[0].id === 'chat-3'),
            'the chat window lets go of a conversation they are not in'
        );
        assert.dom('[data-chat-row="chat-3"]').doesNotHaveAttribute('aria-current', 'and so does the card');
        assert.dom('.fb-chat-empty').containsText('Choose a conversation');
    });

    test('New message composes in the right pane, and the new chat opens there', async function (assert) {
        this.fetch.responses['chat-channels/available-participants'] = [{ id: 'user-2', name: 'Kenji Tan', email: 'k@example.test', avatar_url: null }];
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);
        await click('[data-chat-row="chat-1"]');

        await click('[data-test-chat-new]');
        assert.dom('.fb-chat-main .chat-compose-panel').exists('the form takes the right pane');
        assert.dom('.fb-chat-conversation').doesNotExist();
        assert.dom('.chat-compose-overlay').doesNotExist('no drawer');
        assert.dom('[data-chat-row="chat-1"]').doesNotHaveAttribute('aria-current');

        await click('.chat-compose-panel [aria-label="Close new chat"]');
        assert.dom('.fb-chat-empty').exists();

        await click('[data-test-chat-start]');
        assert.dom('.fb-chat-main .chat-compose-panel').exists('the empty pane starts one too');
    });

    test('search narrows the list; an empty list says so', async function (assert) {
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);
        await fillIn('.fb-chat-search input', 'dispatch');
        assert.deepEqual(
            findAll('[data-chat-row]').map((row) => row.dataset.chatRow),
            ['chat-2']
        );
        await fillIn('.fb-chat-search input', 'nobody here');
        assert.dom('.fb-chat-list-note').hasText('No conversations match.');

        this.list.splice(0);
        await fillIn('.fb-chat-search input', '');
        assert.dom('.fb-chat-list-note').hasText('No conversations yet.');
    });

    test('a conversation with nobody else in it and no name', async function (assert) {
        this.list.splice(0, this.list.length, { id: 'chat-9', public_id: 'p9', participants: [participant('p-self', 'test-user-1', 'Test User')], feed: [], reloadParticipants() {} });
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);
        assert.dom('[data-chat-row="chat-9"] .fb-chat-row-title').hasText('Untitled Chat');
        assert.dom('[data-chat-row="chat-9"] .fb-chat-avatar').hasText('UC');
        await click('[data-chat-row="chat-9"]');
        assert.dom('.fb-chat-conversation-title').hasText('Untitled Chat');
        assert.dom('.fb-chat-conversation-subtitle').hasText('1 participant');
    });

    test('a conversation named only in blanks has a # avatar', async function (assert) {
        this.list.splice(0, this.list.length, {
            id: 'chat-8',
            public_id: 'p8',
            title: '   ',
            participants: [participant('p-self', 'test-user-1', 'Test User')],
            feed: [],
            reloadParticipants() {},
        });
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);
        assert.dom('[data-chat-row="chat-8"] .fb-chat-avatar').hasText('#');
        await click('[data-chat-row="chat-8"]');
        assert.dom('.fb-chat-conversation .fb-chat-avatar').hasText('#');
    });

    test('while conversations load, the list says so', async function (assert) {
        this.chat.loadChannels.isIdle = false;
        this.chat.loadChannels.perform = () => new Promise(() => {});
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);
        assert.dom('.fb-chat-list-note').hasText('Loading conversations…');
    });

    test('a conversation opens without loading the list again: only what is unread is counted', async function (assert) {
        let loads = 0;
        const { perform } = this.chat.loadChannels;
        this.chat.loadChannels.perform = (options) => {
            loads++;
            return perform(options);
        };
        this.chat.setUnreadCount = (channel, count) => set(channel, 'unread_count', count);
        this.list[1].unread_count = 1;
        this.list = this.list.map((channel) => new TrackedChannel(channel));
        // A server that names the conversations with their counts, so they need not be loaded again.
        this.fetch.responses['chat-channels/unread-count'] = {
            unreadCount: 1,
            channels: [
                { uuid: 'chat-1', unread_count: 0 },
                { uuid: 'chat-2', unread_count: 1 },
                { uuid: 'chat-3', unread_count: 0 },
            ],
        };
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);
        const before = loads;
        const order = () => findAll('[data-chat-row]').map((row) => row.dataset.chatRow);
        assert.deepEqual(order(), ['chat-1', 'chat-2', 'chat-3']);

        this.fetch.responses['chat-channels/unread-count'] = {
            unreadCount: 1,
            channels: [
                { uuid: 'chat-1', unread_count: 0 },
                { uuid: 'chat-2', unread_count: 1 },
                { uuid: 'elsewhere', unread_count: 0 },
            ],
        };
        await click('[data-chat-row="chat-1"]');
        // The count is asked again once reading has settled (UNREAD_SETTLE_MS).
        await waitUntil(() => !find('[data-chat-row="chat-1"] .fb-chat-row-unread'), { timeout: 3000 });

        assert.strictEqual(loads, before, 'the conversations are not loaded again');
        assert.dom('[data-chat-row="chat-1"] .fb-chat-row-unread').doesNotExist('it is read now');
        assert.dom('[data-chat-row="chat-2"] .fb-chat-row-unread').hasText('1');
        assert.dom('.fb-top-bar-badge').hasText('1');
        assert.deepEqual(order(), ['chat-1', 'chat-2', 'chat-3'], 'and it stays where it was clicked');
    });

    test('a later load keeps the list on screen', async function (assert) {
        await render(hbs`<ChatTray @variant="card" />`);
        this.chat.loadChannels.isIdle = false;
        await click(TRIGGER);
        assert.dom('[data-chat-row]').exists({ count: 3 });
        assert.dom('.fb-chat-list-note').doesNotExist();
    });

    module('in the shell', function (hooks) {
        setupShellTheme(hooks);

        eachShellTheme((theme) => {
            test(`the card sits under the top bar, flush right, 780px wide, in ${theme}`, async function (assert) {
                await renderShell(hbs`<Layout::Canvas><:chrome><Layout::TopBar /></:chrome></Layout::Canvas>`, { theme });
                await click(`.fb-top-bar ${TRIGGER}`);

                const cardElement = find('.fb-chat-card');
                const bar = find('.fb-top-bar').getBoundingClientRect();
                const card = cardElement.getBoundingClientRect();
                const scale = card.width / cardElement.offsetWidth;
                assert.strictEqual(cardElement.offsetWidth, 780);
                assert.strictEqual(find('.fb-chat-list').offsetWidth, 276);
                assert.strictEqual(Math.round((card.top - bar.bottom) / scale), 8, `8px under the bar (${card.top} vs ${bar.bottom})`);
                assert.strictEqual(Math.round((bar.right - card.right) / scale), 0, 'flush with its right edge');
            });
        });
    });
});
