import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiSlots, callWithRetry, configuredSlots, type AiSlot } from '../src/ai/gemini.ts';

const fail = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });
const noSleep = { sleep: async () => {}, log: () => {} };
const s = (...models: string[]): AiSlot[] => models.map((model, i) => ({ name: `k${i}`, model, key: 'x' }));

test('키 3개: 순서·모델명, 키 없는 슬롯은 건너뛴다', () => {
  assert.deepEqual(aiSlots({}).map((x) => x.model), ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  assert.deepEqual(configuredSlots({ ondap_ai: 'a', dapcue3: 'c', dapcue2: ' ' }).map((x) => x.name), ['ondap_ai', 'dapcue3']);
  assert.equal(aiSlots({ ONDAP_AI_MODEL: 'm' })[0].model, 'm');
});

test('503이면 기다렸다 다시 시도해서 성공', async () => {
  let n = 0;
  const waits: number[] = [];
  const r = await callWithRetry(s('m1'), async () => (++n < 3 ? Promise.reject(fail(503)) : '{"ok":1}'), {
    sleep: async (ms) => { waits.push(ms); },
    log: () => {},
  });
  assert.deepEqual(r, { text: '{"ok":1}', model: 'm1' });
  assert.equal(n, 3);
  assert.deepEqual(waits, [1000, 2000]);
});

test('기본 모델이 계속 503이면 대체 모델로 넘어간다', async () => {
  const calls: string[] = [];
  const r = await callWithRetry(s('m1', 'm2'), async ({ model: m }) => {
    calls.push(m);
    if (m === 'm1') throw fail(503);
    return 'ok';
  }, noSleep);
  assert.equal(r.model, 'm2');
  assert.deepEqual(calls, ['m1', 'm1', 'm1', 'm2']);
});

test('404는 재시도하지 않고 바로 다음 모델', async () => {
  const calls: string[] = [];
  await callWithRetry(s('m1', 'm2'), async ({ model: m }) => {
    calls.push(m);
    if (m === 'm1') throw fail(404);
    return 'ok';
  }, noSleep);
  assert.deepEqual(calls, ['m1', 'm2']);
});

test('모두 실패하면 이해하기 쉬운 메시지', async () => {
  await assert.rejects(
    callWithRetry(s('m1', 'm2'), async () => { throw fail(503); }, noSleep),
    /키 2개가 모두.*붐빕니다.*\[503\]/,
  );
  await assert.rejects(callWithRetry(s('m1'), async () => { throw fail(403); }, noSleep), /dapcue2·dapcue3를 확인/);
});

test('빈 응답도 실패로 보고 다음 모델', async () => {
  const r = await callWithRetry(s('m1', 'm2'), async ({ model: m }) => (m === 'm1' ? '' : 'ok'), noSleep);
  assert.equal(r.model, 'm2');
});

test('시간 초과는 같은 모델로 다시 기다리지 않고 다음 모델로 넘어가고, 끝내 실패하면 늦다고 알린다', async () => {
  const calls: string[] = [];
  const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  await assert.rejects(
    callWithRetry(s('a', 'b'), async ({ model: m }) => { calls.push(m); throw timeout(); }, { sleep: async () => {}, log: () => {} }),
    /너무 늦습니다/,
  );
  assert.deepEqual(calls, ['a', 'b']);
});

test('첫 키의 응답이 깨졌으면(잘린 JSON) 다음 키로 넘어가고, 모두 깨지면 그렇게 알린다', async () => {
  const broken = () => { throw Object.assign(new Error('AI 응답을 JSON으로 읽지 못했습니다.'), { status: null, broken: true }); };
  const r = await callWithRetry(s('a', 'b'), async (slot) => (slot.model === 'a' ? broken() : '{"ok":1}'), noSleep);
  assert.equal(r.model, 'b');
  await assert.rejects(callWithRetry(s('a', 'b'), async () => broken(), noSleep), /비었거나 중간에 잘렸습니다/);
});
