// 사이트 글꼴. 가변 글꼴(weight 'variable') 하나로 모든 굵기를 쓴다:
// 한글 글꼴은 굵기마다 @font-face가 약 120개씩 생겨 굵기를 나열하면 모든 페이지의 CSS가 커진다.
//   본문: Noto Sans KR (작은 글씨에서도 또렷함)
//   제목·로고·숫자: 같은 Noto Sans KR을 굵게 (globals.css에서 --font-serif가 --font-sans를 가리킨다)
import { Noto_Sans_KR } from 'next/font/google';

export const sans = Noto_Sans_KR({ subsets: ['latin'], weight: 'variable', variable: '--font-sans' });
