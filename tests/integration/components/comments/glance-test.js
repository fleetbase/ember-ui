import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { click, render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { tracked } from '@glimmer/tracking';

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const comment = (id, minutes, fields = {}) => ({ id, uuid: id, content: `Text of ${id}`, created_at: minutesAgo(minutes), author: { name: id }, replies: [], ...fields });

class Source {
    @tracked comments = [];
    @tracked isLoaded = false;
    @tracked hasFailed = false;
    newestId = null;
    loads = 0;
    load = () => this.loads++;
    post = async () => {};
}

module('Integration | Component | comments/glance', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.source = new Source();
    });

    test('it waits, then says when there are none', async function (assert) {
        await render(hbs`<Comments::Glance @source={{this.source}} />`);
        assert.dom('[data-test-comments-glance] .fb-comments-none').doesNotExist('nothing to say while it loads');

        this.source.isLoaded = true;
        await render(hbs`<Comments::Glance @source={{this.source}} />`);
        assert.dom('.fb-comments-none').exists();
        assert.dom('[data-test-comments-earlier]').doesNotExist();
        assert.dom('[data-test-comment-line]').exists();
    });

    test('it shows the latest two, what a reply answers, and how many came before', async function (assert) {
        this.source.comments = [comment('mine', 30, { editable: true, replies: [comment('Lee', 10)] }), comment('Ana', 20, { replies: [comment('Kim', 5)] }), comment('Old', 60)];
        this.source.isLoaded = true;
        this.opened = () => assert.step('open');
        await render(hbs`<Comments::Glance @source={{this.source}} @onOpen={{this.opened}} />`);

        assert.dom('[data-test-comment]').exists({ count: 2 });
        assert.dom('[data-test-comment="Lee"]').containsText('In reply to you');
        assert.dom('[data-test-comment="Kim"]').containsText('In reply to Ana');
        assert.dom('[data-test-comments-earlier]').containsText('3 earlier');

        await click('[data-test-comments-earlier]');
        assert.verifySteps(['open']);
    });

    test('a failed load offers to try again', async function (assert) {
        this.source.hasFailed = true;
        await render(hbs`<Comments::Glance @source={{this.source}} />`);
        assert.dom('[data-test-comments-error]').containsText('Comments did not load.');

        await click('[data-test-comments-error] button');
        assert.strictEqual(this.source.loads, 1);
    });
});
