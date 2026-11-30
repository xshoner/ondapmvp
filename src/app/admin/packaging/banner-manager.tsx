'use client';

import { useRef, useState, useTransition } from 'react';
import { Hahmlet } from 'next/font/google';
import { useRouter } from 'next/navigation';
import type { BannerSeasonType, MainBanner } from '@/data/banner-repository.ts';
import {
  createBannerAction,
  deleteBannerAction,
  setActiveBannerAction,
  updateBannerAction,
  uploadBannerImageAction,
} from './banner-actions.ts';

interface Props {
  banners: MainBanner[];
}

// 카페24 배너 헤드라인 글꼴. 사이트 제목 글꼴(Noto Sans)과 별개라 이 화면에서만 불러온다.
const hahmlet = Hahmlet({ subsets: ['latin'], weight: '600', preload: false });

const SEASON_LABELS: Record<string, string> = {
  default: '기본형 (텍스트/놋쇠 테두리)',
  chuseok: '추석 명절 시즌',
  christmas: '크리스마스 연말 시즌',
  custom: '직접 등록',
};

// 카페24 실제 메인 배너(.ondap-cta)와 100% 동일한 글꼴·굵기·비례를 렌더링하는 미리보기 컴포넌트
function BannerCardPreview({
  banner,
  device = 'pc',
}: {
  banner: {
    imageUrl?: string | null;
    badgeText?: string | null;
    headline?: string | null;
    subText?: string | null;
    buttonText?: string | null;
  };
  device: 'pc' | 'mobile';
}) {
  const isMobile = device === 'mobile';
  const headlineText = banner.headline || '자리에 맞는 답례, 답례큐가 추천드려요.';

  // 모바일 줄바꿈 (<br class="ondap-br">) 지원
  const formattedHeadline = isMobile && headlineText.includes(',')
    ? headlineText.split(',').map((part, idx, arr) => (
        <span key={idx}>
          {part}{idx < arr.length - 1 ? ',' : ''}
          {idx < arr.length - 1 && <br />}
        </span>
      ))
    : headlineText;

  return (
    <div
      style={{
        maxWidth: isMobile ? 380 : undefined,
        margin: isMobile ? '0 auto' : undefined,
        position: 'relative',
        display: 'flex',
        flexDirection: isMobile ? 'column' : 'row',
        alignItems: isMobile ? 'stretch' : 'center',
        justifyContent: 'space-between',
        gap: isMobile ? 14 : 16,
        padding: isMobile ? '18px 16px 16px' : '18px 24px',
        borderRadius: 10,
        background: banner.imageUrl
          ? `linear-gradient(rgba(18, 38, 30, 0.45), rgba(18, 38, 30, 0.55)), url('${banner.imageUrl}') center center / cover no-repeat`
          : '#1f4436',
        color: '#ffffff',
        boxShadow: '0 4px 12px rgba(22,51,40,0.3)',
        overflow: 'hidden',
        fontFamily: "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
        wordBreak: 'keep-all',
        transition: 'all 0.2s ease',
      }}
    >
      {/* 놋쇠 테두리 선 */}
      <div
        style={{
          content: "''",
          position: 'absolute',
          inset: 5,
          border: '1px solid rgba(214,190,140,0.45)',
          borderRadius: 7,
          pointerEvents: 'none',
        }}
      />

      <div style={{ position: 'relative', minWidth: 0, zIndex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, letterSpacing: '0.01em', opacity: 0.85 }}>
          <i style={{ display: 'inline-block', width: 7, height: 7, background: '#c4493b', transform: 'rotate(45deg)', borderRadius: 1 }} />
          {banner.badgeText || '답례큐 AI 추천 큐레이션'}
        </div>
        <div
          style={{
            fontFamily: `${hahmlet.style.fontFamily}, 'Hahmlet', 'Nanum Myeongjo', 'AppleMyungjo', 'Batang', serif`,
            fontSize: isMobile ? 16 : 18,
            fontWeight: 600,
            lineHeight: 1.35,
            letterSpacing: '-0.025em',
            marginTop: 5,
          }}
        >
          {formattedHeadline}
        </div>
        <div
          style={{
            fontFamily: "'Noto Sans KR', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
            fontSize: 12,
            lineHeight: 1.55,
            marginTop: 4,
            opacity: 0.85,
          }}
        >
          {banner.subText || '행사와 받는 분, 예산만 알려주시면 답례큐 특허 AI 격식지수로 비교해 세 가지를 추천합니다.'}
        </div>
      </div>

      <div
        style={{
          position: 'relative',
          flexShrink: 0,
          zIndex: 1,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: isMobile ? 38 : 34,
          padding: isMobile ? '0 16px' : '0 18px',
          borderRadius: 8,
          fontSize: 13,
          fontWeight: 700,
          background: '#ffffff',
          color: '#1f4436',
          width: isMobile ? '100%' : 'auto',
          textAlign: 'center',
        }}
      >
        {banner.buttonText || '답례품 추천받기'}
      </div>
    </div>
  );
}

