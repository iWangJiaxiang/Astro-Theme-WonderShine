import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Notifications } from '../src/notifications';

test('multiple writes in a nested transaction expose one committed version', () => {
  const changes = new Notifications();
  const observed: number[] = [];
  const unsubscribe = changes.subscribe(() => observed.push(changes.version()));
  changes.transaction(() => {
    changes.publish();
    changes.transaction(() => changes.publish());
    assert.equal(changes.version(), 0);
  });
  changes.transaction(() => {});
  changes.publish();
  unsubscribe();
  changes.publish();
  assert.deepEqual(observed, [1, 2]);
  assert.equal(changes.version(), 3);
});

test('a thrown error still publishes committed changes and leaves subscriptions usable', () => {
  const changes = new Notifications();
  const observed: number[] = [];
  changes.subscribe(() => observed.push(changes.version()));
  assert.throws(() => changes.transaction(() => {
    changes.publish();
    throw new Error('interrupted');
  }), /interrupted/);
  changes.publish();
  assert.deepEqual(observed, [1, 2]);
});
