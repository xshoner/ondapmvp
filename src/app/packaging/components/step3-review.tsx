'use client';

import { won } from '@/lib/result-query.ts';
import { PLACEHOLDER_BLANK } from '@/packaging/rules.ts';
import { calcPackagingTotal, calcExpectedOrderTotal, printUnits, type PackagingOptionInfo } from '@/packaging/pricing.ts';
import type { CardSizeMm, PackagingStyle, StickerShape, StickerSizeCm, TextLayer } from '@/packaging/types.ts';
import type { EditorLayer } from '../editor-types.ts';

interface Props {
  product: {
    productNo: number;
    name: string;
    price: number;
    image: string | null;
  };
  quantity: number;
  style: PackagingStyle | undefined;
  withSticker: boolean;
  shape: StickerShape;
  sizeCm: StickerSizeCm;
  layers?: EditorLayer[];

  withCard?: boolean;
  cardSizeMm?: CardSizeMm;
  cardLayers?: EditorLayer[];

  namesUsed: boolean;
  namesChecked: boolean;
  setNamesChecked: (v: boolean) => void;
  uploadsCount: number;
  consent: boolean;
  setConsent: (v: boolean) => void;
  overflowBoxes: unknown[];
  overlapBoxes: unknown[];
  saving: boolean;
  error: string | null;
  packagingOption?: PackagingOptionInfo | null;
  eventDate?: string;
  setEventDate?: (v: string) => void;
  desiredDeliveryDate?: string;
  setDesiredDeliveryDate?: (v: string) => void;
  onGoStep: (step: 1 | 2 | 3, target?: 'sticker' | 'card') => void;
  onSave: () => void;
  onOpenRealSize: (target?: 'sticker' | 'card') => void;
}

