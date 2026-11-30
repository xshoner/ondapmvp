import { FACTOR_IDS, type ActionResult, type AssessmentSuggestion, type ErrorCode, type RecommendationServices } from './contracts.ts';
import { evaluateRecommendation } from './evaluate.ts';
import { createDraftRubric } from './rubric.ts';
import { ContractError, parseProductAssessment, parseRecommendationPolicy, parseRecommendationRequest } from './validation.ts';
import { StoreError, type CoreStore } from './store.ts';

export interface ServiceDependencies {
  loadStore(admin: boolean): Promise<CoreStore>;
  requireAdmin(): Promise<void>;
  suggest(productNo: number, description: string): Promise<AssessmentSuggestion>;
}
export function createRecommendationServices(deps: ServiceDependencies): RecommendationServices {
  async function run<T>(admin: boolean, action: (store: CoreStore) => Promise<T>, failureCode: ErrorCode = 'unavailable'): Promise<ActionResult<T>> {
    if (admin) {
      try { await deps.requireAdmin(); } catch { return { ok: false, error: { code: 'unauthorized', message: '관리자 로그인이 필요합니다.' } }; }
    }
    try { return { ok: true, data: await action(await deps.loadStore(admin)) }; }
    catch (e) {
      if (e instanceof ContractError) return { ok: false, error: { code: 'invalid_input', message: e.message, fields: { [e.field]: e.message } } };
      if (e instanceof StoreError) return { ok: false, error: { code: e.code, message: e.message } };
      return { ok: false, error: { code: failureCode, message: '자료를 처리하지 못했습니다. 입력을 유지하고 다시 시도해 주세요.' } };
    }
  }
  function productNo(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 1) throw new ContractError('productNo', '상품번호를 확인해 주세요.');
    return raw;
  }
  function expected(raw: unknown): string | null {
    if (raw === null || (typeof raw === 'string' && Number.isFinite(Date.parse(raw)))) return raw;
    throw new ContractError('expectedUpdatedAt', '조회한 자료의 수정 시각이 필요합니다.');
  }
  return {
    recommend(request) { return run(false, async (store) => { const clean = parseRecommendationRequest(request); const data = await store.load(); return evaluateRecommendation(data.products, data.assessments, clean, data.policy.policy); }); },
    loadWorkspace() { return run(true, async (store) => ({ ...(await store.load()), rubric: createDraftRubric() })); },
    previewRecommendation(command) { return run(true, async (store) => { const clean = parseRecommendationRequest(command?.request); const policy = parseRecommendationPolicy(command?.policy); const data = await store.load(); return evaluateRecommendation(data.products, data.assessments, clean, policy); }); },
    loadAssessment(no) { return run(true, async (store) => {
      productNo(no); const data = await store.load();
      if (!data.products.some((p) => p.productNo === no)) throw new StoreError('not_found', '상품을 찾지 못했습니다.');
      return data.assessments.find((a) => a.productNo === no) ?? parseProductAssessment({ productNo: no, reviewed: false, factors: {} });
    }); },
    saveAssessment(command) { return run(true, (store) => store.saveAssessment(parseProductAssessment(command?.assessment), expected(command?.expectedUpdatedAt)), 'save_failed'); },
    suggestAssessment(command) { return run(true, async (store) => {
      const no = productNo(command?.productNo);
      if (typeof command.description !== 'string' || !command.description.trim() || command.description.length > 12000) throw new ContractError('description', '상품 원자료를 입력해 주세요.');
      if (!(await store.load()).products.some((p) => p.productNo === no)) throw new StoreError('not_found', '상품을 찾지 못했습니다.');
      try { return await deps.suggest(no, command.description); }
      catch (e) {
        // 우리가 만든 안내(StoreError)만 그대로 보여 주고, 외부 오류 원문은 숨긴다
        if (e instanceof StoreError) throw e;
        throw new StoreError('ai_failed', 'AI 제안을 받지 못했습니다. 작성한 내용은 유지됩니다.');
      }
    }); },
    loadPolicy() { return run(true, async (store) => (await store.load()).policy); },
    savePolicy(command) { return run(true, (store) => store.savePolicy(parseRecommendationPolicy(command?.policy), expected(command?.expectedUpdatedAt)), 'save_failed'); },
  };
}

// 줄바꿈·연속 공백 차이는 같은 문장으로 본다 (카페24 상세 설명은 줄바꿈이 많고, AI는 이를 공백 하나로 옮기곤 한다)
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

// 원자료를 줄·문장 단위로 나눈다. AI에게 번호를 붙여 보내고 AI는 번호만 고른다.
// (AI는 문장을 그대로 베끼라고 해도 조금씩 고쳐 써서, 글자 대조 방식은 근거가 전부 버려졌다)
export function sourceSentences(description: string): string[] {
  return description.split(/\n+|(?<=[.!?。])\s+/).map(squash).filter(Boolean).slice(0, 300);
}
export const numberedSource = (description: string) => sourceSentences(description).map((s, i) => `[${i + 1}] ${s}`).join('\n');

// AI 응답은 원자료에 실제로 있는 근거(문장 번호 또는 원문과 같은 문장)와 유효한 점수만 채택한다.
export function groundSuggestion(productNo: number, description: string, raw: unknown): AssessmentSuggestion {
  const base = parseProductAssessment({ productNo, reviewed: false, factors: {} });
  const source2 = squash(description);
  const sentences = sourceSentences(description);
  const source = raw && typeof raw === 'object' ? (raw as { factors?: unknown }).factors : undefined;
  let count = 0;
  if (Array.isArray(source)) {
    const seen = new Set<string>();
    for (const item of source) {
      if (!item || !FACTOR_IDS.includes(item.key) || seen.has(item.key)) continue;
      seen.add(item.key);
      if (!Number.isInteger(item.score) || item.score < 0 || item.score > 10) continue;
      const lines: number[] = Array.isArray(item.lines) ? [...new Set<number>(item.lines.filter((n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= sentences.length))].sort((a, b) => a - b) : [];
      let basis = lines.map((n) => sentences[n - 1]).join(' ');
      if (!basis && typeof item.basis === 'string' && item.basis.length <= 2000 && source2.includes(squash(item.basis))) basis = squash(item.basis);
      if (!basis || basis.length > 2000) continue;
      base.factors[item.key as typeof FACTOR_IDS[number]] = { score: item.score, basis, method: 'numeric', rubricVersion: createDraftRubric().version }; count++;
    }
  }
  if (!count) throw new Error('원자료에 일치하는 유효 제안이 없습니다.');
  return { productNo, sourceDescription: description, factors: base.factors, rubricVersion: createDraftRubric().version };
}
