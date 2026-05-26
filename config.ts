export const CONFIG = {
  // ✏️ 수집할 키워드 목록
  keywords: ["oliveyoung", "올리브영", "韩国护肤"],

  // ✏️ 키워드당 최대 수집 게시물 수
  maxPostsPerKeyword: 50,

  // ✏️ 상세 페이지 수집 여부
  fetchDetail: true,

  // ✏️ Claude API 키 (이미지 상품 분석용 - 없으면 텍스트 분석만)
  // https://console.anthropic.com 에서 발급
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',

  delay: {
    pageLoadMin: 3000,
    pageLoadMax: 8000,
    scrollMin: 1500,
    scrollMax: 4000,
    detailMin: 2000,
    detailMax: 6000,
    keywordBreakMin: 30000,
    keywordBreakMax: 90000,
    longBreakChance: 0.08,
    longBreakMin: 20000,
    longBreakMax: 50000,
  },

  headless: false,
  outputJsonPath: './data/result.json',
  cookiesPath: './cookies.json',

  useGoogleSheets: true,
  credentialsPath: './credentials.json',
  spreadsheetId: '1icNAhwQA-YWaEY1A7ofjryG0n2OIdlShDKWXKejxbZI', // ✅ 이미 설정됨
  sheetName: '샤오홍슈',
};
