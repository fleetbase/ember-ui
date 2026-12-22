import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, fillIn, find, render, settled, triggerEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Component from '@glimmer/component';
import Service from '@ember/service';
import { setComponentTemplate } from '@ember/component';
import { setupShellTheme, eachShellTheme, renderShell, shellToken } from '@fleetbase/ember-ui/test-support';
import { setupShellStubs } from '../../../helpers/shell-stubs';

/** An assistant as an extension registers one: a row and a pane from one component. */
class TestAssistant extends Component {}
setComponentTemplate(
    hbs`{{#if (eq @slot "row")}}
            <ChatTray::AssistantRow @title="Helper" @subtitle="Ask me" @isCurrent={{@isCurrent}} @onOpen={{@onOpen}} />
        {{else}}
            <ChatTray::AssistantPane @title="Helper" @prompt="" @onPromptInput={{this.noop}} @onSubmit={{this.noop}} @onClose={{@onClose}}>
                <p data-test-helper-turn>Hello</p>
            </ChatTray::AssistantPane>
        {{/if}}`,
    TestAssistant
);

const TRIGGER = '.chat-tray-panel-trigger';
const ROW = '[data-test-assistant-row]';
const PANE = '[data-test-assistant-pane]';

function channels() {
    return [
        {
            id: 'chat-1',
            public_id: 'chat_public_1',
            title: 'dispatch',
            unread_count: 0,
            participants: [{ id: 'p-self', user_uuid: 'test-user-1', name: 'Test User' }],
            last_message: null,
            feed: [],
            reloadParticipants() {},
        },
    ];
}

module('Integration | Component | chat-tray (G4 assistant)', function (hooks) {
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
        this.fetch.responses = { ...(this.fetch.responses ?? {}), 'chat-channels/unread-count': { unreadCount: 0 } };
        this.registry = this.owner.lookup('service:universe/registry-service');
        this.universe = this.owner.lookup('service:universe');
    });

    test('a registered assistant is pinned above the conversations and opens beside them', async function (assert) {
        this.registry.renderableComponents['chat-assistant'] = [TestAssistant];
        await render(hbs`<ChatTray @variant="card" />`);
        await click(TRIGGER);

        assert.dom(`.fb-chat-rows > ${ROW}:first-child`).exists('pinned at the top of the list');
        assert.dom(`${ROW} .fb-chat-row-title`).hasText('Helper');
        assert.dom(ROW).doesNotHaveAttribute('aria-current');

        await click(ROW);
        assert.dom(ROW).hasAttribute('aria-current', 'true');
        assert.dom(PANE).exists();
        assert.dom('[data-test-helper-turn]').hasText('Hello');
        assert.dom('.fb-chat-empty').doesNotExist();

        await click('[data-chat-row="chat-1"]');
        assert.dom(PANE).doesNotExist('a conversation takes its place');
        assert.dom(ROW).doesNotHaveAttribute('aria-current');
        assert.dom('[data-chat-row="chat-1"]').hasAttribute('aria-current', 'true');

        await click(ROW);
        assert.dom('[data-chat-row="chat-1"]').doesNotHaveAttribute('aria-current', 'and the conversation lets go');

        await click('[data-test-chat-new]');
        assert.dom(PANE).doesNotExist('New message takes its place too');
        assert.dom(ROW).doesNotHaveAttribute('aria-current');

        await click(ROW);
        await click('[data-test-assistant-close]');
        assert.dom('.fb-chat-card').doesNotExist('× closes the card');
    });

    test('chat.assistant.toggle opens the card on the assistant, and closes it again', async function (assert) {
        const hosted = [];
        this.universe.on('chat.assistant.host', (isHosted) => hosted.push(isHosted));
        this.registry.renderableComponents['chat-assistant'] = [TestAssistant];
        this.set('show', true);
        await render(hbs`{{#if this.show}}<ChatTray @variant="card" />{{/if}}`);
        assert.deepEqual(hosted, [true], 'the card says it hosts assistants');

        this.universe.trigger('chat.assistant.toggle');
        await settled();
        assert.dom('.fb-chat-card').exists();
        assert.dom(PANE).exists();

        this.universe.trigger('chat.assistant.toggle');
        await settled();
        assert.dom('.fb-chat-card').doesNotExist('toggled closed');

        await click(TRIGGER);
        await click('[data-chat-row="chat-1"]');
        this.universe.trigger('chat.assistant.toggle');
        await settled();
        assert.dom(PANE).exists('with a conversation open, it switches to the assistant');
        assert.dom('.fb-chat-card').exists('and keeps the card open');

        this.set('show', false);
        assert.deepEqual(hosted, [true, false], 'and that it no longer does');
        this.universe.trigger('chat.assistant.toggle');
        assert.ok(true, 'nothing listens once it is gone');
    });

    test('while the console is locked the toggle does not open the card', async function (assert) {
        this.owner.unregister('service:console-lock');
        this.owner.register(
            'service:console-lock',
            class extends Service {
                isLocked = true;
            }
        );
        this.registry.renderableComponents['chat-assistant'] = [TestAssistant];
        await render(hbs`<ChatTray @variant="card" />`);

        this.universe.trigger('chat.assistant.toggle');
        await settled();
        assert.dom('.fb-chat-card').doesNotExist();
        assert.dom(TRIGGER).hasAttribute('aria-expanded', 'false');
    });

    test('without an assistant the toggle does nothing, and the list has no pinned row', async function (assert) {
        await render(hbs`<ChatTray @variant="card" />`);

        this.universe.trigger('chat.assistant.toggle');
        await settled();
        assert.dom('.fb-chat-card').doesNotExist();

        await click(TRIGGER);
        assert.dom(ROW).doesNotExist();
    });

    test('the classic tray neither hosts nor lists assistants', async function (assert) {
        const hosted = [];
        this.universe.on('chat.assistant.host', (isHosted) => hosted.push(isHosted));
        this.registry.renderableComponents['chat-assistant'] = [TestAssistant];
        this.set('show', true);
        await render(hbs`{{#if this.show}}<ChatTray />{{/if}}`);
        this.set('show', false);

        assert.deepEqual(hosted, []);
    });
});

