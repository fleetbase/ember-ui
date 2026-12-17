import Component from '@glimmer/component';
import { action } from '@ember/object';
import { normalizeTone } from '../../utils/shell';
import { taskbarState } from '../../utils/taskbar';

/**
 * `Taskbar::Status` — the taskbar's readouts: realtime connection, warnings
 * such as stale GPS, background jobs and the environment.
 *
 * - `@live`: true shows "Live", false "Offline", null/undefined nothing.
 * - `@warnings`: `[{ text, tone = 'warn', title? }]`, tone `warn`, `error`, `info` or `ok`.
 * - `@jobs`: `[{ id, label, progress? }]`; progress 0–100, or none for an
 *   indeterminate job ("Installing… 62%"). Jobs with a `group` share one chip
 *   (the job itself while it is the only one, else "3 jobs" with how many
 *   failed) that opens the group's `Taskbar::JobsPanel` (E4b), wherever the
 *   page is; which panel is open is `taskbarState.jobPanel`.
 * - `@env`: the environment label, such as "Production".
 * - `@version`: the console version, shown as "v0.8.3" (a leading "v" is kept, not doubled).
 *
 * Renders nothing (not even its divider) when there is nothing to show.
 */
export default class TaskbarStatusComponent extends Component {
    get showLive() {
        return this.args.live === true || this.args.live === false;
    }

    get warnings() {
        return (this.args.warnings ?? []).map((warning) => ({ ...warning, tone: normalizeTone(warning.tone ?? 'warn') }));
    }

    get allJobs() {
        return (this.args.jobs ?? []).map((job) => {
            const hasProgress = job.status !== 'failed' && job.status !== 'done' && typeof job.progress === 'number' && !Number.isNaN(job.progress);
            const percent = hasProgress ? Math.round(Math.min(100, Math.max(0, job.progress))) : null;
            return { ...job, hasProgress, percent, width: hasProgress ? `${percent}%` : null };
        });
    }

    /** Jobs on chips of their own. */
    get jobs() {
        return this.allJobs.filter((job) => !job.group);
    }

    /** Grouped jobs, one chip and panel per group, in the order the groups first appear. */
    get groups() {
        const groups = new Map();
        for (const job of this.allJobs.filter((entry) => entry.group)) {
            if (!groups.has(job.group)) {
                groups.set(job.group, []);
            }
            groups.get(job.group).push(job);
        }
        return [...groups.entries()].map(([title, jobs]) => {
            const failed = jobs.filter((job) => job.status === 'failed').length;
            return {
                title,
                jobs,
                note: jobs.find((job) => job.groupNote)?.groupNote ?? null,
                single: jobs.length === 1 ? jobs[0] : null,
                failed,
                tone: jobs.every((job) => job.status === 'done') ? 'ok' : failed ? 'critical' : 'info',
                isOpen: taskbarState.jobPanel === title,
            };
        });
    }

    @action togglePanel(group) {
        if (group.isOpen) {
            taskbarState.closeJobPanel();
        } else {
            taskbarState.openJobPanel(group.title);
        }
    }

    @action closePanel() {
        taskbarState.closeJobPanel();
    }

    get versionLabel() {
        // The template shows the label only {{#if @version}}, so there always is one.
        /* istanbul ignore next */
        const version = String(this.args.version ?? '');
        return /^v/i.test(version) ? version : `v${version}`;
    }

    get hasContent() {
        return this.showLive || this.warnings.length > 0 || this.allJobs.length > 0 || Boolean(this.args.env) || Boolean(this.args.version);
    }
}
