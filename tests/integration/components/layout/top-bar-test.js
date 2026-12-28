import { menuParams, localeTag, languageName, timezoneOffset, registeredMenuEntries } from '@fleetbase/ember-ui/components/layout/top-bar';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, findAll, find, triggerEvent, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import Evented from '@ember/object/evented';
import { tracked } from '@glimmer/tracking';
import { setupShellStubs } from '../../../helpers/shell-stubs';
import { modifierKeyLabel } from '@fleetbase/ember-ui/utils/shell';
import { setupShellTheme, eachShellTheme, renderShell } from '@fleetbase/ember-ui/test-support';
import MenuService from '@fleetbase/ember-core/services/universe/menu-service';
import { MenuItem } from '@fleetbase/ember-core/contracts';
import RegistryStub from 'dummy/services/universe/registry-service';

class DesktopMediaStub extends Service.extend(Evented) {
    isMobile = false;
}

class LanguageStub extends Service {
    @tracked currentLocale = 'en-us';
    languages = [
        { locale: 'en-us', language: 'English' },
        { locale: 'fr-fr', language: 'Français' },
    ];
    changes = [];

    changeLocale(locale) {
        this.changes.push(locale);
        this.currentLocale = locale;
    }
}

class ThemeStub extends Service {
    @tracked activeTheme = 'dark';
    calls = [];

    setTheme(theme) {
        this.calls.push(theme);
        this.activeTheme = theme;
    }
}

class DocsPanelStub extends Service {
    opened = [];
    open(...args) {
        this.opened.push(args);
    }
}

class SandboxStub extends Service {
    @tracked isEnabled = false;
    performed = [];
    toggle = new (class {
        @tracked isRunning = false;
        constructor(owner) {
            this.owner = owner;
        }
        perform(enabled) {
            this.owner.performed.push(enabled);
            this.owner.isEnabled = enabled;
            return Promise.resolve(enabled);
        }
    })(this);
}

const ORG = '.fb-top-bar-org-trigger';
const ACCOUNT = '.fb-top-bar-account-trigger';
const CURRENT_ORG = '.fb-org-menu [role="menuitemradio"][aria-checked="true"]';
const OTHER_ORG = '.fb-org-menu [role="menuitemradio"][aria-checked="false"]';

