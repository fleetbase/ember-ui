import Component from '@glimmer/component';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';

/**
 * `DocsPanelContent` — the guide itself: the docs page embedded, or a card to open it in a new
 * tab when it cannot be. Shared by the classic side overlay (`DocsPanel`) and the canvas's docs
 * window (`Layout::Canvas::DocsWindow`).
 */
export default class DocsPanelContentComponent extends Component {
    @service docsPanel;

    @action markIframeFailed() {
        this.docsPanel.markIframeFailed();
    }

    @action markIframeLoaded() {
        this.docsPanel.markIframeLoaded();
    }

    @action openExternal() {
        this.docsPanel.openExternal();
    }
}
