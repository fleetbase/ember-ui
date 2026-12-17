import Component from '@glimmer/component';
import { action } from '@ember/object';
import { htmlSafe } from '@ember/template';

/** Step states a job may report; anything else is drawn as a step still to come. */
export const STEP_STATES = ['done', 'current', 'failed'];

/**
 * `Taskbar::JobsPanel` — the card a group of background jobs opens from its
 * taskbar chip (E4b): every job of the group with its progress, its steps and
 * its actions, so a long job can be followed and acted on from any page.
 *
 *     <Taskbar::JobsPanel @title="Extension jobs" @note="You can keep working" @jobs={{this.jobs}} @onClose={{this.close}} />
 *
 * - `@jobs` the group's jobs as reported to `taskbarState.startJob()`: `{ id, title?, label, detail?, progress?,
 *   status? ('running' | 'failed' | 'done'), icon? ({ letter, color } or { url }), steps? ([{ label, state }]),
 *   actions? ([{ label, onClick, kind? ('primary' | 'ghost'), icon? }]), onSelect? }`
 * - `@title`, `@note` the panel's heading and the note beside it
 * - `@onClose` called by Escape and by a press outside the panel and the element that holds it (its chip)
 *
 * An action or `onSelect` gets the job; the panel stays open unless the action closes it.
 */
export default class TaskbarJobsPanelComponent extends Component {
    get jobs() {
        return (this.args.jobs ?? []).map((job) => {
            const status = ['failed', 'done'].includes(job.status) ? job.status : 'running';
            const hasProgress = status === 'running' && typeof job.progress === 'number' && !Number.isNaN(job.progress);
            const percent = hasProgress ? Math.round(Math.min(100, Math.max(0, job.progress))) : null;
            const icon = job.icon ?? null;
            return {
                job,
                id: job.id,
                title: job.title ?? job.label,
                detail: job.detail ?? null,
                status,
                hasProgress,
                percent,
                barStyle: hasProgress ? htmlSafe(`width: ${percent}%`) : null,
                icon,
                iconStyle: icon?.color ? htmlSafe(`background-color: ${icon.color}`) : null,
                steps: (job.steps ?? []).map((step, index) => ({
                    label: step.label,
                    number: index + 1,
                    state: STEP_STATES.includes(step.state) ? step.state : 'todo',
                })),
                actions: (job.actions ?? []).map((item) => ({ ...item, kind: item.kind === 'primary' || item.kind === 'ghost' ? item.kind : 'default' })),
                canSelect: typeof job.onSelect === 'function',
            };
        });
    }

    @action run(item, entry) {
        return item.onClick(entry.job);
    }

    @action select(entry) {
        return entry.job.onSelect(entry.job);
    }

    #element = null;

    /** A press outside the panel and its chip closes it. */
    #onPointerDown = (event) => {
        const holder = this.#element.parentElement;
        if (!holder.contains(event.target)) {
            this.args.onClose?.();
        }
    };

    @action setup(element) {
        this.#element = element;
        document.addEventListener('pointerdown', this.#onPointerDown, true);
    }

    @action teardown() {
        document.removeEventListener('pointerdown', this.#onPointerDown, true);
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            event.stopPropagation();
            this.args.onClose?.();
        }
    }
}
