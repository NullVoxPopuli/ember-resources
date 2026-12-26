// @ts-nocheck: the tsconfig of this app is for legacy decorators
import { destroy } from '@ember/destroyable';
import { setOwner } from '@ember/owner';
import { settled } from '@ember/test-helpers';
import { module, test } from 'qunit';
import { setupTest } from 'ember-qunit';

import { cell, resource, resourceFactory, use } from 'ember-resources';

module(
  'Core | (function) resource + use | standard decorators',
  function (hooks) {
    setupTest(hooks);

    const Doubler = resourceFactory((count) => resource(() => count() * 2));

    test('@use accessor data = MyResource', async function (assert) {
      class Demo {
        count = cell(1);

        @use accessor data = Doubler(() => this.count.current);
      }

      const demo = new Demo();

      setOwner(demo, this.owner);

      assert.strictEqual(demo.data, 2);

      demo.count.current = 2;

      assert.strictEqual(demo.data, 4);
    });

    test('@use(MyResource) accessor data', async function (assert) {
      const count = cell(1);

      class Demo {
        @use(Doubler(() => count.current)) accessor data;
      }

      const demo = new Demo();

      setOwner(demo, this.owner);

      assert.strictEqual(demo.data, 2);

      count.current = 2;

      assert.strictEqual(demo.data, 4);
    });

    test('a cell is unwrapped, and cleanup runs', async function (assert) {
      const Clock = resource(({ on }) => {
        on.cleanup(() => assert.step('cleanup'));

        return cell('now');
      });

      class Demo {
        @use accessor time = Clock;
      }

      const demo = new Demo();

      setOwner(demo, this.owner);

      assert.strictEqual(demo.time, 'now');

      destroy(demo);
      await settled();

      assert.verifySteps(['cleanup']);
    });

    test('cannot be set', async function (assert) {
      class Demo {
        @use accessor data = resource(() => 1);
      }

      assert.throws(() => (new Demo().data = 2), /Cannot set data/);
    });

    test('a field that is not an accessor has a helpful error', async function (assert) {
      assert.throws(() => {
        class Demo {
          @use data = resource(() => 1);
        }

        new Demo();
      }, /@use accessor data/);
    });
  },
);