module('Integration | Component | chat-tray/assistant-row', function (hooks) {
    setupRenderingTest(hooks);

    test('it shows the assistant, its shortcut and what is waiting', async function (assert) {
        let opened = 0;
        this.open = () => opened++;
        await render(hbs`<ChatTray::AssistantRow @title="Fleetbase AI" @shortcut="⌘J" @subtitle="1 action waiting for you" @isAttention={{1}} @isCurrent={{true}} @onOpen={{this.open}} />`);

        assert.dom('.fb-chat-row-title').hasText('Fleetbase AI');
        assert.dom('kbd.fb-assistant-row-shortcut').hasText('⌘J');
        assert.dom('[data-test-assistant-row-subtitle]').hasText('1 action waiting for you').hasClass('is-attention');
        assert.dom('[data-test-assistant-row]').hasAttribute('aria-current', 'true');
        assert.dom('.fb-assistant-avatar svg').exists();

        await click('[data-test-assistant-row]');
        assert.strictEqual(opened, 1);
    });

    test('without a shortcut or subtitle it is just the name', async function (assert) {
        this.open = () => {};
        await render(hbs`<ChatTray::AssistantRow @title="Fleetbase AI" @subtitle="Ask about your operations" @onOpen={{this.open}} />`);
        assert.dom('kbd').doesNotExist();
        assert.dom('[data-test-assistant-row-subtitle]').doesNotHaveClass('is-attention');

        await render(hbs`<ChatTray::AssistantRow @title="Fleetbase AI" @onOpen={{this.open}} />`);
        assert.dom('[data-test-assistant-row-subtitle]').doesNotExist();
    });
});

