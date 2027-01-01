/** 급식실 문 앞 퀴즈와 요일별 수업. 보기는 항상 첫 번째가 정답(화면에서 섞음) */
export interface Quiz { readonly q: string; readonly a: readonly [string, string, string]; readonly board?: string }

/** 요일별 수업. 선생님마다 돌아보는 방식이 다름(hideDay.ts가 수치를 읽음). quiz = 칠판 내용 = 급식실 앞 첫 문제(과목별 사실) */
export interface School {
  readonly day: string; readonly subject: string; readonly kind: 'chalk' | 'piano' | 'dark'; readonly skin: string; readonly menu: string;
  /** 첫 화면 한 줄 = 어떻게 피하나 */ readonly tip: string;
  readonly idle: readonly [number, number]; readonly tell: readonly [number, number]; readonly look: readonly [number, number]; readonly half: number; readonly fake: number;
  /** 급식 라이벌이 급식실에 닿는 때(초) */ readonly rival: number;
  /** 복도 젖은 바닥 [첫 줄, 줄 수] */ readonly wet: readonly (readonly [number, number])[];
  readonly quiz: readonly Quiz[];
}
export const WEEK: readonly School[] = [
  {
    day: '월', subject: '수학', kind: 'chalk', skin: 'senior_m', menu: '돈가스', tip: '칠판에 쓸 때 움직여!', idle: [4.4, 6.5], tell: [0.8, 1], look: [1.3, 2], half: 48, fake: 0, rival: 11.5, wet: [[16, 2]],
    quiz: [
      { board: '한 바퀴 360도', q: '원 한 바퀴는 몇 도?', a: ['360도', '180도', '100도'] },
      { board: '1다스 12개', q: '연필 1다스는 몇 자루?', a: ['12자루', '10자루', '20자루'] },
      { board: '삼각형 180도', q: '삼각형 세 각을 더하면?', a: ['180도', '360도', '90도'] },
      { board: '0은 짝수', q: '0은 짝수일까, 홀수일까?', a: ['짝수', '홀수', '둘 다 아님'] },
      { board: '하루 1440분', q: '하루는 모두 몇 분?', a: ['1440분', '240분', '2400분'] },
      { board: '주사위 면 6개', q: '주사위의 면은 몇 개?', a: ['6개', '4개', '8개'] },
      { board: '1km = 천 m', q: '1킬로미터는 몇 미터?', a: ['1000미터', '100미터', '10미터'] },
    ],
  },
  {
    day: '화', subject: '음악', kind: 'piano', skin: 'teamlead_f', menu: '떡꼬치', tip: '피아노가 멈추면 돌아본다!', idle: [2.6, 7], tell: [1, 1.2], look: [1.2, 2], half: 48, fake: 0.3, rival: 11, wet: [[20, 2], [10, 2]],
    quiz: [
      { board: '건반 88개', q: '피아노 건반은 보통 몇 개?', a: ['88개', '44개', '100개'] },
      { board: '바이올린 4줄', q: '바이올린 줄은 몇 개?', a: ['4개', '6개', '12개'] },
      { board: '기타는 6줄', q: '통기타 줄은 보통 몇 개?', a: ['6개', '4개', '10개'] },
      { board: '가야금 12줄', q: '전통 가야금은 몇 줄?', a: ['12줄', '6줄', '24줄'] },
      { board: '포르테 = 세게', q: '악보에서 포르테(f)는?', a: ['세게', '여리게', '빠르게'] },
      { board: '오선 = 줄 5개', q: '악보의 오선은 몇 줄?', a: ['5줄', '4줄', '7줄'] },
      { board: '실로폰=타악기', q: '실로폰은 어떤 악기?', a: ['타악기', '관악기', '현악기'] },
    ],
  },
  {
    day: '수', subject: '과학', kind: 'dark', skin: 'hr_m', menu: '피자', tip: '손전등 불빛을 피해라!', idle: [2.6, 4], tell: [0.8, 1], look: [2, 2.8], half: 17, fake: 0, rival: 10.5, wet: [[21, 2], [15, 2], [9, 2]],
    quiz: [
      { board: '문어 심장 3개', q: '문어 심장은 몇 개?', a: ['3개', '1개', '2개'] },
      { board: '기린 목뼈 7개', q: '기린 목뼈는 몇 개?', a: ['7개', '17개', '70개'] },
      { board: '큰 행성 = 목성', q: '태양계에서 제일 큰 행성은?', a: ['목성', '토성', '지구'] },
      { board: '거미 다리 8개', q: '거미 다리는 몇 개?', a: ['8개', '6개', '10개'] },
      { board: '해마 = 물고기', q: '해마는 무엇일까?', a: ['물고기', '말', '새우'] },
      { board: '고래 = 포유류', q: '고래는 어떤 동물?', a: ['포유류', '어류', '파충류'] },
      { board: '뜨거운 금성', q: '제일 뜨거운 행성은?', a: ['금성', '수성', '화성'] },
      { board: '달 = 위성', q: '달은 지구의 무엇?', a: ['위성', '행성', '항성'] },
    ],
  },
];

