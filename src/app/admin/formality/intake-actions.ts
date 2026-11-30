'use server';

import { requireAdmin } from '../../../lib/admin-guard.ts';
import { cafe24ConfigFromEnv, fetchProductDescription } from '../../../cafe24/client.ts';
import { getFormalityData } from '../../../data/repository.ts';

export type DescriptionResult = { ok: true; text: string } | { ok: false; error: string };

// 격식지수 판정 화면: 카페24 상품 상세 설명을 원자료로 불러온다 (관리자 전용)
export async function loadDescription(no: number): Promise<DescriptionResult> {
  await requireAdmin();
  const data = await getFormalityData();
  const p = data.products.find((x) => x.productNo === no);
  if (!p) return { ok: false, error: '목록에 없는 상품입니다.' };
  try {
    const config = cafe24ConfigFromEnv(process.env as Record<string, string>);
    const text = await fetchProductDescription(config, no);
    return { ok: true, text };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '상세 설명을 불러오지 못했습니다.';
    return { ok: false, error: `카페24 상세 설명 조회 실패: ${msg}` };
  }
}