type Device = 'pc' | 'mobile';
type Copy = { title: string; badgeText: string; headline: string; subText: string; buttonText: string; linkUrl: string };
type Flash = (text: string, error?: boolean) => void;

const copyOf = (b: MainBanner): Copy => ({ title: b.title, badgeText: b.badgeText, headline: b.headline, subText: b.subText, buttonText: b.buttonText, linkUrl: b.linkUrl });
const input = { width: '100%', padding: '8px 11px', border: '1px solid #ccd6d1', borderRadius: 6, fontSize: 14, background: '#fff' } as const;
const label = { display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#2b3f36' } as const;
const card = { background: '#ffffff', border: '1px solid #e1e7e4', borderRadius: 12, padding: 20, display: 'grid', gap: 14 } as const;
const btn = (kind: 'primary' | 'ghost' | 'danger' = 'ghost') => ({
  padding: '7px 14px', borderRadius: 6, fontSize: 13, fontWeight: 600, cursor: 'pointer',
  background: kind === 'primary' ? '#1f4436' : '#fff',
  color: kind === 'primary' ? '#fff' : kind === 'danger' ? '#dc2626' : '#1f4436',
  border: kind === 'primary' ? 'none' : `1px solid ${kind === 'danger' ? '#fca5a5' : '#c9d4cf'}`,
}) as const;

function checkImage(file: File | undefined): string | null {
  if (!file) return null;
  if (file.size > 3 * 1024 * 1024) return '파일 크기는 3MB 이하여야 합니다.';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'JPG, PNG, WEBP 파일만 올릴 수 있습니다.';
  return null;
}
async function uploadImage(file: File): Promise<{ url?: string; error?: string }> {
  const form = new FormData();
  form.append('file', file);
  const res = await uploadBannerImageAction(form);
  return res.ok && res.data ? { url: res.data } : { error: res.ok ? '이미지 업로드에 실패했습니다.' : res.message };
}

// 배너 문구 입력칸 (편집·신규 등록 공용)
function CopyFields({ value, onChange }: { value: Copy; onChange: (next: Copy) => void }) {
  const field = (key: keyof Copy, name: string, max: number, placeholder?: string) => (
    <div>
      <label style={label}>{name} <span style={{ fontWeight: 400, color: '#8a9690' }}>({value[key].length}/{max})</span></label>
      <input type="text" maxLength={max} value={value[key]} placeholder={placeholder} onChange={(e) => onChange({ ...value, [key]: e.target.value })} style={input} />
    </div>
  );
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {field('headline', '메인 헤드라인', 100)}
      {field('subText', '설명 문구', 200)}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        {field('badgeText', '상단 작은 배지', 50)}
        {field('buttonText', '버튼 문구', 50)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        {field('linkUrl', '클릭 시 이동할 주소', 500, 'https://dapcue.vercel.app/')}
        {field('title', '배너 이름 (관리용)', 60)}
      </div>
    </div>
  );
}

// 등록된 배너의 문구·이미지를 그 자리에서 고친다. 미리보기는 입력과 동시에 바뀐다.
function BannerEditor({ banner, device, flash, onClose }: { banner: MainBanner; device: Device; flash: Flash; onClose?: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [copy, setCopy] = useState<Copy>(() => copyOf(banner));
  const [image, setImage] = useState<{ file?: File; url: string }>({ url: banner.imageUrl });
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(copy) !== JSON.stringify(copyOf(banner)) || image.url !== banner.imageUrl || !!image.file;

  const reset = () => { setCopy(copyOf(banner)); setImage({ url: banner.imageUrl }); if (fileRef.current) fileRef.current.value = ''; };
  const save = () => startTransition(async () => {
    if (!copy.title.trim()) return flash('배너 이름을 입력해 주세요.', true);
    let imageUrl = image.url;
    if (image.file) {
      const up = await uploadImage(image.file);
      if (up.error) return flash(up.error, true);
      imageUrl = up.url!;
    }
    const res = await updateBannerAction(banner.id, { ...copy, imageUrl });
    if (!res.ok) return flash(res.message, true);
    flash(banner.isActive ? '저장했습니다. 카페24 메인 배너에 바로 반영됩니다.' : '저장했습니다.');
    setImage({ url: imageUrl });
    router.refresh();
    onClose?.();
  });

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <BannerCardPreview banner={{ ...copy, imageUrl: image.url || null }} device={device} />
      <CopyFields value={copy} onChange={setCopy} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13 }}>
        <span style={{ ...label, marginBottom: 0 }}>배경 이미지</span>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" style={{ fontSize: 12 }} onChange={(e) => {
          const file = e.target.files?.[0];
          const err = checkImage(file);
          if (err) { flash(err, true); e.target.value = ''; return; }
          if (file) setImage({ file, url: URL.createObjectURL(file) });
        }} />
        {image.url && <button type="button" style={btn()} onClick={() => { setImage({ url: '' }); if (fileRef.current) fileRef.current.value = ''; }}>이미지 빼기 (단색 배너)</button>}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" disabled={pending || !dirty} onClick={save} style={{ ...btn('primary'), opacity: pending || !dirty ? 0.5 : 1 }}>{pending ? '저장 중…' : '저장'}</button>
        <button type="button" disabled={pending || !dirty} onClick={reset} style={{ ...btn(), opacity: !dirty ? 0.5 : 1 }}>되돌리기</button>
        {onClose && <button type="button" disabled={pending} onClick={onClose} style={btn()}>닫기</button>}
        {dirty && <span style={{ fontSize: 12, color: '#b45309' }}>저장하지 않은 변경이 있습니다</span>}
      </div>
    </div>
  );
}

