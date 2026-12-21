import Component from '@glimmer/component';
import { getOwner } from '@ember/application';
import { inject as service } from '@ember/service';
import { activeLock } from '../utils/shell';

export default class ChatContainerComponent extends Component {
    @service chat;
    constructor() {
        super(...arguments);
        this.chat.restoreOpenedChats();
    }

    /** The open conversations' windows; none while the console is locked. */
    get channels() {
        return activeLock(getOwner(this)) ? [] : this.chat.openChannels;
    }
}
