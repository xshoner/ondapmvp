import type { RecommendationResponse } from '../recommendation/contracts.ts';
import { recommendationLogRow } from '../recommendation/logging.ts';
// 앱(서버 컴포넌트·서버 액션)이 쓰는 데이터 입구.
// ONDAP_DATA_SOURCE=supabase 이면 Supabase, 아니면 로컬 JSON(data/)을 쓴다.
// CLI 스크립트와 테스트는 src/data/catalog.ts(로컬 JSON)를 직접 쓴다.

import * as local from './catalog.ts';
import { fail, readPages, type DbPage } from './db.ts';
import { productFromRow, productToRow, type ProductRow } from './rows.ts';
import { dataSource } from '../lib/supabase/env.ts';
import { createClient } from '../lib/supabase/server.ts';
import { createServiceClient } from '../lib/supabase/service.ts';
import { v2Attributes } from '../engine/eligibility.ts';
import type { Cafe24Product, Catalog, EngineConfig } from '../engine/types.ts';
import type { FeedbackLog, FeedbackReason } from '../lib/feedback.ts';
import { cache } from 'react';
import { reportOperation } from '../lib/operations.ts';
import { validateProductSnapshot } from '../cafe24/sync-rules.ts';
import { recordOperation } from './operations-repository.ts';