const STARTER_COPY: Omit<Copy, 'title'> = {
  badgeText: '답례큐 AI 추천 큐레이션',
  headline: '자리에 맞는 답례, 답례큐가 추천드려요.',
  subText: '행사와 받는 분, 예산만 알려주시면 답례큐 특허 AI 격식지수로 비교해 세 가지를 추천합니다.',
  buttonText: '답례품 추천받기',
  linkUrl: 'https://dapcue.vercel.app/',
};

// 새 배너 등록 폼. 지금 쇼핑몰 배너의 문구에서 시작해 필요한 부분만 고치면 된다.
function NewBannerForm({ base, device, flash, onDone }: { base: MainBanner | undefined; device: Device; flash: Flash; onDone: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [copy, setCopy] = useState<Copy>(() => ({ ...(base ? copyOf(base) : STARTER_COPY), title: '' }));
  const [seasonType, setSeasonType] = useState<BannerSeasonType>('custom');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [activate, setActivate] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      if (!copy.title.trim()) return flash('배너 이름을 입력해 주세요.', true);
      let imageUrl = '';
      if (file) {
        const up = await uploadImage(file);
        if (up.error) return flash(up.error, true);
        imageUrl = up.url!;
      }
      const res = await createBannerAction({ ...copy, title: copy.title.trim(), imageUrl, altText: copy.title.trim(), seasonType, isActive: activate });
      if (!res.ok) return flash(res.message, true);
      flash(activate ? '새 배너를 등록하고 카페24 메인에 적용했습니다.' : '새 배너를 등록했습니다. 아래 목록에서 [메인에 적용]을 누르면 쇼핑몰에 반영됩니다.');
      router.refresh();
      onDone();
    });
  };

  return (
    <form onSubmit={submit} style={{ ...card, background: '#fbfcfb' }}>
      <BannerCardPreview banner={{ ...copy, imageUrl: previewUrl }} device={device} />
      <CopyFields value={copy} onChange={setCopy} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <div>
          <label style={label}>시즌 / 분류</label>
          <select value={seasonType} onChange={(e) => setSeasonType(e.target.value as BannerSeasonType)} style={input}>
            <option value="custom">직접 등록</option>
            <option value="chuseok">추석 명절</option>
            <option value="christmas">크리스마스 / 연말</option>
            <option value="default">기본형</option>
          </select>
        </div>
        <div>
          <label style={label}>배경 이미지 (선택, JPG·PNG·WEBP 3MB 이하)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp" style={{ fontSize: 12 }} onChange={(e) => {
            const f = e.target.files?.[0];
            const err = checkImage(f);
            if (err) { flash(err, true); e.target.value = ''; return; }
            setFile(f ?? null);
            setPreviewUrl(f ? URL.createObjectURL(f) : null);
          }} />
        </div>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
        <input type="checkbox" checked={activate} onChange={(e) => setActivate(e.target.checked)} />
        등록하면서 바로 카페24 메인에 적용
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" disabled={pending} style={{ ...btn('primary'), opacity: pending ? 0.6 : 1 }}>{pending ? '등록 중…' : '새 배너 등록'}</button>
        <button type="button" disabled={pending} onClick={onDone} style={btn()}>취소</button>
      </div>
    </form>
  );
}

