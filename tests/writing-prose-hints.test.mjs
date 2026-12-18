import test from 'node:test';
import assert from 'node:assert/strict';
import { proseSignals } from '../src/atelier.js';

test('multiple suggestions point to the same original sentence, even after emoji and whitespace', () => {
  const body = '开头。🌲林中。\n   众所周知，所有人都能借此赋能。';
  const report = proseSignals(body);
  assert.deepEqual(
    report.issues.map((x) => x.reason),
    ['filler', 'abstract', 'claim'],
  );
  for (const issue of report.issues) {
    assert.equal(issue.number, 3);
    assert.equal(body.slice(issue.start, issue.end), '众所周知，所有人都能借此赋能。');
  }
});
test('repetition ignores punctuation and retains the first location', () => {
  const body = '早晨六点，我们走到茶园。\n早晨六点我们走到茶园！';
  const [issue] = proseSignals(body).issues;
  assert.equal(issue.reason, 'repeat');
  assert.equal(issue.related.number, 1);
  assert.equal(body.slice(issue.related.start, issue.related.end), '早晨六点，我们走到茶园。');
  assert.equal(
    proseSignals('我们可以先看看价格。我们可以先看看成本。我们可以先看看利润。').issues[0].reason,
    'opening',
  );
});
test('flags missing context and unmatched transitions without flagging a balanced pair', () => {
  const reasons = (text) => proseSignals(text).issues.map((x) => x.reason);
  assert.deepEqual(reasons('因此，建议出发。'), ['premise']);
  assert.deepEqual(reasons('天气很好，但是。\n然而道路封闭。'), ['transition']);
  assert.deepEqual(reasons('一方面，费用降低了。'), ['pair']);
  assert.deepEqual(reasons('一方面，费用降低了。另一方面，路程变长了。'), []);
  assert.equal(proseSignals('It costs 1.5 dollars. Try it.').count, 2);
  assert.equal(proseSignals('  \n ').count, 0);
});
test('long drafts retain more than twenty navigable issues', () => {
  const body = Array.from({ length: 1000 }, (_, i) => '众所周知，记录 ' + i + '。').join('\n');
  const { issues } = proseSignals(body);
  assert.equal(issues.filter(x => x.reason === 'filler').length, 1000);
  assert.equal(issues.filter(x => x.reason === 'opening').length, 1);
  assert.equal(body.slice(issues.at(-1).start, issues.at(-1).end), issues.at(-1).text);
});