// React 캐시는 요청 안에서만 공유한다. 관리자 쿠키/가격을 다른 요청에 보관하지 않는다.
export const getCatalog = cache(async function getCatalog(): Promise<Catalog> {
  const startedAt = Date.now();
  try {
    const result = await readCatalog();
    reportOperation('catalog_read', 'ok', startedAt);
    return result;
  } catch {
    await recordOperation('catalog_read', 'error', startedAt, 'db_read');
    throw new Error('상품 정보를 읽지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
});

async function readCatalog(): Promise<Catalog> {
  if (dataSource() === 'local') {
    return local.loadRecommendationCatalog();
  }
  const db = await createClient();
  const [p, c] = await Promise.all([
    readPages((from, to) => db.from('products').select('product_no,name,price,display,selling,sold_out,image,detail_image,url').order('product_no').range(from, to) as DbPage<ProductRow>, 20000, true),
    db.from('engine_config').select('config').eq('id', 'active').maybeSingle(),
  ]);
  if (p.error) fail('상품 읽기', p.error);
  if (c.error || !c.data) fail('엔진 설정 읽기', c.error ?? { message: 'engine_config 행이 없습니다. seed.sql을 실행하세요.' });
  // 관리자 전용 근거를 서버에서 읽되 원문과 관리자 정보는 고객에게 전달하지 않는다.
  const service = createServiceClient();
  const ev = await readPages((from, to) => service.from('product_evidence').select('product_no,factors,reviewed').eq('reviewed', true).order('product_no').range(from, to), 20000, true);
  if (ev.error) fail('격식 판정 읽기', ev.error);
  const items: Record<string, FormalityEvidenceItem> = {};
  for (const row of ev.rows) items[String(row.product_no)] = { productNo: row.product_no as number, description: '', factors: (row.factors as IntakeFactors) ?? {}, reviewed: true, rarity: null };
  const evidence = publicEvidence(items);
  return {
    products: p.rows.map(productFromRow),
    attributes: p.rows.map((p) => v2Attributes(p.product_no, evidence.find((e) => e.productNo === p.product_no))),
    config: c.data.config as EngineConfig,
    formalityEvidence: evidence,
  };
}

function publicEvidence(items: Record<string, FormalityEvidenceItem>): ProductEvidence[] {
  return Object.values(items).filter((item) => item.reviewed).map((item) => {
    const evidence = evidenceFromIntake(item.productNo, item.factors, true);
    return { ...evidence, factors: Object.fromEntries(Object.entries(evidence.factors).map(([key, value]) => [key, { ...value, basis: '관리자 검수 완료' }])) };
  });
}

export async function getSyncInfo(): Promise<{ mallId: string; syncedAt: string | null }> {
  if (dataSource() === 'local') return local.loadSyncInfo();
  const db = await createClient();
  const { data, error } = await db.from('products').select('synced_at').order('synced_at', { ascending: false }).limit(1);
  if (error) fail('동기화 시각 읽기', error);
  return { mallId: process.env.CAFE24_MALL_ID ?? '', syncedAt: data?.[0]?.synced_at ?? null };
}

// 관리자가 검토 후 20% 초과 삭제를 명시적으로 승인하여 반영하는 수동 동기화 (service_role 전용)
export async function saveProductsWithAdminOverride(
  mallId: string,
  products: Cafe24Product[],
  expectedSyncedAt: string | null,
  previewToken?: string,
): Promise<{ count: number }> {
  validateProductSnapshot(products, [], { allowBulkRemoval: true });
  if (dataSource() === 'local') {
    const catalog = local.loadCatalog();
    validateProductSnapshot(products, catalog.products, { allowBulkRemoval: true });
    if (local.loadSyncInfo().syncedAt !== expectedSyncedAt) {
      throw new Error('다른 작업에서 상품이 갱신됐습니다. 최신 상태를 다시 확인해 주세요.');
    }
    local.saveCafe24Products(mallId, products);
    return { count: products.length };
  }
  const db = createServiceClient();
  const { data, error } = await db.rpc('apply_admin_product_sync', {
    p_products: products.map(productToRow),
    p_expected_synced_at: expectedSyncedAt,
    p_preview_token: previewToken ?? null,
  });
  if (error) fail('관리자 상품 동기화 적용', error);
  return { count: (data as number) ?? products.length };
}

// 고객 추천 기록. 실패해도 화면은 계속 보여준다
export async function logRecommendation(result: RecommendationResponse, client?: Awaited<ReturnType<typeof createClient>>): Promise<void> {
  if (dataSource() === 'local') return;
  const startedAt = Date.now();
  try {
    const db = client ?? await createClient();
    const { error } = await db.from('recommendation_logs').insert(recommendationLogRow(result));
    if (error) await recordOperation('recommendation_log', 'error', startedAt, 'db_write');
    else reportOperation('recommendation_log', 'ok', startedAt);
  } catch (e) {
    await recordOperation('recommendation_log', 'error', startedAt, 'db_unavailable');
  }
}

// 기간 조건을 건 기록 읽기 (실적 화면). 최대 20,000건
async function readPeriod(table: string, columns: string, range: { gte: string | null; lt: string | null }) {
  const db = await createClient();
  return readPages((from, to) => {
    let q = db.from(table).select(columns).order('created_at', { ascending: true }).range(from, to);
    if (range.gte) q = q.gte('created_at', range.gte);
    if (range.lt) q = q.lt('created_at', range.lt);
    return q as DbPage<Record<string, unknown>>;
  }, 20000, true);
}

// 추천에 대한 고객 목소리 (결과 화면 끝). 저장이 안 돼도 고객 화면은 그대로 둔다
export interface NewFeedback {
  event: string; relation: string; budgetMax: number | null; quantity: number; resultProductNos: number[];
  helpful: boolean; reasons: FeedbackReason[]; modelVersion: string;
  requestId: string;
}

export async function saveFeedback(f: NewFeedback): Promise<void> {
  if (dataSource() === 'local') return local.appendFeedback({ ...f, createdAt: new Date().toISOString() });
  const db = await createClient();
  const { error } = await db.rpc('submit_feedback', { p_request_id: f.requestId, p_payload: {
    event: f.event, relation: f.relation, budget_max: f.budgetMax, quantity: f.quantity,
    result_product_nos: f.resultProductNos, helpful: f.helpful, reasons: f.reasons, model_version: f.modelVersion,
  } });
  if (error) fail('의견 저장', error);
}

// 실적 화면용 (관리자만 읽기). 표가 아직 없으면(SQL 실행 전) null → 화면에서 안내
export async function getFeedback(range: { gte: string | null; lt: string | null }): Promise<FeedbackLog[] | null> {
  if (dataSource() === 'local') {
    return local.loadFeedback().filter((f) => (!range.gte || f.createdAt >= range.gte) && (!range.lt || f.createdAt < range.lt));
  }
  const { rows, error } = await readPeriod('recommendation_feedback', 'created_at, event, relation, helpful, reasons', range);
  if (error) return null;
  return rows.map((r) => ({ createdAt: r.created_at as string, event: r.event as string, relation: r.relation as string, helpful: r.helpful as boolean, reasons: (r.reasons as string[]) ?? [] }));
}

// 메인 화면 '이번 달 n번' 한 줄. 함수가 아직 없거나(SQL 미실행) 로컬 모드면 null → 화면에서 숨김
export async function getMonthlyRecommendationCount(): Promise<number | null> {
  if (dataSource() === 'local') return null;
  try {
    const db = await createClient();
    const { data, error } = await db.rpc('monthly_recommendation_count');
    return error || typeof data !== 'number' ? null : data;
  } catch {
    return null;
  }
}

// --------------------------------------------------------------------------
// 격식지수 v2 (특허출원 구조): 상품 근거(5대 희소 속성) 및 정책 저장소
// --------------------------------------------------------------------------
import type { IntakeFactors } from '../engine/formality-intake.ts';
import { evidenceFromIntake } from '../engine/formality-intake.ts';
import type { ProductEvidence } from '../engine/eligibility.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '../lib/paths.ts';

export interface FormalityEvidenceItem {
  productNo: number;
  description: string;
  factors: IntakeFactors;
  reviewed: boolean;
  rarity: number | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  updatedAt?: string;
}

export interface FormalityData {
  products: Cafe24Product[];
  items: Record<string, FormalityEvidenceItem>;
}

const PILOT_FILE = join(dataDir, 'formality-pilot.json');

function readLocalPilot(catalogProducts: Cafe24Product[]): FormalityData {
  if (!existsSync(PILOT_FILE)) return { products: catalogProducts, items: {} };
  try {
    const value = JSON.parse(readFileSync(PILOT_FILE, 'utf8')) as FormalityData;
    if (!Array.isArray(value.products) || !value.items || typeof value.items !== 'object') {
      throw new Error('잘못된 형식');
    }
    return value;
  } catch {
    throw new Error('로컬 시험 파일을 읽을 수 없습니다. 기존 파일을 확인해 주세요.');
  }
}

// 상품 평가 데이터 로드 (로컬은 JSON, 운영은 Supabase products + product_evidence)
export async function getFormalityData(): Promise<FormalityData> {
  const catalog = await getCatalog();
  if (dataSource() === 'local') {
    return readLocalPilot(catalog.products);
  }
  const db = await createClient();
  const { rows, error } = await readPages((from, to) => db
    .from('product_evidence')
    .select('product_no, description, factors, reviewed, rarity_score, reviewed_by, reviewed_at, updated_at')
    .order('product_no').range(from, to), 20000, true);
  if (error) fail('상품 근거 조회 (DB 변경 적용 여부도 확인해 주세요)', error);
  const items: Record<string, FormalityEvidenceItem> = {};
  for (const row of rows) {
    const no = row.product_no as number;
    items[String(no)] = {
      productNo: no,
      description: (row.description as string) ?? '',
      factors: (row.factors as IntakeFactors) ?? {},
      reviewed: Boolean(row.reviewed),
      rarity: row.rarity_score !== null ? Number(row.rarity_score) : null,
      reviewedBy: (row.reviewed_by as string | null) ?? null,
      reviewedAt: (row.reviewed_at as string | null) ?? null,
      updatedAt: (row.updated_at as string | null) ?? undefined,
    };
  }
  return { products: catalog.products, items };
}
