// Gemini 호출 (서버 전용)
// 키 3개를 차례로 쓴다: ondap_ai(ONDAP_AI_MODEL, 기본 gemini-3.1-flash-lite) → dapcue2(gemini-3.5-flash-lite) → dapcue3(gemini-3.5-flash-lite)
// 일시 오류(429·500·503·504)는 잠깐 기다렸다 같은 키로 다시 시도하고, 그래도 안 되면 다음 키로 넘어간다.
// 사용자에게는 세 키가 모두 실패했을 때만 오류를 알린다.

import { ApiError, GoogleGenAI, ThinkingLevel } from '@google/genai';

const RETRYABLE = new Set([429, 500, 503, 504]);
// 한 번 호출의 최대 대기 시간. 넘으면 끊고 다음 키로 (응답이 늦어 화면이 마냥 '검토 중'에 머무는 것 방지)
const CALL_TIMEOUT_MS = 40_000;

export interface AiSlot {
  name: string; // 환경변수 이름
  model: string;
  key?: string;
}

export function aiSlots(env: Record<string, string | undefined> = process.env): AiSlot[] {
  return [
    { name: 'ondap_ai', model: env.ONDAP_AI_MODEL || 'gemini-3.1-flash-lite' },
    { name: 'dapcue2', model: 'gemini-3.5-flash-lite' },
    { name: 'dapcue3', model: 'gemini-3.5-flash-lite' },
  ].map((s) => ({ ...s, key: env[s.name]?.trim() || undefined }));
}

export const configuredSlots = (env?: Record<string, string | undefined>) => aiSlots(env).filter((s) => s.key);

export type SlotCall = (slot: AiSlot) => Promise<string | undefined>;

export interface RetryOptions {
  attemptsPerModel?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

const statusOf = (e: unknown): number | null => (e instanceof ApiError ? e.status : typeof (e as { status?: unknown })?.status === 'number' ? (e as { status: number }).status : null);

const isTimeout = (e: unknown) => e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');

function friendly(count: number, status: number | null, timedOut = false, emptyOrBroken = false): string {
  const prefix = `AI 키 ${count}개가 모두 응답하지 않았습니다. `;
  if (timedOut) return `${prefix}AI 응답이 너무 늦습니다. 잠시 뒤 다시 시도하세요.`;
  if (emptyOrBroken) return `${prefix}AI 응답이 비었거나 중간에 잘렸습니다. 다시 시도하세요.`;
  if (status === 429) return `${prefix}AI 무료 사용량 한도를 넘었습니다. 1분쯤 뒤 다시 시도하세요.`;
  if (status === 503 || status === 500 || status === 504) return `${prefix}AI 서버가 지금 붐빕니다. 잠시 뒤 다시 시도하세요.`;
  if (status === 404) return `${prefix}모델을 찾을 수 없습니다. 모델명을 확인하세요.`;
  if (status === 400 || status === 401 || status === 403) return `${prefix}AI 키 또는 요청이 거부됐습니다. 환경변수 ondap_ai·dapcue2·dapcue3를 확인하세요.`;
  return `${prefix}AI 호출에 실패했습니다.`;
}

// 키(슬롯)를 차례로 시도한다. 일시 오류는 같은 키로 재시도, 그 밖의 오류·최종 실패는 다음 키로
export async function callWithRetry(
  slots: AiSlot[],
  call: SlotCall,
  opts: RetryOptions = {},
): Promise<{ text: string; model: string }> {
  if (!slots.length) throw new Error('AI 키가 없습니다. 환경변수 ondap_ai·dapcue2·dapcue3 중 하나 이상을 설정하세요.');
  const attempts = opts.attemptsPerModel ?? 3;
  const base = opts.baseDelayMs ?? 1000;
  const sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const log = opts.log ?? ((m) => console.warn(m));
  let last: { status: number | null; timedOut?: boolean; broken?: boolean } = { status: null };

  for (const slot of slots) {
    for (let i = 0; i < attempts; i++) {
      try {
        const text = await call(slot);
        if (!text) throw Object.assign(new Error('빈 응답'), { status: null, broken: true });
        return { text, model: slot.model };
      } catch (e) {
        const status = statusOf(e);
        last = { status, timedOut: isTimeout(e), broken: (e as { broken?: boolean })?.broken === true };
        log(`[${slot.name}] ${slot.model} 시도 ${i + 1}/${attempts} 실패: ${status ?? '-'}${isTimeout(e) ? ' 시간 초과' : ''}`);
        if (status === null || !RETRYABLE.has(status)) break; // 재시도해도 소용없는 오류 → 다음 키
        if (i < attempts - 1) await sleep(base * 2 ** i);
      }
    }
  }
  const tried = ` (시도: ${slots.map((s) => `${s.name}/${s.model}`).join(', ')})`;
  throw new Error(`${friendly(slots.length, last.status, last.timedOut, last.broken)}${last.status ? ` [${last.status}]` : ''}${tried}`);
}

// Gemini 3 계열은 temperature를 낮추면 같은 문장을 되풀이하다 응답이 잘릴 수 있어(구글 권장: 기본값 유지) 손대지 않는다.
const configFor = (model: string) => (model === 'gemini-3.8-flash' ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : model.startsWith('gemini-3') ? {} : { temperature: 0.2 });

export async function generateJson(args: { system: string; user: string; schema: Record<string, unknown> }): Promise<{ data: unknown; model: string }> {
  const { text, model } = await callWithRetry(configuredSlots(), async (s) => {
    const res = await new GoogleGenAI({ apiKey: s.key }).models.generateContent({
      model: s.model,
      contents: args.user,
      config: {
        systemInstruction: args.system,
        responseMimeType: 'application/json',
        responseJsonSchema: args.schema,
        ...configFor(s.model),
        maxOutputTokens: 8192,
        abortSignal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      },
    });
    // 잘리거나 깨진 JSON은 이 키의 실패로 보고 다음 키로 넘어간다 (예전에는 첫 키의 깨진 응답에서 바로 멈췄다)
    try { JSON.parse(res.text ?? ''); } catch { throw Object.assign(new Error('AI 응답을 JSON으로 읽지 못했습니다.'), { status: null, broken: true }); }
    return res.text;
  });
  return { data: JSON.parse(text), model };
}

// 운영 상태 화면용: 각 키에 짧은 요청을 한 번씩 보내 응답하는지 확인 (재시도 없음)
export async function checkSlots(): Promise<Array<{ name: string; model: string; ok: boolean; detail: string }>> {
  return Promise.all(
    aiSlots().map(async (s) => {
      if (!s.key) return { name: s.name, model: s.model, ok: false, detail: '키 미설정' };
      try {
        await new GoogleGenAI({ apiKey: s.key }).models.generateContent({
          model: s.model,
          contents: 'ping',
          config: { ...configFor(s.model), maxOutputTokens: 16, abortSignal: AbortSignal.timeout(15_000) },
        });
        return { name: s.name, model: s.model, ok: true, detail: '정상' };
      } catch (e) {
        const status = statusOf(e);
        return { name: s.name, model: s.model, ok: false, detail: isTimeout(e) ? '시간 초과' : `오류 ${status ?? '-'}` };
      }
    }),
  );
}
