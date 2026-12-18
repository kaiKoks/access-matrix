import { test } from 'node:test';
import assert from 'node:assert/strict';
import { observeBlock } from '../src/components/rowVisibility.ts';

function mockObservers(t) {
  const instances = [];
  const original = globalThis.IntersectionObserver;
  t.after(() => {
    if (original) globalThis.IntersectionObserver = original;
    else delete globalThis.IntersectionObserver;
  });
  globalThis.IntersectionObserver = class {
    targets = new Set();
    disconnected = false;
    constructor(notify, options) {
      this.notify = notify;
      this.root = options.root;
      instances.push(this);
    }
    observe(target) {
      this.targets.add(target);
    }
    unobserve(target) {
      this.targets.delete(target);
    }
    disconnect() {
      this.disconnected = true;
      this.targets.clear();
    }
  };
  return instances;
}

test('313 блоков одного листа используют один наблюдатель и получают только свои события', (t) => {
  const instances = mockObservers(t);
  const root = {};
  const blocks = Array.from({ length: 313 }, () => ({}));
  const events = [];
  const unsubscribe = blocks.map((block, i) =>
    observeBlock(root, block, (entry) => events.push([i, entry.isIntersecting]))
  );
  assert.equal(instances.length, 1);
  const [observer] = instances;
  assert.equal(observer.targets.size, 313);
  observer.notify([
    { target: blocks[0], isIntersecting: false },
    { target: blocks[312], isIntersecting: true },
  ]);
  assert.deepEqual(events, [
    [0, false],
    [312, true],
  ]);
  unsubscribe[0]();
  assert.equal(observer.targets.size, 312);
  assert.equal(observer.disconnected, false);
  observer.notify([{ target: blocks[0], isIntersecting: true }]);
  assert.equal(events.length, 2);
  unsubscribe.forEach((stop) => stop());
  assert.equal(observer.disconnected, true);
});

test('независимые таблицы и повторное подключение после размонтирования', (t) => {
  const instances = mockObservers(t);
  const root = {},
    other = {},
    block = {};
  const stop = observeBlock(root, block, () => {});
  const stopOther = observeBlock(other, {}, () => {});
  stop();
  const again = observeBlock(root, block, () => {});
  assert.equal(instances.length, 3);
  assert.equal(instances[1].disconnected, false);
  assert.equal(instances[2].root, root);
  again();
  stopOther();
});