module('Integration | Component | chat-tray/assistant-pane', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.calls = [];
        this.prompt = '';
        this.record = (name) => (value) => this.calls.push([name, value]);
        this.setPrompt = (value) => {
            this.calls.push(['input', value]);
            this.set('prompt', value);
        };
    });

    test('the header names it, toggles History, opens as a tab and closes', async function (assert) {
        this.set('historyOpen', false);
        await render(hbs`<ChatTray::AssistantPane
            @title="Fleetbase AI"
            @subtitle="Reads Fleet-Ops · acts as you, only after you confirm"
            @prompt={{this.prompt}}
            @onPromptInput={{this.setPrompt}}
            @onSubmit={{this.record "submit"}}
            @onHistory={{this.record "history"}}
            @isHistoryOpen={{this.historyOpen}}
            @onOpenAsTab={{this.record "tab"}}
            @onClose={{this.record "close"}}
        />`);

        assert.dom('.fb-chat-conversation-title').hasText('Fleetbase AI');
        assert.dom('[data-test-assistant-subtitle]').hasText('Reads Fleet-Ops · acts as you, only after you confirm');
        assert.dom('[role="log"]').hasAttribute('aria-label', 'Conversation with Fleetbase AI');
        assert.dom('[data-test-assistant-history]').hasText('History').hasAttribute('aria-pressed', 'false');

        await click('[data-test-assistant-history]');
        this.set('historyOpen', true);
        assert.dom('[data-test-assistant-history]').hasAttribute('aria-pressed', 'true');
        await click('[data-test-assistant-open-tab]');
        await click('[data-test-assistant-close]');
        assert.deepEqual(
            this.calls.map(([name]) => name),
            ['history', 'tab', 'close']
        );
    });

    test('without History, a tab or a subtitle the header is the name and ×', async function (assert) {
        await render(hbs`<ChatTray::AssistantPane @title="Fleetbase AI" @prompt="" @onPromptInput={{this.setPrompt}} @onSubmit={{this.record "submit"}} @onClose={{this.record "close"}} />`);

        assert.dom('[data-test-assistant-subtitle]').doesNotExist();
        assert.dom('[data-test-assistant-history]').doesNotExist();
        assert.dom('[data-test-assistant-open-tab]').doesNotExist();
        assert.dom('[data-test-assistant-suggestion]').doesNotExist();
        assert.dom('[data-test-assistant-input]').hasAttribute('placeholder', 'Ask Fleetbase AI…').hasAttribute('aria-label', 'Ask Fleetbase AI').isFocused();
    });

    test('the composer sends a prompt that is not blank, trimmed; suggestions send themselves', async function (assert) {
        this.set('busy', false);
        await render(hbs`<ChatTray::AssistantPane
            @title="Fleetbase AI"
            @placeholder="Ask about an order"
            @prompt={{this.prompt}}
            @isBusy={{this.busy}}
            @onPromptInput={{this.setPrompt}}
            @onSubmit={{this.record "submit"}}
            @suggestions={{array "Summarize today" "Find late orders"}}
            @onSuggest={{this.record "suggest"}}
            @onClose={{this.record "close"}}
        />`);

        assert.dom('[data-test-assistant-input]').hasAttribute('placeholder', 'Ask about an order');
        assert.dom('[data-test-assistant-send]').isDisabled('nothing to send');
        await triggerEvent('[data-test-assistant-composer]', 'submit');
        assert.deepEqual(this.calls, [], 'Enter on a blank prompt sends nothing');

        await fillIn('[data-test-assistant-input]', '  late orders?  ');
        assert.dom('[data-test-assistant-send]').isNotDisabled();
        await click('[data-test-assistant-send]');
        assert.deepEqual(this.calls, [
            ['input', '  late orders?  '],
            ['submit', 'late orders?'],
        ]);

        this.calls = [];
        await click('[data-test-assistant-suggestion]:nth-child(2)');
        assert.deepEqual(this.calls, [['suggest', 'Find late orders']]);

        this.set('busy', true);
        assert.dom('[data-test-assistant-send]').isDisabled('not while it is answering');
        assert.dom('[data-test-assistant-suggestion]').isDisabled();
    });

    test('the log keeps to its end as turns arrive', async function (assert) {
        const turns = (count) => Array.from({ length: count }, (_, index) => index);
        this.set('turns', turns(3));
        await render(hbs`<div style="display: flex; height: 400px"><ChatTray::AssistantPane
            @title="Fleetbase AI"
            @prompt=""
            @onPromptInput={{this.setPrompt}}
            @onSubmit={{this.record "submit"}}
            @onClose={{this.record "close"}}
            @scrollKey={{this.turns}}
        >{{#each this.turns as |index|}}<p class="turn" style="height: 120px">Turn {{index}}</p>{{/each}}</ChatTray::AssistantPane></div>`);

        const log = find('[role="log"]');
        this.set('turns', turns(8));
        await settled();
        assert.true(log.scrollHeight > log.clientHeight, 'it overflows');
        assert.strictEqual(Math.round(log.scrollTop + log.clientHeight), log.scrollHeight, 'scrolled to the latest turn');
    });
});

