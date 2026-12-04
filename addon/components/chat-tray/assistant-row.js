import Component from '@glimmer/component';
import { action } from '@ember/object';

/**
 * `ChatTray::AssistantRow` — an assistant pinned at the top of the chat card's
 * list (G4): its mark, `@title` and `@shortcut`, and a `@subtitle` that turns
 * to the accent with `@isAttention` (an action waiting for the user).
 * `@isCurrent` marks it open beside the list; `@onOpen` opens it.
 */
export default class ChatTrayAssistantRowComponent extends Component {
    @action open() {
        this.args.onOpen();
    }
}
