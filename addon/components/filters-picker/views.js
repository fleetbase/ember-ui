import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { sameQueryParams } from '../../utils/filter-query';
import { sameTableState } from '../../utils/table-state';

/**
 * The saved views menu (F5): pick a view, save the current filters, columns,
 * pins, sort and density as a new view, update, rename, share with the team,
 * make one the default, delete.
 *
 * The views live behind `@adapter` (see `utils/table-views`), keyed by `@key`.
 *
 * @argument {Object} adapter a table views adapter
 * @argument {String} key the table's registry key
 * @argument {Function} snapshot returns the current `{ filters, table, sort }`
 * @argument {Function} onApply called with the view to apply, or null for no view
 * @argument {Boolean} [applyDefault] apply the default view once loaded
 * @argument {String} [allLabel] the name of "no view" (default "All records")
 */
export default class FiltersPickerViewsComponent extends Component {
    @tracked views = [];
    // Set by `load` before a view row reads it.
    @tracked defaultViewId;
    @tracked selectedId = null;
    /** 'create' or 'rename' while a name is being typed. */
    @tracked mode = null;
    // Both are set when a name starts being typed, before a form reads them.
    @tracked editingId;
    @tracked draftName;
    @tracked error = null;
    dropdown = null;

    constructor() {
        super(...arguments);
        this.load.perform(this.args.applyDefault);
    }

    get adapter() {
        return this.args.adapter;
    }

    get current() {
        return this.args.snapshot();
    }

    get allLabel() {
        return this.args.allLabel ?? 'All records';
    }

    matches = (view, current = this.current) => sameQueryParams(view.filters, current.filters) && sameTableState(view.table, current.table) && (view.sort ?? null) === (current.sort ?? null);

    get selectedView() {
        return this.views.find((view) => view.id === this.selectedId) ?? null;
    }

    /** The view chosen, else the first one the table matches. */
    get activeView() {
        return this.selectedView ?? this.views.find((view) => this.matches(view)) ?? null;
    }

    get isModified() {
        return Boolean(this.selectedView) && !this.matches(this.selectedView);
    }

    get canSaveNew() {
        return this.isModified || (!this.activeView && Boolean(this.args.filters?.isActive));
    }

    get canShare() {
        return Boolean(this.adapter.canShare);
    }

    canEdit = (view) => !view.shared || !view.owner || view.owner === this.adapter.userId;

    isActive = (view) => this.activeView === view;

    isEditing = (view) => this.mode === 'rename' && this.editingId === view.id;

    /** "default", "team" or "yours". */
    scopeOf = (view) => {
        if (view.id === this.defaultViewId) return 'default';
        return view.shared ? 'team' : 'yours';
    };

    @task *load(applyDefault = false) {
        const { views, defaultViewId } = yield this.adapter.loadViews(this.args.key);
        this.views = views;
        this.defaultViewId = defaultViewId;

        const view = applyDefault ? views.find((candidate) => candidate.id === defaultViewId) : null;
        if (view) {
            this.apply(view);
        }
    }

    /** Runs a change against the adapter, then reloads the list; a failure shows in the menu. */
    @task *save(change) {
        this.error = null;

        try {
            const result = yield change();
            yield this.load.perform();
            return result;
        } catch (error) {
            this.error = error?.message || 'The view could not be saved.';
        }
    }

    apply(view) {
        this.selectedId = view?.id ?? null;
        this.args.onApply(view);
    }

    @action registerAPI(dropdown) {
        this.dropdown = dropdown;
    }

    @action resetMode() {
        this.mode = null;
        this.editingId = null;
        this.draftName = '';
    }

    @action select(view, dropdown) {
        this.apply(view);
        dropdown.actions.close();
    }

    @action startCreate() {
        this.mode = 'create';
        this.editingId = null;
        this.draftName = '';
    }

    /** "Save as new view" next to the menu: opens the menu ready to name it. */
    @action saveAsNew() {
        this.dropdown.actions.open();
        this.startCreate();
    }

    @action startRename(view) {
        this.mode = 'rename';
        this.editingId = view.id;
        this.draftName = view.name;
    }

    @action updateName(event) {
        this.draftName = event.target.value;
    }

    @action async submitName(event) {
        event.preventDefault();

        const name = this.draftName.trim();
        if (!name) {
            return;
        }

        const { adapter } = this;
        const { key } = this.args;

        if (this.mode === 'create') {
            const saved = await this.save.perform(() => adapter.saveView(key, { ...this.current, name, shared: false }));
            if (saved) {
                this.selectedId = saved.id;
            }
        } else {
            const view = this.views.find((candidate) => candidate.id === this.editingId);
            await this.save.perform(() => adapter.saveView(key, { ...view, name }));
        }

        this.resetMode();
    }

    /** Saves the current table into a view. */
    @action update(view) {
        return this.save.perform(() => this.adapter.saveView(this.args.key, { ...view, ...this.current }));
    }

    @action toggleShare(view) {
        return this.save.perform(() => this.adapter.saveView(this.args.key, { ...view, shared: !view.shared }));
    }

    @action toggleDefault(view) {
        return this.save.perform(() => this.adapter.setDefaultView(this.args.key, view.id === this.defaultViewId ? null : view.id));
    }

    @action async remove(view) {
        await this.save.perform(() => this.adapter.deleteView(this.args.key, view.id));
        if (this.selectedId === view.id) {
            this.selectedId = null;
        }
    }
}
