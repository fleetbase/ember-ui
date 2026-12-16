import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { hasMethod } from '../../utils/shell';

/**
 * `Taskbar::WorkspaceSwitcher` — the "Morning dispatch ▾" menu at the start of
 * the taskbar: switch workspace, create, rename or delete one.
 *
 * `@workspace` is ember-core's `workspace` service (`workspaces`,
 * `activeWorkspace`, `switchWorkspace(id)`, `createWorkspace(name)`,
 * `renameWorkspace(id, name)`, `deleteWorkspace(id)`). An entry whose method is
 * missing is left out; the last workspace cannot be deleted.
 */
export default class TaskbarWorkspaceSwitcherComponent extends Component {
    // Tracked initializers run on first read, and neither is read before it is set: the
    // trigger's click (onClick) sets `mode` before the panel renders, and `draft` is read only
    // in a form that startMode opens after setting it.
    /* istanbul ignore next */
    @tracked mode = null;
    /* istanbul ignore next */
    @tracked draft = '';

    id = guidFor(this);

    get active() {
        return this.args.workspace?.activeWorkspace ?? null;
    }

    get name() {
        return this.active?.name || 'Workspace';
    }

    get workspaces() {
        const activeId = this.active?.id;
        return (this.args.workspace?.workspaces ?? []).map((workspace) => ({ id: workspace.id, name: workspace.name || 'Untitled', isActive: workspace.id === activeId }));
    }

    get canCreate() {
        return hasMethod(this.args.workspace, 'createWorkspace');
    }

    get canRename() {
        return Boolean(this.active) && hasMethod(this.args.workspace, 'renameWorkspace');
    }

    get canDelete() {
        return Boolean(this.active) && this.workspaces.length > 1 && hasMethod(this.args.workspace, 'deleteWorkspace');
    }

    get isEditing() {
        return this.mode === 'create' || this.mode === 'rename';
    }

    get formLabel() {
        return this.mode === 'create' ? 'New workspace' : 'Rename workspace';
    }

    get submitLabel() {
        return this.mode === 'create' ? 'Create' : 'Rename';
    }

    get draftIsEmpty() {
        return this.draft.trim() === '';
    }

    @action startMode(mode) {
        this.draft = mode === 'rename' ? this.name : '';
        this.mode = mode;
    }

    /** Opening the menu always starts from the list, not a form left open. */
    @action onClick(event) {
        if (event.target.closest('.fb-taskbar-workspace-trigger')) {
            this.mode = null;
        }
    }

    @action cancel() {
        this.mode = null;
    }

    @action setDraft(event) {
        this.draft = event.target.value;
    }

    @action focusInput(element) {
        element.focus();
        element.select();
    }

    @action switchTo(menu, workspace) {
        menu.close();
        if (!workspace.isActive && hasMethod(this.args.workspace, 'switchWorkspace')) {
            return this.args.workspace.switchWorkspace(workspace.id);
        }
    }

    @action submit(menu, event) {
        event.preventDefault();
        const name = this.draft.trim();
        if (this.mode === 'create') {
            return this.finish(menu, () => this.args.workspace.createWorkspace(name));
        }
        return this.finish(menu, () => this.args.workspace.renameWorkspace(this.active.id, name));
    }

    @action confirmDelete(menu) {
        return this.finish(menu, () => this.args.workspace.deleteWorkspace(this.active.id), true);
    }

    finish(menu, run, allowEmpty = false) {
        if (!allowEmpty && this.draftIsEmpty) {
            return;
        }
        const result = run();
        this.mode = null;
        menu.close();
        return result;
    }
}