module('Integration | Component | chat-tray/assistant (look)', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

    eachShellTheme((theme) => {
        test(`in ${theme} the row and pane read as the mock`, async function (assert) {
            this.noop = () => {};
            await renderShell(
                hbs`<div class="fb-chat-card" style="display: flex; width: 780px; height: 600px">
                    <aside class="fb-chat-list"><div class="fb-chat-rows"><ChatTray::AssistantRow @title="Fleetbase AI" @subtitle="Ask" @isCurrent={{true}} @onOpen={{this.noop}} /></div></aside>
                    <div class="fb-chat-main"><ChatTray::AssistantPane @title="Fleetbase AI" @prompt="" @onPromptInput={{this.noop}} @onSubmit={{this.noop}} @onClose={{this.noop}} @onHistory={{this.noop}}>
                        <div class="fb-assistant-user">Which orders are late?</div>
                        <div class="fb-assistant-answer">Two.<div class="fb-assistant-sources"><span>Orders</span></div></div>
                    </ChatTray::AssistantPane></div>
                </div>`,
                { theme }
            );
            const host = find('.fb-chat-card');
            const probe = (token) => {
                const element = document.createElement('div');
                element.style.backgroundColor = shellToken(token);
                host.appendChild(element);
                const value = getComputedStyle(element).backgroundColor;
                element.remove();
                return value;
            };

            const row = find('[data-test-assistant-row]');
            assert.strictEqual(getComputedStyle(row).backgroundColor, probe('info-subtle'), 'the open assistant is tinted');
            assert.strictEqual(getComputedStyle(row).borderTopLeftRadius, '12px');
            const avatar = find('[data-test-assistant-row] .fb-assistant-avatar');
            assert.deepEqual([avatar.offsetWidth, avatar.offsetHeight, getComputedStyle(avatar).borderTopLeftRadius], [34, 34, '10px']);
            assert.strictEqual(getComputedStyle(avatar).backgroundColor, probe('accent'));

            assert.strictEqual(find('.fb-assistant .fb-chat-conversation-header').offsetHeight, 64);
            assert.strictEqual(find('.fb-assistant .fb-assistant-avatar').offsetWidth, 38);
            assert.strictEqual(find('[data-test-assistant-history]').offsetHeight, 30);

            const user = find('.fb-assistant-user');
            const log = find('.fb-assistant-log');
            // The test container is zoomed: offsets are read in CSS pixels.
            const scale = log.getBoundingClientRect().width / log.offsetWidth;
            const gap = (from, to) => Math.round((to - from) / scale);
            assert.strictEqual(getComputedStyle(user).backgroundColor, probe('accent'), 'the question on the accent');
            assert.strictEqual(getComputedStyle(user).borderBottomRightRadius, '4px');
            assert.strictEqual(gap(user.getBoundingClientRect().right, log.getBoundingClientRect().right), 16, 'on the right');
            const answer = find('.fb-assistant-answer');
            assert.strictEqual(gap(log.getBoundingClientRect().left, answer.getBoundingClientRect().left), 16, 'the answer on the left');
            assert.strictEqual(getComputedStyle(find('.fb-assistant-sources > span')).borderTopLeftRadius, '99px');
            assert.true(gap(log.getBoundingClientRect().top, user.getBoundingClientRect().top) > 100, 'the turns sit at the bottom of the log');

            assert.strictEqual(getComputedStyle(find('.fb-assistant .fb-chat-input')).minHeight, '44px');
            assert.deepEqual([find('[data-test-assistant-send]').offsetWidth, find('[data-test-assistant-send]').offsetHeight], [34, 34]);
        });
    });
});
