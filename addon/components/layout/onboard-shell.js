import Component from '@glimmer/component';
import { action } from '@ember/object';

export const STEP_STATES = Object.freeze(['done', 'current', 'todo']);

/**
 * `Layout::OnboardShell` — the page around the set-up wizard (B6).
 *
 * The dot-grid canvas, the brand pill top-left (with the wizard's name) and the
 * language menu top-right; under them a steps rail on the left, the step's card
 * in the middle and an optional preview card on the right (`<:aside>`).
 *
 * Arguments (all optional):
 * - `@steps` — `[{ id, title, description?, state }]`, `state` one of `done`,
 *   `current` or `todo` (anything else reads as `todo`). No rail without steps.
 * - `@title` — the text beside the logo; "Set up Fleetbase" by default.
 * - `@brand` — the brand record `LogoIcon` takes.
 * - `@onExit`, `@exitLabel` — a quiet button beside the language menu
 *   ("Save & exit" by default); hidden without `@onExit`.
 * - `@onStep(step)` — makes completed steps links back to themselves.
 *
 * Content inside the cards uses the `fb-onboard-*` classes in
 * `layout/onboard.css` (and the `fb-auth-*` field classes).
 */
export default class LayoutOnboardShellComponent extends Component {
    get title() {
        return this.args.title ?? 'Set up Fleetbase';
    }

    get exitLabel() {
        return this.args.exitLabel ?? 'Save & exit';
    }

    get steps() {
        return (this.args.steps ?? []).map((step, index) => {
            const state = STEP_STATES.includes(step.state) ? step.state : 'todo';
            return {
                ...step,
                state,
                number: index + 1,
                isDone: state === 'done',
                isCurrent: state === 'current',
                canVisit: state === 'done' && typeof this.args.onStep === 'function',
            };
        });
    }

    /** "Step 3 of 5": the current step, else the first not done, else the last. */
    get progressLabel() {
        const steps = this.steps;
        /* istanbul ignore if -- the template reads the label only inside {{#if this.steps.length}} */
        if (!steps.length) {
            return null;
        }
        const current = steps.find((step) => step.isCurrent) ?? steps.find((step) => !step.isDone) ?? steps[steps.length - 1];
        return `Step ${current.number} of ${steps.length}`;
    }

    /** Only done steps are buttons, and only when `@onStep` is given. */
    @action visit(step) {
        this.args.onStep(step);
    }
}
