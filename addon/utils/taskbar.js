import { tracked } from '@glimmer/tracking';
import { schedule } from '@ember/runloop';
import { routeTarget } from './shell';

/**
 * Page-wide state behind the canvas taskbar: the pager hand-off and the status
 * readouts.
 *
 * It lives at module level, like `shellState` and `sheetStack`, because the
 * things that feed it render inside engines (an engine's
 * `Layout::Resource::Tabular` hands its pagination to the taskbar; an engine
 * reports stale GPS or an install job), and an engine's owner has no ember-ui
 * services.
 *
 * Writes that a render may have read already (a pager host or source mounting,
 * a status reported from a constructor) happen in the runloop's actions queue,
 * so they never trip Glimmer's "updated a value already used in this render"
 * assertion. The re-render they cause happens before the browser paints.
 *
 * @example
 *   import { taskbarState } from '@fleetbase/ember-ui/utils/taskbar';
 *   taskbarState.setWarning('fleet-ops.gps', { text: '2 stale', tone: 'warn' });
 *   const job = taskbarState.startJob('install', { label: 'Installing…', progress: 0 });
 *   job.update({ progress: 62 });
 *   job.finish();
 */
export class TaskbarState {
    // No initializers: reset() writes every field first (see ShellState).
    @tracked pagerHosts;
    @tracked pagerSources;
    @tracked live;
    @tracked env;
    @tracked warningsById;
    @tracked jobsById;
    @tracked jobPanel;

    constructor() {
        this.reset();
    }

    reset() {
        this.pagerHosts = 0;
        this.pagerSources = [];
        this.live = null;
        this.env = null;
        this.warningsById = {};
        this.jobsById = {};
        this.jobPanel = null;
    }

    // ── Pager ───────────────────────────────────────────────────────────

    /** Whether a `Taskbar::Pager` is mounted to take a table's pagination. */
    get hasPagerHost() {
        return this.pagerHosts > 0;
    }

    /** The source the pager shows: the most recently registered one. */
    get pager() {
        const sources = this.pagerSources;
        return sources.length ? sources[sources.length - 1] : null;
    }

    /**
     * Records a mounted pager. Returns the function that unregisters it.
     */
    addPagerHost() {
        schedule('actions', this, this.#adjustHosts, 1);
        let registered = true;
        return () => {
            if (registered) {
                registered = false;
                schedule('actions', this, this.#adjustHosts, -1);
            }
        };
    }

    #adjustHosts(step) {
        this.pagerHosts = Math.max(0, this.pagerHosts + step);
    }

    /**
     * Hands a table's pagination to the pager. `source` is read live, so an
     * object with getters over a component's args stays current:
     * `{ meta: { current_page, last_page, from, to, total }, onPageChange(page) }`.
     *
     * @returns {Function} unregisters the source
     */
    addPagerSource(source) {
        schedule('actions', this, () => {
            this.pagerSources = [...this.pagerSources, source];
        });
        let registered = true;
        return () => {
            if (registered) {
                registered = false;
                schedule('actions', this, () => {
                    this.pagerSources = this.pagerSources.filter((registeredSource) => registeredSource !== source);
                });
            }
        };
    }

    // ── Status ──────────────────────────────────────────────────────────

    /** Realtime connection: true (live), false (offline) or null (not shown). */
    setLive(live) {
        schedule('actions', this, () => {
            this.live = live === null || live === undefined ? null : Boolean(live);
        });
    }

    /** The environment label, such as `Production`; null hides it. */
    setEnv(env) {
        schedule('actions', this, () => {
            this.env = env || null;
        });
    }

    get warnings() {
        return Object.values(this.warningsById);
    }

    /**
     * Shows a warning such as stale GPS (`{ text, tone = 'warn', title? }`)
     * under `id`; the same id again replaces it, `null` removes it.
     */
    setWarning(id, warning) {
        schedule('actions', this, () => {
            const warnings = { ...this.warningsById };
            if (warning) {
                warnings[id] = { tone: 'warn', ...warning, id };
            } else {
                delete warnings[id];
            }
            this.warningsById = warnings;
        });
    }

    clearWarning(id) {
        this.setWarning(id, null);
    }

    get jobs() {
        return Object.values(this.jobsById);
    }

    /**
     * Shows a background job's progress chip (`{ label, progress? }`, progress
     * 0–100, omitted for an indeterminate job). Returns a handle with
     * `update(changes)` and `finish()`.
     *
     * Jobs given a `group` (such as `Extension jobs`) share one chip that opens
     * the group's `Taskbar::JobsPanel`, where each job can also carry a `title`,
     * a `detail` line, `steps`, an `icon`, `actions`, `onSelect` and a `status`
     * (`running`, `failed` or `done`); see that component. `groupNote` is the
     * line beside the panel's heading.
     */
    startJob(id, job) {
        this.#writeJob(id, job, false);
        return {
            id,
            update: (changes) => this.#writeJob(id, changes, true),
            finish: () => this.finishJob(id),
        };
    }

    finishJob(id) {
        schedule('actions', this, () => {
            const jobs = { ...this.jobsById };
            const group = jobs[id]?.group;
            delete jobs[id];
            this.jobsById = jobs;
            // The group's last job gone, its panel closes, so the next job does not open it.
            if (group && this.jobPanel === group && !Object.values(jobs).some((job) => job.group === group)) {
                this.jobPanel = null;
            }
        });
    }

    /** Opens the jobs panel of a group (the chip toggles it; a job's owner may open it to show a result). */
    openJobPanel(group) {
        schedule('actions', this, () => {
            this.jobPanel = group;
        });
    }

    closeJobPanel() {
        schedule('actions', this, () => {
            this.jobPanel = null;
        });
    }

    #writeJob(id, job, merge) {
        schedule('actions', this, () => {
            const previous = merge ? this.jobsById[id] : null;
            if (merge && !previous) {
                return;
            }
            this.jobsById = { ...this.jobsById, [id]: { ...previous, ...job, id } };
        });
    }
}

export const taskbarState = new TaskbarState();

/**
 * The tab to open for a menu item, crumb or search result: what
 * `workspace.openTab()` takes. The workspace service fills in the rest (id,
 * url, module colour when it knows the route's module).
 *
 * @param {Object} item `{ route, models?, query?, title, color?, module? }` or a menu item
 * @returns {{route: String, models: Array, query: Object, title: String, module: ?String, color: ?String}}
 */
export function tabForItem(item) {
    const { route, models, queryParams } = routeTarget(item);
    return {
        route,
        models,
        query: queryParams,
        title: item.title || item.label || route,
        module: item.module || null,
        color: item.color || null,
    };
}

/** Puts the taskbar state back to nothing reported and no pager. */
export function resetTaskbarState() {
    taskbarState.reset();
}
