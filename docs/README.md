# 문서 안내

책논서재의 기획·설계·결정·평가 문서입니다. 처음이면 01 → 03 순서로 읽고, 엔진을 연결하려면 09를 보세요.

| 문서 | 내용 |
| --- | --- |
| [01-prd.md](01-prd.md) | 문제 정의, 타겟 유저, 기능(F-01~F-11)과 구현 상태, 하지 않는 것, 근거 자료 계획, 청크 스키마, 화면 구성, 예외 상황, 완성 기준, 평가 계획 |
| [02-decisions.md](02-decisions.md) | 확정 결정 기록(D1~D22), 미정 항목, 가정, 시험 기록 |
| [03-architecture.md](03-architecture.md) | 전체 구조와 코드 구성(폴더), 요청 흐름, 하이브리드 검색, 거절 설계, 프롬프트 조립, 엔진 어댑터, 데이터 형식, 배포, 판정 |
| [04-security.md](04-security.md) | 공개 저장소 보안 기준, 키 관리, 인젝션 방어, 커밋 전 점검, 테스트 항목 |
| [05-work-plan.md](05-work-plan.md) | 작업 순서, 역할, 이슈 형식과 목록 |
| [06-acceptance.md](06-acceptance.md) | 수용 기준 체크리스트(기능별 확인 항목과 확인 방법) |
| [07-wrap-up.md](07-wrap-up.md) | 마무리 기록: 이슈별 처리 근거, 최종 평가 결과(47문항), 남은 한계, Pages 확인 |
| [08-judge-comparison.md](08-judge-comparison.md) | 판정기 옛/새 비교: 바꾼 이유, 프롬프트·계산 차이, 전후 수치 |
| [09-engine-setup.md](09-engine-setup.md) | 엔진 연결 방법: Ollama(OLLAMA_ORIGINS), vLLM(ngrok), 브라우저 임베딩 모델 |

## 그 밖의 자료

| 경로 | 내용 |
| --- | --- |
| [ui-mockup-2.html](ui-mockup-2.html) | 화면 디자인 시안 2(진청+민트). 앱 화면의 기준 |
| [evidence/](evidence/) | 평가 원본 결과 JSON(2026-12-04, vLLM). 요약은 07 3절 |
| [images/](images/) | 문서에 넣은 캡처 |
| [images/test-2026-12-04/](images/test-2026-12-04/) | 2026-12-04 vLLM 화면 시험 캡처 6장(첫 화면, 추천·근거 접힘/펼침, 인사, 위기 표현, 범위 밖 거절). 루트 README "화면"에 씀 |
| [assets/](assets/) | 버그 재현 캡처(bug-captures/) |
