// 로컬 JSON 데이터 읽기·쓰기. 4단계에서 Supabase로 교체할 지점.

import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '../lib/paths.ts';
import type { Cafe24Product, Catalog, EngineConfig, ProductAttributes } from '../engine/types.ts';
import type { FeedbackLog } from '../lib/feedback.ts';
import { evidenceFromIntake, type IntakeFactors } from '../engine/formality-intake.ts';
import { v2Attributes } from '../engine/eligibility.ts';

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(dataDir, file), 'utf8')) as T;
}

function writeJson(file: string, value: unknown): void {
  const path = join(dataDir, file);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

export function loadCatalog(): Catalog {
  const { products } = readJson<{ products: Cafe24Product[] }>('cafe24-products.json');
  const { products: attributes } = readJson<{ products: ProductAttributes[] }>('product-attributes.json');
  const config = readJson<EngineConfig>('config/engine.json');
  return { products, attributes, config };
}

// 로컬 편집기와 결재 문서가 같은 검수 결과를 사용한다.
export function loadRecommendationCatalog(): Catalog {
  const { products } = readJson<{ products: Cafe24Product[] }>('cafe24-products.json');
  const catalog: Catalog = { products, attributes: [], config: readJson<EngineConfig>('config/engine.json') };
  const path = join(dataDir, 'formality-pilot.json');
  if (!existsSync(path)) return { ...catalog, formalityEvidence: [] };
  const data = JSON.parse(readFileSync(path, 'utf8')) as { items: Record<string, { factors: IntakeFactors; reviewed: boolean }> };
  const formalityEvidence = Object.entries(data.items).filter(([, item]) => item.reviewed).map(([no, item]) => {
    const evidence = evidenceFromIntake(Number(no), item.factors, true);
    return { ...evidence, factors: Object.fromEntries(Object.entries(evidence.factors).map(([key, value]) => [key, { ...value, basis: '관리자 검수 완료' }])) };
  });
  return { ...catalog, attributes: products.map((p) => v2Attributes(p.productNo, formalityEvidence.find((e) => e.productNo === p.productNo))), formalityEvidence };
}

export function loadSyncInfo(): { mallId: string; syncedAt: string } {
  const { mallId, syncedAt } = readJson<{ mallId: string; syncedAt: string }>('cafe24-products.json');
  return { mallId, syncedAt };
}

export function saveCafe24Products(mallId: string, products: Cafe24Product[]): void {
  const path = join(dataDir, 'cafe24-products.json');
  const temp = `${path}.${crypto.randomUUID()}.tmp`;
  writeFileSync(temp, JSON.stringify({ mallId, syncedAt: new Date().toISOString(), products }, null, 2) + '\n');
  renameSync(temp, path);
}

// 추천에 대한 고객 목소리 (로컬 모드). Supabase는 recommendation_feedback 표
const FEEDBACK_FILE = 'feedback.json';

export function loadFeedback(): (FeedbackLog & Record<string, unknown>)[] {
  const file = join(dataDir, FEEDBACK_FILE);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
}

export function appendFeedback(f: FeedbackLog & Record<string, unknown>): void {
  if (f.requestId && loadFeedback().some((x) => x.requestId === f.requestId)) return;
  writeJson(FEEDBACK_FILE, [...loadFeedback(), f].slice(-5000));
}

export function saveEngineConfig(config: EngineConfig): void {
  writeJson('config/engine.json', config);
}

// 검증용 기대 정답: "행사:관계" → 1위여야 하는 상품번호
export type Expectations = Record<string, number>;

export function loadExpectations(): Expectations {
  const file = join(dataDir, 'scenario-expectations.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Expectations) : {};
}