export function Step3Review(props: Props) {
  const {
    product,
    quantity,
    style,
    withSticker,
    shape,
    sizeCm,
    layers = [],
    withCard = false,
    cardSizeMm = '74x50',
    cardLayers = [],
    namesUsed,
    namesChecked,
    setNamesChecked,
    uploadsCount,
    consent,
    setConsent,
    overflowBoxes,
    overlapBoxes,
    saving,
    error,
    packagingOption,
    eventDate = '',
    setEventDate,
    desiredDeliveryDate = '',
    setDesiredDeliveryDate,
    onGoStep,
    onSave,
    onOpenRealSize,
  } = props;

  const productTotal = product.price * quantity;
  const units = printUnits(withSticker, withCard);
  const packagingTotal =
    packagingOption?.status === 'confirmed' ? calcPackagingTotal(packagingOption.unitPrice, quantity, units) : null;
  const expectedTotal =
    packagingOption?.status === 'confirmed'
      ? calcExpectedOrderTotal(product.price, packagingOption.unitPrice, quantity, units)
      : null;

  const stickerTextLayers = layers.filter((l): l is TextLayer => l.type === 'text');
  const cardTextLayers = cardLayers.filter((l): l is TextLayer => l.type === 'text');

  const isNeither = !withSticker && !withCard;
  const blankTarget = withSticker && stickerTextLayers.some((l) => l.text.includes(PLACEHOLDER_BLANK))
    ? 'sticker'
    : withCard && cardTextLayers.some((l) => l.text.includes(PLACEHOLDER_BLANK))
    ? 'card'
    : null;

  const renderTextSummary = (textLayers: TextLayer[]) => {
    if (textLayers.length === 0) {
      return (
        <div className="small muted" style={{ marginTop: 2 }}>
          인쇄 문구 없음 (이미지 중심)
        </div>
      );
    }
    return textLayers.map((l) => {
      let label = '문구';
      if (l.id === 'role-recipient') label = '받는 분';
      else if (l.id === 'role-main') label = '메인 문구';
      else if (l.id === 'role-sender') label = '보내는 사람';
      else if (l.id === 'role-date') label = '날짜';
      return (
        <div key={l.id} className="small muted" style={{ marginTop: 2 }}>
          {label}: &ldquo;{l.text.replace(/\n/g, ' ')}&rdquo;
        </div>
      );
    });
  };

  return (
    <div className="pkg-step-content">
      <div className="pkg-step-intro">
        <h2 className="pkg-step-heading">
          <span className="pkg-step-num">STEP 3</span>
          최종 확인 및 디자인 완료
        </h2>
        <p className="pkg-step-desc">
          선택하신 포장지와 인쇄물 내역을 확인해 주세요. 우측에서 완성된 포장 모습을 확인할 수 있습니다.
        </p>
      </div>

      {/* 요약 명세서 카드 */}
      <div className="pkg-review-summary card">
        <div className="pkg-section-header">
          <span className="pkg-section-title">포장 및 주문 요약</span>
          <span className="pill green">포장 서비스</span>
        </div>

        {/* 1. 상품 정보 */}
        <div className="pkg-review-row">
          <span className="pkg-review-label">주문 상품</span>
          <div className="pkg-review-value">
            <div style={{ fontWeight: 600 }}>{product.name}</div>
            <div className="small muted num">
              {won(product.price)} × {quantity}개 = <b>{won(productTotal)}</b>
            </div>
          </div>
          <button type="button" className="link-btn small" onClick={() => onGoStep(1)}>
            수량 변경
          </button>
        </div>

        {/* 2. 포장지 정보 */}
        <div className="pkg-review-row">
          <span className="pkg-review-label">포장 디자인</span>
          <div className="pkg-review-value">
            <div style={{ fontWeight: 600 }}>{style?.name ?? '선택한 포장지'}</div>
            <div className="small muted">{style?.description ? style.description : '답례큐 맞춤 선물 포장'}</div>
          </div>
          <button type="button" className="link-btn small" onClick={() => onGoStep(1)}>
            변경
          </button>
        </div>

        {/* 3. 스티커 정보 */}
        {withSticker && (
          <div className="pkg-review-row">
            <span className="pkg-review-label">메시지 스티커</span>
            <div className="pkg-review-value">
              <div style={{ fontWeight: 600 }}>
                {shape === 'circle' ? '원형' : '사각'} {sizeCm}×{sizeCm}cm 스티커 (포장 부착)
              </div>
              {renderTextSummary(stickerTextLayers)}
            </div>
            <button type="button" className="link-btn small" onClick={() => onGoStep(2, 'sticker')}>
              수정
            </button>
          </div>
        )}

        {/* 4. 카드(엽서) 정보 */}
        {withCard && (
          <div className="pkg-review-row">
            <span className="pkg-review-label">카드(엽서)</span>
            <div className="pkg-review-value">
              <div style={{ fontWeight: 600 }}>
                {cardSizeMm === '74x50' ? '74 × 50 mm (미니 엽서)' : '148 × 100 mm (표준 엽서)'} 가로형 카드 (포장 동봉)
              </div>
              {renderTextSummary(cardTextLayers)}
            </div>
            <button type="button" className="link-btn small" onClick={() => onGoStep(2, 'card')}>
              수정
            </button>
          </div>
        )}

        {/* 인쇄물 없음인 경우 */}
        {isNeither && (
          <div className="pkg-review-row">
            <span className="pkg-review-label">인쇄물 옵션</span>
            <div className="pkg-review-value">
              <div className="muted">인쇄물 없음 (포장지만 단정하게 적용)</div>
            </div>
            <button type="button" className="link-btn small" onClick={() => onGoStep(2, 'sticker')}>
              수정
            </button>
          </div>
        )}

        {/* 5. 추가 비용 및 총 결제 예상 금액 */}
        <div className="pkg-price-breakdown">
          <div className="spread small" style={{ marginBottom: 6 }}>
            <span>상품 금액</span>
            <span className="num">
              {won(product.price)} × {quantity.toLocaleString('ko-KR')}개 = {won(productTotal)}
            </span>
          </div>
          <div className="spread small" style={{ marginBottom: 6 }}>
            <span>포장 서비스 및 인쇄물</span>
            {packagingOption?.status === 'loading' ? (
              <span className="num muted">조회 중...</span>
            ) : packagingOption?.status === 'confirmed' &&
              packagingOption.unitPrice !== null &&
              packagingTotal !== null ? (
              <span className="num">
                {won(packagingOption.unitPrice)} × {units === 2 ? '2종(스티커+엽서) × ' : ''}{quantity.toLocaleString('ko-KR')}개 = {won(packagingTotal)}
              </span>
            ) : (
              <span className="num muted" style={{ fontWeight: 500 }}>
                쇼핑몰에서 확인 필요
              </span>
            )}
          </div>
          <div
            className="spread"
            style={{ fontWeight: 700, fontSize: 17, paddingTop: 10, borderTop: '1px solid var(--line)' }}
          >
            <span>상품·포장 예상 합계</span>
            {packagingOption?.status === 'loading' ? (
              <span className="num muted" style={{ fontSize: 15 }}>
                계산 중...
              </span>
            ) : expectedTotal !== null ? (
              <span className="num" style={{ color: 'var(--pine)' }}>
                {won(expectedTotal)}
              </span>
            ) : (
              <span className="num muted" style={{ fontSize: 15, fontWeight: 600 }}>
                확인 필요
              </span>
            )}
          </div>
          <p className="small muted" style={{ margin: '8px 0 0', fontSize: 12 }}>
            ※ 배송비 및 최종 결제 금액은 쇼핑몰에서 확인
          </p>
          <p className="small muted" style={{ margin: '4px 0 0', fontSize: 11.5 }}>
            ※ 쇼핑몰에서 포장 옵션과 수량 자동 선택을 시도합니다. 할인 혜택이나 배송비는 포함되어 있지 않은 예상 금액입니다.
          </p>
        </div>
      </div>

      {/* 배송 희망 및 행사 일정 (선택 입력) */}
      <div className="pkg-schedule-section card">
        <div className="pkg-section-header" style={{ marginBottom: 12 }}>
          <span className="pkg-section-title" style={{ fontSize: 14, fontWeight: 700 }}>
            📅 배송 희망 및 행사 일정 (선택)
          </span>
          <span className="small muted">일정에 맞춰 안전하게 준비해 드립니다</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              희망 수령일 <span className="small muted" style={{ fontWeight: 400 }}>(권장: 행사 2~3일 전)</span>
            </label>
            <input
              type="date"
              value={desiredDeliveryDate}
              onChange={(e) => setDesiredDeliveryDate?.(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid var(--line-strong)',
                fontSize: 14,
                background: '#ffffff',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              행사일 <span className="small muted" style={{ fontWeight: 400 }}>(답례품 전달일)</span>
            </label>
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate?.(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid var(--line-strong)',
                fontSize: 14,
                background: '#ffffff',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        <div className="pkg-schedule-notice">
          ℹ️ 희망 수령일은 제작 및 출고 일정을 조율하기 위한 참고용이며, 택배사 사정에 따라 도착일은 차이가 발생할 수 있습니다 (배송 완료가 확정 약속되는 것은 아닙니다).
        </div>
      </div>

      {/* 품질 및 확인 체크리스트 */}
      <div className="pkg-check-section card">
        <span className="pkg-section-title" style={{ fontSize: 14 }}>
          제작 전 확인 사항
        </span>

        {overflowBoxes.length > 0 && (
          <div className="pkg-alert-box danger" style={{ marginTop: 8 }}>
            <span className="pkg-alert-icon">⚠️</span>
            <div className="small">
              글자가 자르는 선에 걸려 잘릴 위험이 있습니다. 그대로 인쇄를 진행하시겠습니까?
            </div>
          </div>
        )}

        {overlapBoxes.length > 0 && (
          <div className="pkg-alert-box warning" style={{ marginTop: 8 }}>
            <span className="pkg-alert-icon">⚠️</span>
            <div className="small">문구가 서로 겹쳐 인쇄될 수 있습니다.</div>
          </div>
        )}

        {blankTarget && (
          <div className="pkg-alert-box danger" role="alert" style={{ marginTop: 8 }}>
            <span className="pkg-alert-icon">⚠️</span>
            <div className="small">
              문구에 비어 있는 이름·날짜 자리({PLACEHOLDER_BLANK})가 있어 이대로는 접수할 수 없어요.{' '}
              <button type="button" className="link-btn small" onClick={() => onGoStep(2, blankTarget)}>이름 채우러 가기</button>
            </div>
          </div>
        )}

        <div className="pkg-checklist-items" style={{ marginTop: 10 }}>
          {namesUsed && (
            <label className="pkg-check-label">
              <input type="checkbox" checked={namesChecked} onChange={(e) => setNamesChecked(e.target.checked)} />
              <span>이름과 날짜 철자를 꼼꼼히 확인했습니다.</span>
            </label>
          )}

          {uploadsCount > 0 && (
            <label className="pkg-check-label">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>올린 사진은 직접 촬영했거나 사용 권한이 있음을 확인했습니다.</span>
            </label>
          )}

          {withSticker && (
            <div className="spread" style={{ marginTop: 6 }}>
              <span className="small muted">스티커 인쇄 크기가 궁금하신가요?</span>
              <button type="button" className="link-btn small" onClick={() => onOpenRealSize('sticker')}>
                스티커 실제 크기 확인하기 ›
              </button>
            </div>
          )}

          {withCard && (
            <div className="spread" style={{ marginTop: 6 }}>
              <span className="small muted">카드(엽서) 인쇄 크기가 궁금하신가요?</span>
              <button type="button" className="link-btn small" onClick={() => onOpenRealSize('card')}>
                카드 실제 크기 확인하기 ›
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="pkg-alert-box danger card" role="alert">
          <span className="pkg-alert-icon">❌</span>
          <div className="small">{error}</div>
        </div>
      )}

      {/* 하단 완료 액션 */}
      <div className="pkg-step-actions spread">
        <button
          type="button"
          className="btn ghost large"
          onClick={() => onGoStep(2, withCard && !withSticker ? 'card' : 'sticker')}
        >
          ‹ 이전: 인쇄물 수정
        </button>
        <button
          type="button"
          className="btn block large"
          style={{ flex: 1, maxWidth: 300 }}
          disabled={saving || Boolean(blankTarget) || (namesUsed && !namesChecked) || (uploadsCount > 0 && !consent)}
          onClick={onSave}
        >
          {saving ? '디자인 저장하는 중…' : '디자인 완료하고 코드 받기'}
        </button>
      </div>

      <p className="small muted" style={{ textAlign: 'center', margin: '10px 0 0', lineHeight: 1.5 }}>
        디자인 완료 후 발급되는 코드로 카페24 쇼핑몰 주문서에서 자동 연동을 시도합니다. (주문서의 &lsquo;답례큐 포장
        디자인 코드&rsquo; 칸에 코드가 들어갔는지 확인해 주시고, 비어 있거나 비회원 주문 시에는 코드를 직접 복사하여
        붙여넣으실 수 있습니다.)
      </p>
    </div>
  );
}