/** 틀리면 나오는 넌센스 */
export const FUN: readonly Quiz[] = [
  { q: '왕이 넘어지면?', a: ['킹콩', '왕꽈당', '왕눈이'] },
  { q: '세상에서 제일 뜨거운 과일은?', a: ['천도복숭아', '불사과', '태양귤'] },
  { q: '오리가 얼면?', a: ['언덕', '얼음땡', '빙수'] },
  { q: '바나나가 웃으면?', a: ['바나나킥', '바나나우유', '하하나나'] },
  { q: '딸기가 직장을 잃으면?', a: ['딸기시럽', '딸기잼', '딸기청'] },
  { q: '신발이 화나면?', a: ['신발끈', '신발장', '운동화'] },
  { q: '물고기의 반대말은?', a: ['불고기', '땅고기', '하늘고기'] },
  { q: '도둑이 훔친 돈은?', a: ['슬그머니', '용돈', '세뱃돈'] },
  { q: '아몬드가 죽으면?', a: ['다이아몬드', '호두', '땅콩'] },
  { q: '전화기로 세운 건물은?', a: ['콜로세움', '63빌딩', '첨성대'] },
  { q: '반성문을 영어로 하면?', a: ['글로벌', '쏘리북', '노노트'] },
  { q: '가장 가난한 왕은?', a: ['최저임금', '세종대왕', '사자'] },
  { q: '칼이 정색하면?', a: ['검정색', '은색', '칼라'] },
  { q: '자동차를 톡 치면?', a: ['카톡', '빵빵', '펑크'] },
];

/** 이 기기에만 남는 기록. 저장을 못 쓰는 곳에서는 켜 둔 동안만 기억 */
const mem = new Map<string, number>();
export const rec = {
  get(k: string): number { try { const v = localStorage.getItem(`school.${k}`); if (v !== null) return Number(v) || 0; } catch { /* 저장 불가 */ } return mem.get(k) ?? 0; },
  set(k: string, v: number): void { mem.set(k, v); try { localStorage.setItem(`school.${k}`, String(v)); } catch { /* 저장 불가 */ } },
};

/** 지금 고른 요일(0~2)과 이번 판의 칠판 문제 */
export const today = {
  stage: Math.min(WEEK.length - 1, rec.get('day')), quiz: WEEK[0]!.quiz[0]!,
  get w(): School { return WEEK[this.stage]!; },
  get menu(): string { return this.w.menu; },
  /** 열린 마지막 요일 */
  get open(): number { return Math.min(WEEK.length - 1, rec.get('open')); },
  pick(i: number): void { this.stage = i; rec.set('day', i); },
};
/** 판마다 칠판 문제를 새로(직전 판과 겹치지 않게, 표시용 무작위) */
export function rollToday(): void {
  const l = today.w.quiz.filter((x) => x !== today.quiz);
  today.quiz = l[Math.floor(Math.random() * l.length)]!;
}