module('Integration | Component | layout/top-bar', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);

    hooks.beforeEach(function () {
        this.owner.unregister('service:media');
        this.owner.register('service:media', DesktopMediaStub);
        this.owner.unregister('service:docs-panel');
        this.owner.register('service:docs-panel', DocsPanelStub);

        this.currentUser = this.owner.lookup('service:current-user');
        this.currentUser.organizations = [];
        this.currentUser.options = {};
        this.actions = [];
        this.onAction = (...args) => this.actions.push(args);
    });

    module('with the console’s language and theme services', function (hooks) {
        hooks.beforeEach(function () {
            this.owner.unregister('service:language');
            this.owner.register('service:language', LanguageStub);
            this.owner.unregister('service:theme');
            this.owner.register('service:theme', ThemeStub);
            this.language = this.owner.lookup('service:language');
            this.theme = this.owner.lookup('service:theme');
        });

        test('it keeps the classic mount points and renders the existing trays inside the tray', async function (assert) {
            await render(hbs`<Layout::TopBar class="extra" />`);

            assert.dom('.fb-top-bar').hasClass('extra');
            assert.dom('.fb-top-bar #view-header-actions').exists();
            assert.dom('.fb-top-bar #view-header-tray-items').exists();
            assert.dom('#view-header-tray-items .fb-notification-panel').exists('the notifications card');
            assert.dom('#view-header-tray-items .chat-tray.is-card').exists('the chat card');
            assert.dom('#view-header-tray-items .chat-tray').exists('ChatTray');
        });

        test('the search trigger opens the command palette', async function (assert) {
            const palette = this.owner.lookup('service:command-palette');
            await render(hbs`<Layout::TopBar />`);

            assert.dom('.fb-top-bar-search').hasAttribute('aria-label', `Search everything, ${modifierKeyLabel()}K`);
            assert.dom('.fb-top-bar-kbd').hasText(`${modifierKeyLabel()}K`);
            await click('.fb-top-bar-search');
            assert.true(palette.isOpen);
            palette.close();
        });

        test('the environment chip shows only when given, in its tone', async function (assert) {
            await render(hbs`<Layout::TopBar />`);
            assert.dom('.fb-env-chip').doesNotExist();

            await render(hbs`<Layout::TopBar @environment="Production" />`);
            assert.dom('.fb-env-chip.is-ok').hasText('Production');

            await render(hbs`<Layout::TopBar @environment="Sandbox" @environmentTone="warn" />`);
            assert.dom('.fb-env-chip.is-warn').hasText('Sandbox');
        });

        test('the organization menu lists organizations and switches through @onAction', async function (assert) {
            this.currentUser.organizations = [
                { id: 'test-company-1', name: 'Test Company' },
                { id: 'acme', name: 'Acme Test Org' },
            ];
            await render(hbs`<Layout::TopBar @onAction={{this.onAction}} />`);

            assert.dom(ORG).hasAttribute('aria-label', 'Organization: Test Company').hasAttribute('title', 'Test Company');
            assert.dom(`${ORG} .fb-org-badge`).hasText('T');

            await click(ORG);
            assert.deepEqual(
                findAll('.fb-org-menu .fb-account-row-label').map((item) => item.textContent.trim()),
                ['Test Company', 'Acme Test Org', 'Create an organization', 'Join with a code', 'Organization settings']
            );
            assert.dom('.fb-org-menu .fb-account-section-label').hasText('Your organizations');
            assert.dom(`${CURRENT_ORG} .fb-account-row-label`).hasText('Test Company');
            assert.dom(`${CURRENT_ORG} .fb-account-check`).exists();
            assert.dom(`${OTHER_ORG} .fb-org-tile`).hasText('AT');

            await click(CURRENT_ORG);
            assert.dom('.fb-org-menu').doesNotExist('choosing one closes the menu');
            assert.deepEqual(this.actions, [], 'the current one does not switch');

            await click(ORG);
            await click(OTHER_ORG);
            assert.strictEqual(this.actions[0][0], 'switchOrganization');
            assert.strictEqual(this.actions[0][1].id, 'acme');

            await click(ORG);
            await click('[data-org-link="create"]');
            assert.deepEqual(this.actions[1], ['createOrJoinOrg', 'create']);

            await click(ORG);
            await click('[data-org-link="code"]');
            assert.deepEqual(this.actions[2], ['createOrJoinOrg', 'code']);

            await click(ORG);
            await click('[data-org-link="settings"]');
            assert.deepEqual(this.router.transitions, [['console.settings.index', { queryParams: {} }]]);
        });

        test('with no organizations loaded, only the organization links show', async function (assert) {
            this.currentUser.organizations = undefined;
            await render(hbs`<Layout::TopBar />`);
            await click(ORG);

            assert.dom('.fb-org-menu .fb-account-section-label').doesNotExist();
            assert.dom('.fb-org-menu [role="menuitem"]').exists({ count: 3 });
            await click('[data-org-link="create"]');
            assert.dom('.fb-org-menu').doesNotExist('an action without @onAction still closes the menu');
        });

        test('the account menu: identity, language, time zone and theme', async function (assert) {
            this.timezones = ['Asia/Singapore', 'Europe/Paris'];
            this.currentUser.timezone = 'Asia/Singapore';
            await render(hbs`<Layout::TopBar @timezones={{this.timezones}} @onAction={{this.onAction}} />`);

            assert.dom(ACCOUNT).hasAttribute('aria-label', 'Account, language and settings').hasAttribute('aria-haspopup', 'dialog');
            assert.dom(`${ACCOUNT} .fb-avatar`).hasText('TU');

            await click(ACCOUNT);
            assert.dom('.fb-account-identity').containsText('Test User').containsText('Administrator');
            assert.dom('[data-account-row="language"]').hasAttribute('aria-haspopup', 'menu').hasAttribute('aria-expanded', 'false');
            assert.dom('[data-account-row="language"] .fb-account-row-value').hasText(languageName('en-US', 'en-US'), 'the language in its own name');
            assert.dom('[data-account-row="timezone"] .fb-account-row-value').hasText('Asia/Singapore');
            assert.dom('[data-theme-choice="dark"]').hasAttribute('aria-checked', 'true', 'the active theme is selected');
            assert.dom('.fb-account-picker').doesNotExist();

            await click('[data-account-row="language"]');
            assert.dom('[data-account-row="language"]').hasAttribute('aria-expanded', 'true');
            assert.dom('.fb-account-picker').hasAttribute('role', 'menu').hasAttribute('aria-label', 'Language');
            assert.dom('.fb-account-picker input').isFocused('the search takes focus');
            assert.dom('.fb-account-picker-foot').hasText('Dates, numbers and currency follow the language.');
            assert.dom('[data-picker-value="en-us"]').hasAttribute('aria-checked', 'true').hasAttribute('lang', 'en-US');
            assert.dom('[data-picker-value="fr-fr"]').hasAttribute('aria-checked', 'false').hasAttribute('lang', 'fr-FR');
            assert.dom('[data-picker-value="fr-fr"] .fb-account-picker-label').hasText(languageName('fr-FR', 'fr-FR'), 'French in French');
            assert.dom('[data-picker-value="fr-fr"] .fb-account-picker-hint').hasText(languageName('fr-FR', 'en'), 'and in English');
            assert.dom('[data-picker-value="en-us"] .fb-account-picker-hint').doesNotExist('no hint where the names are the same');

            await click('[data-picker-value="fr-fr"]');
            assert.deepEqual(this.language.changes, ['fr-fr']);
            assert.dom('.fb-account-picker').doesNotExist('picking closes the picker');
            assert.dom('.fb-account-menu').exists('and keeps the menu open');

            await click('[data-account-row="timezone"]');
            assert.dom('.fb-account-picker').hasAttribute('aria-label', 'Time zone');
            assert.dom('[data-picker-value="Europe/Paris"] .fb-account-picker-label').hasText('Europe/Paris');
            assert.dom('[data-picker-value="Europe/Paris"] .fb-account-picker-hint').hasText(timezoneOffset('Europe/Paris'));
            await click('[data-picker-value="Europe/Paris"]');
            assert.strictEqual(this.currentUser.options.timezone, 'Europe/Paris');
            assert.deepEqual(this.actions, [['changeTimezone', 'Europe/Paris']]);

            await click('[data-theme-choice="light"]');
            assert.deepEqual(this.theme.calls, ['light']);
            assert.dom('[data-theme-choice="light"]').hasAttribute('aria-checked', 'true');
        });

        test('a picker: search, toggle, Escape back to its row, and closed with the menu', async function (assert) {
            this.timezones = ['Asia/Singapore', 'America/New_York', 'Europe/Paris'];
            this.currentUser.timezone = 'Asia/Singapore';
            await render(hbs`<Layout::TopBar @timezones={{this.timezones}} />`);
            await click(ACCOUNT);
            await click('[data-account-row="timezone"]');

            assert.dom('[data-picker-value="America/New_York"] .fb-account-picker-label').hasText('America/New York', 'underscores read as spaces');
            await fillIn('.fb-account-picker input', 'new york');
            assert.deepEqual(
                findAll('[data-picker-value]').map((el) => el.dataset.pickerValue),
                ['America/New_York']
            );
            await fillIn('.fb-account-picker input', 'europe/');
            assert.deepEqual(
                findAll('[data-picker-value]').map((el) => el.dataset.pickerValue),
                ['Europe/Paris'],
                'the value matches too'
            );
            await fillIn('.fb-account-picker input', 'nowhere');
            assert.dom('.fb-account-picker-empty').hasText('No matches');
            await fillIn('.fb-account-picker input', '  ');
            assert.strictEqual(findAll('[data-picker-value]').length, 3, 'a blank search lists everything');

            await triggerKeyEvent('.fb-account-picker input', 'keydown', 'Enter');
            assert.dom('.fb-account-picker').exists('other keys leave it open');
            await triggerKeyEvent('.fb-account-picker input', 'keydown', 'Escape');
            assert.dom('.fb-account-picker').doesNotExist('Escape closes the picker');
            assert.dom('.fb-account-menu').exists('not the menu');
            assert.dom('[data-account-row="timezone"]').isFocused('focus goes back to its row');

            await click('[data-account-row="language"]');
            await click('[data-account-row="language"]');
            assert.dom('.fb-account-picker').doesNotExist('its row toggles it');

            await click('[data-account-row="language"]');
            await click(ACCOUNT);
            await click(ACCOUNT);
            assert.dom('.fb-account-menu').exists();
            assert.dom('.fb-account-picker').doesNotExist('the menu opens again without a picker');
        });

        test('the language row falls back to the service’s name where the browser has none', async function (assert) {
            this.language.languages = [{ locale: 'xx-zz', language: 'Made-up' }];
            this.language.currentLocale = 'xx-zz';
            await render(hbs`<Layout::TopBar />`);
            await click(ACCOUNT);
            assert.dom('[data-account-row="language"] .fb-account-row-value').hasText('Made-up');

            this.language.currentLocale = 'en-gb';
            await click('[data-account-row="language"]');
            assert.dom('[data-account-row="language"] .fb-account-row-value').hasText('', 'nothing for a locale it does not list');
            assert.dom('[data-picker-value="xx-zz"] .fb-account-picker-hint').doesNotExist();
        });

        test('Auto follows the system colour scheme', async function (assert) {
            const nativeMatchMedia = window.matchMedia;
            try {
                window.matchMedia = () => ({ matches: true });
                await render(hbs`<Layout::TopBar />`);
                await click(ACCOUNT);
                await click('[data-theme-choice="system"]');
                assert.deepEqual(this.theme.calls, ['dark']);
                assert.dom('[data-theme-choice="system"]').hasAttribute('aria-checked', 'true', 'Auto is remembered as the choice');

                window.matchMedia = () => ({ matches: false });
                await click('[data-theme-choice="system"]');
                assert.deepEqual(this.theme.calls, ['dark', 'light']);
            } finally {
                window.matchMedia = nativeMatchMedia;
            }
        });

        test('time zones: the saved choice wins, the current one is always offered, and the browser list is the default', async function (assert) {
            this.currentUser.options = { timezone: 'Pacific/Chatham' };
            this.timezones = ['Asia/Singapore'];
            await render(hbs`<Layout::TopBar @timezones={{this.timezones}} />`);
            await click(ACCOUNT);
            await click('[data-account-row="timezone"]');
            assert.deepEqual(
                findAll('[data-picker-value]').map((option) => option.dataset.pickerValue),
                ['Pacific/Chatham', 'Asia/Singapore']
            );
            assert.dom('[data-picker-value="Pacific/Chatham"]').hasAttribute('aria-checked', 'true');

            this.currentUser.options = {};
            this.currentUser.timezone = undefined;
            await render(hbs`<Layout::TopBar />`);
            await click(ACCOUNT);
            const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
            assert.dom('[data-account-row="timezone"] .fb-account-row-value').hasText(browserZone, 'falls back to the browser’s time zone');
            await click('[data-account-row="timezone"]');
            assert.true(findAll('[data-picker-value]').length > 100, 'every zone the browser knows');
        });

        test('the account links', async function (assert) {
            await render(hbs`<Layout::TopBar @onAction={{this.onAction}} />`);
            const docs = this.owner.lookup('service:docs-panel');

            await click(ACCOUNT);
            await click('[data-account-link="sign-out"]');
            assert.deepEqual(this.actions, [['invalidateSession']]);
            assert.dom('.fb-account-menu').doesNotExist('it closes the menu');

            await click(ACCOUNT);
            await click('[data-account-link="shortcuts"]');
            assert.dom('[data-test-shortcuts-sheet]', document.body).exists('Keyboard shortcuts opens the sheet here (K7)');
            assert.strictEqual(this.actions.length, 1, 'and is not passed on');
            await click(document.body.querySelector('[data-test-shortcuts-close]'));
            assert.dom('[data-test-shortcuts-sheet]', document.body).doesNotExist();

            await click(ACCOUNT);
            assert.dom('[data-account-link="focus"] .fb-account-link-hint').hasText(/^⇧(⌘|Ctrl)F$/);
            await click('[data-account-link="focus"]');
            assert.true(this.owner.lookup('service:shell').isFocusMode, 'Focus mode turns it on here (E4)');
            assert.strictEqual(this.actions.length, 1, 'and is not passed on');
            this.owner.lookup('service:shell').exitFocusMode();

            const realFetch = window.fetch;
            window.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve([{ tag_name: 'v1.2.3', body: '> v1.2.3 ~ "Tabs"' }]) });
            try {
                await click(ACCOUNT);
                await click('[data-account-link="changelog"]');
                assert.dom('[data-test-whats-new]', document.body).exists('What’s new opens the dialog here (K7)');
                assert.dom('[data-test-whats-new-title]', document.body).hasText('Tabs');
                assert.strictEqual(this.actions.length, 1, 'and is not passed on');
                await click(document.body.querySelector('[data-test-whats-new-done]'));
                assert.dom('[data-test-whats-new]', document.body).doesNotExist();
            } finally {
                window.fetch = realFetch;
            }

            await click(ACCOUNT);
            await click('[data-account-link="docs"]');
            assert.strictEqual(docs.opened[0][0], 'https://www.fleetbase.io/docs');

            await click(ACCOUNT);
            await click('[data-account-link="profile"]');
            assert.deepEqual(this.router.transitions, [['console.account.index', { queryParams: {} }]]);
        });

        test('a row opens the organization menu, whose button a phone has no room for', async function (assert) {
            await render(hbs`<Layout::TopBar @onAction={{this.onAction}} />`);

            await click(ACCOUNT);
            await click('[data-account-row="organization"]');

            assert.dom('[data-account-row="organization"]').doesNotExist('it takes the place of the account menu');
            assert.dom('.fb-org-menu').exists();
        });

        test('System admin is listed for an administrator only, and opens the admin overview', async function (assert) {
            this.currentUser.isAdmin = false;
            await render(hbs`<Layout::TopBar />`);
            await click(ACCOUNT);
            assert.dom('[data-account-link="admin"]').doesNotExist('not for a member');
            await click(ACCOUNT);

            this.currentUser.isAdmin = true;
            await render(hbs`<Layout::TopBar />`);
            await click(ACCOUNT);
            assert.dom('[data-account-link="admin"]').hasText('System admin');
            await click('[data-account-link="admin"]');
            assert.deepEqual(this.router.transitions.at(-1), ['console.admin', { queryParams: {} }]);
        });
    });

    test('extra account links sit above Sign out and run through @onAction', async function (assert) {
        this.links = [
            { id: 'layout', label: 'Switch to classic layout', action: 'switchLayout', params: ['classic'] },
            { id: 'plain', label: 'Plain', action: 'plainAction' },
        ];
        await render(hbs`<Layout::TopBar @onAction={{this.onAction}} @accountLinks={{this.links}} />`);
        await click(ACCOUNT);

        const ids = findAll('[data-account-link]').map((el) => el.dataset.accountLink);
        assert.deepEqual(ids.slice(-3), ['layout', 'plain', 'sign-out']);
        assert.dom('[data-account-link="layout"]').hasText('Switch to classic layout');

        await click('[data-account-link="layout"]');
        assert.dom('.fb-account-menu').doesNotExist('closes the menu');
        await click(ACCOUNT);
        await click('[data-account-link="plain"]');
        assert.deepEqual(this.actions, [['switchLayout', 'classic'], ['plainAction']]);
    });

    test('What’s new shows the version when given', async function (assert) {
        await render(hbs`<Layout::TopBar @version="v0.8.3" />`);
        await click(ACCOUNT);
        assert.dom('[data-account-link="changelog"] .fb-account-link-hint').hasText('v0.8.3');

        await render(hbs`<Layout::TopBar />`);
        await click(ACCOUNT);
        assert.dom('[data-account-link="changelog"] .fb-account-link-hint').doesNotExist();
    });

    test('the account menu lists the organizations and switches to another', async function (assert) {
        const current = { id: 'org-1', name: 'Fleetbase Pte Ltd' };
        const other = { id: 'org-2', name: 'acme test org' };
        this.currentUser.organizations = [current, other];
        this.currentUser.companyId = 'org-1';
        await render(hbs`<Layout::TopBar @onAction={{this.onAction}} />`);
        await click(ACCOUNT);

        assert.dom('.fb-account-section-label').hasText('Organization');
        assert.dom('[data-account-org="org-1"]').hasAttribute('role', 'menuitemradio').hasAttribute('aria-checked', 'true').containsText('Fleetbase Pte Ltd');
        assert.dom('[data-account-org="org-1"] .fb-org-tile').hasText('FP');
        assert.dom('[data-account-org="org-2"]').hasAttribute('aria-checked', 'false');
        assert.dom('[data-account-org="org-2"] .fb-org-tile').hasText('AT');

        await click('[data-account-org="org-1"]');
        assert.dom('.fb-account-menu').doesNotExist('choosing one closes the menu');
        assert.deepEqual(this.actions, [], 'the current one does not switch');

        await click(ACCOUNT);
        await click('[data-account-org="org-2"]');
        assert.deepEqual(this.actions, [['switchOrganization', other]]);
    });

    module('invitations', function (hooks) {
        const ARRIVAL_KEY = 'fb-organization-opened';
        const INVITATION = { id: 'inv-1', organization: { id: 'org-9', name: 'Globex' }, role: 'Dispatcher', invited_by: 'Mia Tan' };

        hooks.beforeEach(function () {
            window.sessionStorage.removeItem(ARRIVAL_KEY);

            this.fetch = this.owner.lookup('service:fetch');
            this.fetch.responses['auth/invitations'] = { data: [INVITATION] };
            this.failure = null;
            this.sent = [];
            const send = (method) => (path, body) => {
                this.sent.push([method, path, body]);
                return this.failure ? Promise.reject(this.failure) : Promise.resolve({});
            };
            this.fetch.post = send('post');
            this.fetch.delete = send('delete');
            this.asked = () => this.fetch.calls.filter(({ args }) => args[0] === 'auth/invitations').length;

            // The real one leaves the page.
            this.reloads = 0;
            this.owner.lookup('service:organizations').reload = () => this.reloads++;

            const notifications = this.owner.lookup('service:notifications');
            this.notices = () => notifications.calls.map(({ method, args }) => [method, args[0]]);
        });

        hooks.afterEach(function () {
            window.sessionStorage.removeItem(ARRIVAL_KEY);
        });

        test('they are asked for once the pointer or the menu asks', async function (assert) {
            await render(hbs`<Layout::TopBar />`);
            assert.strictEqual(this.asked(), 0, 'not on load');

            await triggerEvent('.fb-top-bar-org', 'pointerenter');
            assert.strictEqual(this.asked(), 1, 'on the way to the menu');

            await click(ORG);
            assert.strictEqual(this.asked(), 1, 'and not again when it opens');
            assert.dom('.fb-org-menu .fb-account-section-label').hasText('Invitations');
            assert.dom('.fb-org-menu [data-org-invitation="inv-1"]').containsText('Globex').containsText('From Mia Tan');
        });

        test('opening the menu without the pointer asks too', async function (assert) {
            await render(hbs`<Layout::TopBar />`);
            await click(ORG);

            assert.strictEqual(this.asked(), 1);
            assert.dom('[data-org-invitation="inv-1"]').exists();
        });

        test('joining opens the organization at once', async function (assert) {
            await render(hbs`<Layout::TopBar />`);
            await click(ORG);
            await click('[data-org-invitation="inv-1"] .btn-primary');

            assert.deepEqual(this.sent, [['post', 'auth/join-organization', { next: 'org-9' }]]);
            assert.strictEqual(this.reloads, 1);
            assert.dom('[data-org-invitation="inv-1"] .btn-primary').isDisabled('until the page has left');
        });

        test('one that could not be joined is reported', async function (assert) {
            this.failure = new Error('expired');
            await render(hbs`<Layout::TopBar />`);
            await click(ORG);
            await click('[data-org-invitation="inv-1"] .btn-primary');

            assert.deepEqual(this.notices(), [['serverError', this.failure]]);
            assert.strictEqual(this.reloads, 0);
            assert.dom('[data-org-invitation="inv-1"] .btn-primary').isNotDisabled();
        });

        test('declining takes it off the menu, which stays open', async function (assert) {
            await render(hbs`<Layout::TopBar />`);
            await click(ORG);
            await click('.fb-org-invitation-decline');

            assert.deepEqual(this.sent, [['delete', 'auth/invitations/inv-1', undefined]]);
            assert.deepEqual(this.notices(), [['success', 'Invitation from Globex declined']]);
            assert.dom('.fb-org-menu').exists();
            assert.dom('[data-org-invitation]').doesNotExist();
        });

        test('one that could not be declined is reported and stays', async function (assert) {
            this.failure = new Error('nope');
            await render(hbs`<Layout::TopBar />`);
            await click(ORG);
            await click('.fb-org-invitation-decline');

            assert.deepEqual(this.notices(), [['serverError', this.failure]]);
            assert.dom('[data-org-invitation="inv-1"]').exists();
        });

        test('after going to another organization, it says which one', async function (assert) {
            window.sessionStorage.setItem(ARRIVAL_KEY, 'Globex');
            await render(hbs`<Layout::TopBar />`);

            assert.deepEqual(this.notices(), [['success', 'You are in Globex']]);
            assert.strictEqual(window.sessionStorage.getItem(ARRIVAL_KEY), null, 'once');
        });
    });

    test('with no organizations loaded, the account menu has no organization section', async function (assert) {
        this.currentUser.organizations = undefined;
        await render(hbs`<Layout::TopBar @onAction={{this.onAction}} />`);
        await click(ACCOUNT);

        assert.dom('.fb-account-menu').exists();
        assert.dom('[data-account-org]').doesNotExist();
        assert.dom('.fb-account-section-label').doesNotExist('no Organization heading');
    });

    test('localeTag, languageName and timezoneOffset', function (assert) {
        assert.strictEqual(localeTag('en-us'), 'en-US');
        assert.strictEqual(localeTag('zh_cn'), 'zh-CN');
        assert.strictEqual(localeTag('FR'), 'fr');
        assert.strictEqual(localeTag('sr-latn-rs'), 'sr-latn-RS', 'only two-letter regions are upper-cased');
        assert.strictEqual(localeTag(undefined), '');

        assert.strictEqual(languageName('de', 'en'), 'German');
        assert.strictEqual(languageName('xx', 'en'), null, 'a name the browser does not know');
        assert.strictEqual(languageName('', 'en'), null, 'an invalid tag');

        const winter = new Date('2026-01-15T12:00:00Z');
        assert.strictEqual(timezoneOffset('Asia/Singapore', winter), 'GMT+8');
        assert.true(['GMT', 'GMT+0'].includes(timezoneOffset('UTC', winter)), 'UTC, however the browser spells it');
        assert.strictEqual(timezoneOffset('Not/AZone', winter), null);
    });

    test('menuParams: arrays as they are, single values wrapped, nothing for missing values and events', function (assert) {
        assert.deepEqual(menuParams(['a', 'b']), ['a', 'b']);
        assert.deepEqual(menuParams('a'), ['a']);
        assert.deepEqual(menuParams(0), [0]);
        assert.deepEqual(menuParams(undefined), []);
        assert.deepEqual(menuParams(null), []);
        assert.deepEqual(menuParams(new MouseEvent('click')), []);
    });

    test('account links without params pass no arguments, not the click event, and a single param is passed on', async function (assert) {
        // Regression: the built-in links bind (fn this.menuAction menu "name") with no params, so the
        // click event arrived as `params` and spreading it threw a global TypeError.
        this.links = [{ id: 'single', label: 'Single', action: 'singleAction', params: 'one' }];
        await render(hbs`<Layout::TopBar @onAction={{this.onAction}} @accountLinks={{this.links}} />`);

        await click(ACCOUNT);
        await click('[data-account-link="sign-out"]');
        await click(ACCOUNT);
        await click('[data-account-link="single"]');
        assert.deepEqual(this.actions, [['invalidateSession'], ['singleAction', 'one']]);
    });

    module('the account menu’s pickers', function (hooks) {
        setupShellTheme(hooks);

        eachShellTheme((theme) => {
            test(`a picker opens beside the menu, not over it, in ${theme}`, async function (assert) {
                this.timezones = ['Asia/Ulaanbaatar'];
                this.currentUser.timezone = 'Asia/Ulaanbaatar';
                await renderShell(hbs`<Layout::Canvas><:chrome><Layout::TopBar @timezones={{this.timezones}} /></:chrome></Layout::Canvas>`, { theme });
                await click(ACCOUNT);
                await click('[data-account-row="timezone"]');

                const menuElement = find('.fb-account-menu').closest('.fb-chrome-popover');
                const menu = menuElement.getBoundingClientRect();
                const picker = find('.fb-account-picker').getBoundingClientRect();
                const scale = menu.width / menuElement.offsetWidth;
                assert.true(picker.right <= menu.left, `the picker (right ${picker.right}) ends left of the menu (left ${menu.left})`);
                assert.strictEqual(Math.round((menu.left - picker.right) / scale), 8, '8px apart, as the mock');
                assert.strictEqual(find('.fb-account-picker').offsetWidth, 280, 'the picker is 280px wide');
                assert.strictEqual(menuElement.offsetWidth, 320, 'the menu is 320px wide');
            });
        });
    });

    module('test mode', function (hooks) {
        hooks.beforeEach(function () {
            this.owner.unregister('service:sandbox');
            this.owner.register('service:sandbox', SandboxStub);
            this.sandbox = this.owner.lookup('service:sandbox');
        });

        hooks.afterEach(function () {
            document.querySelectorAll('body > .fb-sandbox-band').forEach((band) => band.remove());
        });

        test('off: no chip or band, the environment chip shows, and the switch reads Live data', async function (assert) {
            await render(hbs`<Layout::TopBar @environment="Production" />`);

            assert.dom('[data-test-sandbox-chip]').doesNotExist();
            assert.dom('.fb-sandbox-band', document.body).doesNotExist();
            assert.dom('.fb-env-chip.is-ok').hasText('Production');

            await click(ACCOUNT);
            assert.dom('[data-account-row="sandbox"]').hasAttribute('role', 'menuitemcheckbox').hasAttribute('aria-checked', 'false').hasAttribute('aria-busy', 'false');
            assert.dom('[data-account-row="sandbox"] .fb-account-row-label').hasText('Test mode');
            assert.dom('[data-account-row="sandbox"] .fb-account-row-value').hasText('Live data');
        });

        test('the switch turns test mode on: a warn chip with Exit replaces the environment chip, and a band runs along the top of the page', async function (assert) {
            await render(hbs`<Layout::TopBar @environment="Production" />`);
            await click(ACCOUNT);
            await click('[data-account-row="sandbox"]');

            assert.deepEqual(this.sandbox.performed, [true]);
            assert.dom('[data-test-sandbox-chip]').hasClass('is-warn').hasAttribute('role', 'status');
            assert.dom('[data-test-sandbox-chip]').includesText('Test mode');
            assert.dom('[data-test-sandbox-chip] .fb-sandbox-chip-exit').hasText('Exit').isNotDisabled();
            assert.dom('.fb-env-chip.is-ok').doesNotExist('the environment chip gives way');
            assert.strictEqual(document.querySelectorAll('body > .fb-sandbox-band').length, 1, 'the band is in the body, outside the bar');
            assert.dom('[data-account-row="sandbox"]').hasAttribute('aria-checked', 'true');
            assert.dom('[data-account-row="sandbox"] .fb-account-row-value').hasText('Sandbox data');
        });

        test('the switch turns it off again, and Exit turns it off', async function (assert) {
            this.sandbox.isEnabled = true;
            await render(hbs`<Layout::TopBar />`);

            await click('[data-test-sandbox-chip] .fb-sandbox-chip-exit');
            assert.deepEqual(this.sandbox.performed, [false], 'Exit always switches off');
            assert.dom('[data-test-sandbox-chip]').doesNotExist();
            assert.dom('.fb-sandbox-band', document.body).doesNotExist();

            this.sandbox.isEnabled = true;
            await click(ACCOUNT);
            await click('[data-account-row="sandbox"]');
            assert.deepEqual(this.sandbox.performed, [false, false], 'the switch flips what is on');
        });

        test('while it switches, Exit is disabled, the switch is busy and clicks are ignored', async function (assert) {
            this.sandbox.isEnabled = true;
            this.sandbox.toggle.isRunning = true;
            await render(hbs`<Layout::TopBar />`);

            assert.dom('[data-test-sandbox-chip] .fb-sandbox-chip-exit').isDisabled();
            await click(ACCOUNT);
            assert.dom('[data-account-row="sandbox"]').hasAttribute('aria-busy', 'true');
            await click('[data-account-row="sandbox"]');
            assert.deepEqual(this.sandbox.performed, [], 'not switched twice');
        });
    });

    module('items extensions register', function (hooks) {
        hooks.beforeEach(function () {
            // ember-core's menu service, over the registry stub with the prefix lookup it reads by.
            this.owner.unregister('service:universe/registry-service');
            this.owner.register(
                'service:universe/registry-service',
                class extends RegistryStub {
                    getAllFromPrefix(sectionName, listName, prefix) {
                        return this.getRegistry(sectionName, listName).filter((item) => item?._registryKey?.startsWith(prefix));
                    }
                }
            );
            this.owner.unregister('service:universe/menu-service');
            this.owner.register('service:universe/menu-service', MenuService);

            // As ember-core's universe reads them.
            const universe = this.owner.lookup('service:universe');
            this.menuService = universe.menuService;
            Object.defineProperty(universe, 'organizationMenuItems', { configurable: true, get: () => this.menuService.getOrganizationMenuItems() });
            Object.defineProperty(universe, 'userMenuItems', { configurable: true, get: () => this.menuService.getUserMenuItems() });

            this.clicked = [];
            this.menuService.registerOrganizationMenuItem(
                new MenuItem({ title: 'Billing Settings', icon: 'credit-card', index: 3, slug: 'billing', onClick: (item) => this.clicked.push(item.slug) })
            );
            this.menuService.registerOrganizationMenuItem(new MenuItem({ title: 'Schedule a Call', icon: 'phone', index: 1, slug: 'schedule-call', route: 'console.virtual' }));
            this.menuService.registerUserMenuItem(new MenuItem({ title: 'Help & Tours', icon: 'circle-question', slug: 'help-tours', onClick: (item) => this.clicked.push(item.slug) }));
        });

        test('the organization menu lists them after its own links, in index order, and runs them', async function (assert) {
            const router = this.owner.lookup('service:router');
            await render(hbs`<Layout::TopBar @onAction={{this.onAction}} />`);
            await click(ORG);

            const rows = findAll('[data-test-registered-org-items] [data-registered-item]');
            assert.deepEqual(
                rows.map((row) => row.textContent.trim()),
                ['Schedule a Call', 'Billing Settings'],
                'index 1 before index 3'
            );
            assert.dom('[data-org-link="settings"]').exists('the menu keeps its own links');

            await click('[data-registered-item="billing"]');
            assert.deepEqual(this.clicked, ['billing'], 'its onClick ran');
            assert.dom('.fb-org-menu').doesNotExist('the menu closed');

            await click(ORG);
            await click('[data-registered-item="schedule-call"]');
            assert.deepEqual(router.transitions.at(-1), ['console.virtual', 'schedule-call', { queryParams: { view: 'schedule-a-call' } }], 'a routed item opens its page');
        });

        test('the account menu lists them after What’s new and runs them', async function (assert) {
            this.accountLinks = [{ id: 'extra', label: 'Extra', action: 'extra' }];
            await render(hbs`<Layout::TopBar @onAction={{this.onAction}} @accountLinks={{this.accountLinks}} />`);
            await click(ACCOUNT);

            const links = findAll('.fb-account-links [data-account-link], .fb-account-links [data-registered-item]').map((link) => link.dataset.accountLink ?? link.dataset.registeredItem);
            assert.strictEqual(links.indexOf('help-tours'), links.indexOf('changelog') + 1, 'right after What’s new');
            assert.strictEqual(links.indexOf('extra'), links.indexOf('help-tours') + 1, 'before the links the console passes');
            assert.dom('[data-registered-item="help-tours"]').hasText('Help & Tours');

            await click('[data-registered-item="help-tours"]');
            assert.deepEqual(this.clicked, ['help-tours']);
        });

        test('while the console is locked, those whose route is shut are disabled', async function (assert) {
            this.owner.unregister('service:console-lock');
            this.owner.register(
                'service:console-lock',
                class extends Service {
                    isLocked = true;
                    reason = 'Subscription ended';
                    allows(route) {
                        return route === 'console.virtual';
                    }
                }
            );
            await render(hbs`<Layout::TopBar />`);
            await click(ORG);

            assert.dom('[data-registered-item="schedule-call"]').isNotDisabled('its route is open');
            assert.dom('[data-registered-item="billing"]').isDisabled('no route: nothing says it is open');
            assert.dom('[data-registered-item="billing"]').hasAttribute('title', 'Subscription ended');

            await click(ACCOUNT);
            assert.dom('[data-registered-item="help-tours"]').isDisabled('no route either');
        });

        test('a named action goes to @onAction and a bare link opens in a new tab', async function (assert) {
            this.menuService.registerOrganizationMenuItem({ text: 'Do a thing', slug: 'do-thing', action: 'doThing', params: ['now'] });
            this.menuService.registerUserMenuItem({ text: 'Community', slug: 'community', href: 'https://example.com/community', target: '_community' });
            this.menuService.registerUserMenuItem({ text: 'Docs', slug: 'docs', href: 'https://example.com/docs' });
            const opened = [];
            const open = window.open;
            window.open = (...args) => opened.push(args);
            try {
                await render(hbs`<Layout::TopBar @onAction={{this.onAction}} />`);
                await click(ORG);
                await click('[data-registered-item="do-thing"]');
                assert.deepEqual(this.actions, [['doThing', 'now']]);

                await click(ACCOUNT);
                await click('[data-registered-item="community"]');
                assert.deepEqual(opened, [['https://example.com/community', '_community', 'noopener']]);

                await click(ACCOUNT);
                await click('[data-registered-item="docs"]');
                assert.deepEqual(opened[1], ['https://example.com/docs', '_blank', 'noopener'], 'without a target, a new tab');
            } finally {
                window.open = open;
            }
        });
    });

    test('registeredMenuEntries orders, labels and locks the items extensions register', function (assert) {
        assert.deepEqual(registeredMenuEntries(null, null), [], 'no registry, no rows');

        const items = [
            null,
            { seperator: true },
            { title: 'Second', index: 2, id: 'second', route: 'console.home' },
            { text: 'First', slug: 'first', icon: 'star', index: 1 },
            { label: 'Third', intl: 'menu.third', disabled: true, index: 2 },
        ];
        const open = registeredMenuEntries(items, null);
        assert.deepEqual(
            open.map(({ id, label, intl, icon, disabled, reason }) => ({ id, label, intl, icon, disabled, reason })),
            [
                { id: 'first', label: 'First', intl: undefined, icon: 'star', disabled: false, reason: null },
                { id: 'second', label: 'Second', intl: undefined, icon: 'circle-dot', disabled: false, reason: null },
                { id: undefined, label: 'Third', intl: 'menu.third', icon: 'circle-dot', disabled: true, reason: null },
            ],
            'by index, then as registered; separators and blanks left out'
        );

        const shut = registeredMenuEntries(items, { allows: (route) => route === 'console.home' });
        assert.deepEqual(
            shut.map(({ disabled, reason }) => ({ disabled, reason })),
            [
                { disabled: true, reason: 'Not available' },
                { disabled: false, reason: null },
                { disabled: true, reason: 'Not available' },
            ],
            'a lock without a reason still says why'
        );
    });

    test('with the stub services that have no language list or active theme', async function (assert) {
        await render(hbs`<Layout::TopBar />`);
        await click(ACCOUNT);

        await click('[data-account-row="language"]');
        assert.dom('.fb-account-picker-empty').hasText('No matches', 'no languages to list');
        assert.dom('.fb-segmented [aria-checked="true"]').doesNotExist();
        assert.ok(find('.fb-account-menu'));
    });
});
