import Component from '@glimmer/component';

/** `Layout::AuthShell::Steps` — the dots under the card: `@current` (from 1) of `@total`. */
export default class LayoutAuthShellStepsComponent extends Component {
    get dots() {
        return Array.from({ length: this.args.total ?? 0 }, (_, index) => index < this.args.current);
    }
}