export function BannerManager({ banners }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [previewDevice, setPreviewDevice] = useState<Device>('pc');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const flash: Flash = (text, error) => setMessage({ text, error });

  const active = banners.find((b) => b.isActive);
  const others = banners.filter((b) => !b.isActive);

  const handleActivate = (id: string) => startTransition(async () => {
    setMessage(null);
    const res = await setActiveBannerAction(id);
    if (res.ok) { flash('메인 배너를 바꿨습니다. 카페24 메인에 바로 반영됩니다.'); setEditingId(null); router.refresh(); }
    else flash(res.message, true);
  });
  const handleDelete = (id: string, title: string) => {
    if (!confirm(`'${title}' 배너를 삭제하시겠습니까?`)) return;
    startTransition(async () => {
      setMessage(null);
      const res = await deleteBannerAction(id);
      if (res.ok) { flash('배너를 삭제했습니다.'); router.refresh(); }
      else flash(res.message, true);
    });
  };

  return (
    <div style={{ display: 'grid', gap: 24, maxWidth: 1080 }}>
      {/* 머리: 접힌 규격 안내 + 미리보기 기기 전환 */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <details style={{ fontSize: 13, color: '#3f534a', maxWidth: 720 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600, color: '#1f4436' }}>배너 규격·연동 안내</summary>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
            <li>적용 위치: 카페24 PC·모바일 메인의 <code>.ondap-cta</code> 배너 영역 (메인 배너는 항상 1개)</li>
            <li>권장 이미지: 가로 2400px × 세로 380px (약 6.3:1, 모바일에서는 양옆이 잘릴 수 있음), JPG·PNG·WEBP 3MB 이하</li>
            <li>이미지가 없으면 단정한 놋쇠 테두리의 단색 배너로 보입니다.</li>
            <li>서버 장애 시 카페24에 내장된 기본 배너로 자동 전환되어 화면이 깨지지 않습니다.</li>
          </ul>
        </details>
        <div style={{ display: 'flex', gap: 6, background: '#f3f4f6', padding: 4, borderRadius: 8 }}>
          <button type="button" onClick={() => setPreviewDevice('pc')} style={{ padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', background: previewDevice === 'pc' ? '#1f4436' : 'transparent', color: previewDevice === 'pc' ? '#fff' : '#4b5563' }}>PC 미리보기</button>
          <button type="button" onClick={() => setPreviewDevice('mobile')} style={{ padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', background: previewDevice === 'mobile' ? '#1f4436' : 'transparent', color: previewDevice === 'mobile' ? '#fff' : '#4b5563' }}>모바일 미리보기</button>
        </div>
      </div>

      {message && (
        <div role="status" style={{ padding: '12px 18px', borderRadius: 8, background: message.error ? '#fef2f2' : '#f0fdf4', color: message.error ? '#991b1b' : '#166534', border: `1px solid ${message.error ? '#fca5a5' : '#86efac'}`, fontSize: 14 }}>
          {message.text}
        </div>
      )}

      {/* 1. 지금 쇼핑몰에 나오는 배너: 그 자리에서 문구 수정 */}
      <section style={{ ...card, border: '2px solid #1f4436', boxShadow: '0 4px 16px rgba(31,68,54,0.12)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, background: '#1f4436', color: '#fff' }}>● 지금 쇼핑몰에 노출 중</span>
          {active && <strong style={{ fontSize: 16 }}>{active.title}</strong>}
          {active && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 4, background: '#f3f4f6', color: '#4b5563' }}>{SEASON_LABELS[active.seasonType] || active.seasonType}</span>}
        </div>
        {active
          ? <BannerEditor key={`${active.id}:${active.updatedAt}`} banner={active} device={previewDevice} flash={flash} />
          : <p style={{ margin: 0, fontSize: 14, color: '#991b1b' }}>적용 중인 배너가 없습니다. 아래 목록에서 하나를 메인에 적용해 주세요.</p>}
      </section>

      {/* 2. 새 배너 등록 (누르면 펼쳐짐) */}
      <section style={{ display: 'grid', gap: 12 }}>
        {!creating ? (
          <button type="button" onClick={() => { setCreating(true); setMessage(null); }} style={{ ...btn(), padding: '12px 16px', fontSize: 14, borderStyle: 'dashed', borderWidth: 2 }}>
            + 새 메인 배너 등록
          </button>
        ) : (
          <>
            <h2 style={{ fontSize: 16, margin: 0, color: '#1f4436' }}>새 메인 배너 등록 <span style={{ fontSize: 12, fontWeight: 400, color: '#6b7280' }}>— 지금 배너의 문구에서 시작합니다</span></h2>
            <NewBannerForm base={active} device={previewDevice} flash={flash} onDone={() => setCreating(false)} />
          </>
        )}
      </section>

      {/* 3. 나머지 등록 배너 */}
      <section style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ fontSize: 16, margin: 0, color: '#1f4436' }}>보관 중인 배너 ({others.length}개)</h2>
        {others.length === 0 && <p style={{ margin: 0, fontSize: 13, color: '#6b7280' }}>보관 중인 다른 배너가 없습니다.</p>}
        {others.map((banner) => (
          <div key={banner.id} style={card}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 4, background: '#f3f4f6', color: '#4b5563' }}>{SEASON_LABELS[banner.seasonType] || banner.seasonType}</span>
                <strong style={{ fontSize: 15 }}>{banner.title}</strong>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" disabled={pending} onClick={() => handleActivate(banner.id)} style={btn('primary')}>메인에 적용</button>
                {editingId !== banner.id && <button type="button" disabled={pending} onClick={() => setEditingId(banner.id)} style={btn()}>문구 수정</button>}
                {banner.id !== 'banner-default' && <button type="button" disabled={pending} onClick={() => handleDelete(banner.id, banner.title)} style={btn('danger')}>삭제</button>}
              </div>
            </div>
            {editingId === banner.id
              ? <BannerEditor key={`${banner.id}:${banner.updatedAt}`} banner={banner} device={previewDevice} flash={flash} onClose={() => setEditingId(null)} />
              : <BannerCardPreview banner={banner} device={previewDevice} />}
          </div>
        ))}
      </section>
    </div>
  );
}
