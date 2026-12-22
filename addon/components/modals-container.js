import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { modalZIndex } from '../utils/layers';

export default class ModalsContainer extends Component {
    @service modalsManager;

    /**
     * A modal's z-index: the one the manager gave it, else its place in the
     * stack on the modal layer (`--fb-z-modal`, B4).
     */
    zIndexFor = (modal, index) => modal.options?._zIndex ?? modalZIndex(index);

    /**
     * @category Action Handlers
     */
    @action confirm(modalId) {
        this.modalsManager.onClickConfirmWithDone(modalId);
    }

    /**
     * @category Action Handlers
     */
    @action decline(modalId) {
        this.modalsManager.onClickDeclineWithDone(modalId);
    }
}
