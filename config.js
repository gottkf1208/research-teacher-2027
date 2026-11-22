// 앱스 스크립트 배포 주소 두 개를 여기에 붙여 넣으세요.
// 비워 두면 사이트가 "미리보기 모드"(예시 데이터)로 열립니다.
window.SITE_CONFIG = {
  API_URL: 'https://snu27-api.dumokquoka.com/',   // Cloudflare 앞단 (안내는 바로 응답, 출석은 여기서 받아 시트로 옮김)
  API_FALLBACK: 'https://script.google.com/macros/s/AKfycbyFz10xZl-ZNEJhCafs6uVA_dZWz7NE_E9RIn8fLzy4NncP9zKA3RyCMNohywviDde7nQ/exec',   // 앞단이 답하지 못할 때 쓰는 공개용 배포 URL (액세스: 모든 사용자)
  ADMIN_URL: 'https://script.google.com/macros/s/AKfycbwjX6b7xPr0hnls-tQhmFlzWcDJbZ7e9whOZCdGyjOyFu89X43u92PSVTkJEWe-yEC4PA/exec?page=admin'  // 운영자용 배포 URL 뒤에 ?page=admin (액세스: 나만)
};
