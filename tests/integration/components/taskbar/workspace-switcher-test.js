import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, findAll, triggerEvent, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellStubs } from '../../../helpers/shell-stubs';
import { WorkspaceStub } from '../../../helpers/workspace-stub';

const TRIGGER = '.fb-taskbar-workspace-trigger';

module('Integration | Component | taskbar/workspace-switcher', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);

    hooks.beforeEach(function () {
        this.owner.register('service:workspace', WorkspaceStub);
        this.workspace = this.owner.lookup('service:workspace');
    });

    test('the trigger names the active workspace; the menu opens upwards in the taskbar', async function (assert) {
        await render(hbs`<div class="fb-taskbar"><Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} /></div>`);
        assert.dom(TRIGGER).hasText('Morning dispatch').hasAttribute('aria-haspopup', 'dialog');

        await click(TRIGGER);
        assert.dom('.fb-taskbar-workspace-menu').hasAttribute('role', 'menu');
        assert.dom('[data-action="create"]').hasText('New workspace…');
        assert.dom('[data-action="rename"]').hasText('Rename…');
        assert.dom('[data-action="delete"]').hasText('Delete workspace…');
        const popover = document.querySelector('.fb-chrome-popover').getBoundingClientRect();
        assert.true(popover.bottom <= document.querySelector(TRIGGER).getBoundingClientRect().top, 'opens upwards');
    });

    test('choosing the active workspace only closes the menu', async function (assert) {
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} />`);
        await click(TRIGGER);
        await click('[data-workspace-id="morning"]');
        assert.deepEqual(this.workspace.calls, []);
        assert.dom('.fb-taskbar-workspace-menu').doesNotExist();
    });

    test('choosing another workspace switches to it', async function (assert) {
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} />`);
        await click(TRIGGER);
        await click('[data-workspace-id="night"]');
        assert.deepEqual(this.workspace.calls, [['switchWorkspace', 'night']]);
        assert.dom('.fb-taskbar-workspace-menu').doesNotExist();
    });

    test('a workspace service that cannot switch only closes the menu', async function (assert) {
        this.readOnly = { workspaces: this.workspace.workspaces, activeWorkspace: this.workspace.activeWorkspace };
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.readOnly}} />`);
        await click(TRIGGER);
        await click('[data-workspace-id="night"]');
        assert.deepEqual(this.workspace.calls, []);
        assert.dom('.fb-taskbar-workspace-menu').doesNotExist();
    });

    test('new workspace: type a name and create; an empty name cannot be submitted', async function (assert) {
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} />`);
        await click(TRIGGER);
        await click('[data-action="create"]');

        assert.dom('form.fb-taskbar-workspace-form').hasAttribute('aria-label', 'New workspace');
        assert.dom('.fb-taskbar-workspace-input').isFocused().hasValue('');
        assert.dom('button[type="submit"]').hasText('Create').isDisabled();
        await triggerEvent('form', 'submit');
        assert.deepEqual(this.workspace.calls, [], 'Enter on an empty name does nothing');
        assert.dom('form').exists();

        await fillIn('.fb-taskbar-workspace-input', '  Evening returns  ');
        assert.dom('button[type="submit"]').isNotDisabled();
        await click('button[type="submit"]');
        assert.deepEqual(this.workspace.calls, [['createWorkspace', 'Evening returns']]);
        assert.dom(TRIGGER).hasText('Evening returns');
        assert.dom('form').doesNotExist();
    });

    test('rename: the field starts with the current name', async function (assert) {
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} />`);
        await click(TRIGGER);
        await click('[data-action="rename"]');

        assert.dom('form').hasAttribute('aria-label', 'Rename workspace');
        assert.dom('.fb-taskbar-workspace-input').hasValue('Morning dispatch');
        assert.dom('button[type="submit"]').hasText('Rename');
        await fillIn('.fb-taskbar-workspace-input', 'Early dispatch');
        await triggerEvent('form', 'submit');
        assert.deepEqual(this.workspace.calls, [['renameWorkspace', 'morning', 'Early dispatch']]);
        assert.dom(TRIGGER).hasText('Early dispatch');
    });

    test('delete asks first; Cancel goes back to the list', async function (assert) {
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} />`);
        await click(TRIGGER);
        await click('[data-action="delete"]');

        assert.dom('[role="alertdialog"]').containsText('Delete “Morning dispatch”? Its tabs close.');
        await click('.fb-taskbar-workspace-button:not(.is-danger)');
        assert.dom('.fb-taskbar-workspace-menu').exists('back to the list');

        await click('[data-action="delete"]');
        await click('.fb-taskbar-workspace-button.is-danger');
        assert.deepEqual(this.workspace.calls, [['deleteWorkspace', 'morning']]);
        assert.dom(TRIGGER).hasText('Night shift');

        await click(TRIGGER);
        assert.dom('[data-action="delete"]').doesNotExist('the last workspace cannot be deleted');
    });

    test('reopening starts from the list, not a form left open', async function (assert) {
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} />`);
        await click(TRIGGER);
        await click('[data-action="create"]');
        await triggerKeyEvent('.fb-taskbar-workspace-input', 'keydown', 'Escape');
        assert.dom('form').doesNotExist();

        await click(TRIGGER);
        assert.dom('.fb-taskbar-workspace-menu').exists();
    });

    test('arrows move through the menu items', async function (assert) {
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} />`);
        await click(TRIGGER);
        const items = findAll('[role^="menuitem"]');
        assert.strictEqual(document.activeElement, items[0]);
        await triggerKeyEvent(items[0], 'keydown', 'ArrowDown');
        assert.strictEqual(document.activeElement, items[1]);
    });

    test('without an active workspace: a generic name, no rename or delete; untitled workspaces', async function (assert) {
        this.workspace.activeWorkspaceId = null;
        this.workspace.workspaces = [{ id: 'a' }, { id: 'b', name: 'B' }];
        await render(hbs`<Taskbar::WorkspaceSwitcher @workspace={{this.workspace}} />`);
        assert.dom(TRIGGER).hasText('Workspace');
        await click(TRIGGER);
        assert.deepEqual(
            findAll('[role="menuitemradio"]').map((item) => item.textContent.trim()),
            ['Untitled', 'B']
        );
        assert.dom('[data-action="create"]').exists();
        assert.dom('[data-action="rename"]').doesNotExist();
        assert.dom('[data-action="delete"]').doesNotExist();
    });

    test('without @workspace', async function (assert) {
        await render(hbs`<Taskbar::WorkspaceSwitcher />`);
        assert.dom(TRIGGER).hasText('Workspace');
        await click(TRIGGER);
        assert.dom('[role="menuitemradio"]').doesNotExist();
        assert.dom('[data-action]').doesNotExist();
    });
});
