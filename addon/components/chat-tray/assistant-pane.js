import Component from '@glimmer/component';
import { action } from '@ember/object';
import { isBlank } from '@ember/utils';

/**
 * `ChatTray::AssistantPane` — an assistant's conversation beside the chat
 * card's list (G4). The pane is the chrome; the assistant brings the turns as
 * the block and owns the prompt:
 *
 * - `@title`, `@subtitle` — the header.
 * - `@prompt`, `@onPromptInput(value)`, `@onSubmit(prompt)`, `@isBusy` — the composer;
 *   Enter or Send submits a prompt that is not blank.
 * - `@suggestions`, `@onSuggest(text)` — one-tap prompts above the composer.
 * - `@onHistory`, `@isHistoryOpen` — a History toggle in the header (optional).
 * - `@onOpenAsTab` (optional), `@onClose` — the header's ↗ and ×.
 * - `@scrollKey` — the log keeps to its end whenever this changes.
 */
export default class ChatTrayAssistantPaneComponent extends Component {
    get canSend() {
        return !this.args.isBusy && !isBlank(this.args.prompt);
    }

    @action updatePrompt(event) {
        this.args.onPromptInput(event.target.value);
    }

    @action submit(event) {
        event.preventDefault();
        if (this.canSend) {
            this.args.onSubmit(this.args.prompt.trim());
        }
    }

    @action suggest(text) {
        this.args.onSuggest(text);
    }

    @action toggleHistory() {
        this.args.onHistory();
    }

    @action openAsTab() {
        this.args.onOpenAsTab();
    }

    @action close() {
        this.args.onClose();
    }

    @action focusInput(element) {
        element.focus({ preventScroll: true });
    }

    @action scrollToEnd(element) {
        element.scrollTop = element.scrollHeight;
    }
}
