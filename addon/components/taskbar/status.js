import Component from '@glimmer/component';
import { normalizeTone } from '../../utils/shell';

/**
 * `Taskbar::Status` — the taskbar's readouts: realtime connection, warnings
 * such as stale GPS, background jobs and the environment.
 *
 * - `@live`: true shows "Live", false "Offline", null/undefined nothing.
 * - `@warnings`: `[{ text, tone = 'warn', title? }]`, tone `warn`, `error`, `info` or `ok`.
 * - `@jobs`: `[{ id, label, progress? }]`; progress 0–100, or none for an
 *   indeterminate job ("Installing… 62%").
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

    get jobs() {
        return (this.args.jobs ?? []).map((job) => {
            const hasProgress = typeof job.progress === 'number' && !Number.isNaN(job.progress);
            const percent = hasProgress ? Math.round(Math.min(100, Math.max(0, job.progress))) : null;
            return { ...job, hasProgress, percent, width: hasProgress ? `${percent}%` : null };
        });
    }

    get versionLabel() {
        // The template shows the label only {{#if @version}}, so there always is one.
        /* istanbul ignore next */
        const version = String(this.args.version ?? '');
        return /^v/i.test(version) ? version : `v${version}`;
    }

    get hasContent() {
        return this.showLive || this.warnings.length > 0 || this.jobs.length > 0 || Boolean(this.args.env) || Boolean(this.args.version);
    }
}
