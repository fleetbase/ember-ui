import Component from '@glimmer/component';
import { action } from '@ember/object';
import { getOwner } from '@ember/application';
import { optionalService } from '../../utils/shell';
import { accessState, clearDeniedAccess } from '../../utils/access';

/**
 * `Layout::NoAccess` — the K10 "no access" card: the module the user tried to
 * open, their role, and what to do. It shows while `denyAccess()` has set
 * `accessState.denied`; "Go back", "Got it", Esc or the backdrop close it.
 * The top bar renders it.
 */
export default class LayoutNoAccessComponent extends Component {
    get destination() {
        return document.body;
    }

    get denied() {
        return accessState.denied;
    }

    get moduleName() {
        return this.denied?.module ?? 'this page';
    }

    get title() {
        return `You don’t have access to ${this.moduleName}`;
    }

    get roleName() {
        return optionalService(getOwner(this), 'current-user')?.roleName ?? null;
    }

    @action focus(element) {
        element.focus();
    }

    @action onKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.close();
        }
    }

    @action onBackdropClick(event) {
        if (event.target === event.currentTarget) {
            this.close();
        }
    }

    @action goBack() {
        this.close();
        window.history.back();
    }

    @action close() {
        clearDeniedAccess();
    }
}
