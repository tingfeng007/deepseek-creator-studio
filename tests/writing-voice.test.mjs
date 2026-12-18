import test from 'node:test';
import assert from 'node:assert/strict';
import { voiceCandidates, voiceSample, voicePayload, voiceRecord } from '../src/voice-client.js';
import { memoryContext } from '../src/organizer.js';
import { analyzeVoiceSamplesLocal } from '../src/model.js';

test('sample selection isolates current channel and account, including unbound posts', () => {
  const notes = [
    { id: 1, platform: 'wechat', accountId: 'a' },
    { id: 2, platform: 'wechat' },
    { id: 3, platform: 'xiaohongshu', accountId: 'a' },
    { id: 4, platform: 'wechat', accountId: 'b' },
  ];
  assert.deepEqual(voiceCandidates(notes, 'a', 'wechat'), [notes[0]]);
  assert.deepEqual(voiceCandidates(notes, undefined, 'wechat'), [notes[1]]);
});
test('local study keeps original texts out of saved profile and bounds explicit AI payload', () => {
  assert.equal(voiceSample('x'.repeat(39)), '');
  assert.equal(voiceSample('x'.repeat(14999) + '🎁').length, 14999);
  const text = voiceSample('私人经历。'.repeat(5000));
  const stats = analyzeVoiceSamplesLocal([text]);
  const profile = voiceRecord(stats, ' 多用短句。 ', 'local');
  assert.equal(profile.rule, '多用短句。');
  assert.equal(profile.sampleCount, 1);
  assert.ok(!JSON.stringify(profile).includes('私人经历'));
  const payload = voicePayload(Array(10).fill({ text, title: 'secret' }));
  assert.deepEqual(payload, { mode: 'ai', samples: Array(8).fill(text.slice(0, 4500)) });
});
test('style and manual preferences toggle independently and fit the materials limit', () => {
  const voice = { enabled: true, rule: '保持节奏' };
  const record = { enabled: true, text: '简练', voice };
  const result = memoryContext(record, '文'.repeat(60000));
  assert.equal(result.length, 60000);
  assert.match(result, /简练[\s\S]*保持节奏/);
  assert.doesNotMatch(memoryContext({ ...record, voice: { ...voice, enabled: false } }, '稿件'), /保持节奏/);
  assert.doesNotMatch(memoryContext({ ...record, enabled: false }, '稿件'), /简练/);
  assert.match(memoryContext({ voice }, ''), /保持节奏/);
  assert.equal(memoryContext({ voice: { ...voice, enabled: false } }, '稿件'), '稿件');
});
