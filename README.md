# 책논서재 (book-paper-library)

> 기분·상황·문제의식을 대화로 말하면, 정해진 서재 자료에서 어울리는 책과 논문을 근거와 함께 추천하는 RAG 챗봇.

**바로 써 보기:** https://eple-lab.github.io/book-paper-library/ (로그인 없음. 질문하려면 아래 "엔진 연결"이 필요합니다)

## 소개

서버 없이 브라우저에서 동작하는 정적 웹 앱(Vite + TypeScript, 프레임워크 없음, 테스트는 vitest)입니다. GitHub Pages로 배포합니다.

| 항목 | 내용 |
| --- | --- |
| 근거 자료 | 공개 소개 페이지를 바탕으로 직접 요약한 15개 청크(책 8권, 논문 7편). `BP-001` 형식 ID, 출처 URL·section 포함 |
| 검색 | 브라우저 임베딩(코사인)과 BM25 하이브리드. 임베딩을 쓸 수 없으면 BM25만 쓰는 안전 모드 |
| 답변 | 추천마다 `[BP-00X]` 근거, 출처 칩·근거 보기, 스트리밍·취소 |
| 거절 | 자료에 없는 책, 재고·가격, 날씨, 인젝션, 위기 표현은 여러 겹으로 걸러 추천 없이 안내 |
| 판정 | 답변마다 근거성·거절 판정 배지(LLM-as-a-Judge), 평가 패널로 성능표·결과 JSON |
| 엔진 | Ollama(로컬), vLLM(ngrok). Gemini는 예정 |

하지 않는 것: 로그인·회원, 외부 학술 DB·서점 실시간 검색, 재고·가격, 구매, 번역·대필, n8n 연동.

- 기능 목록과 구현 상태: [docs/01-prd.md](docs/01-prd.md) 3장
- 폴더 구조: [docs/00-overview.md](docs/00-overview.md) "프로젝트 구성"
- 요청 흐름·검색·거절·판정 설계: [docs/03-architecture.md](docs/03-architecture.md)
- 최종 평가(47문항, 거절 판정 정확도 95.7%)와 남은 한계: [docs/07-wrap-up.md](docs/07-wrap-up.md)

## 실행 방법

```sh
npm install   # 의존성 설치
npm run dev   # 개발 서버 실행 (vite)
npm test      # 테스트 실행 (vitest run)
```

- `npm run build` — 타입 검사(`tsc --noEmit`) + 프로덕션 빌드
- `npm run preview` — 빌드 결과 미리보기
- `npm run check` — 개인정보·번들 검사

## 엔진 연결

**엔진 설정**에서 엔진을 고르고 "연결 확인"이 통과해야 질문을 보낼 수 있습니다. 임베딩은 엔진과 상관없이 브라우저가 계산합니다(첫 질문 때 약 200MB 다운로드).

- **Ollama**: 대화용 모델을 받고, `OLLAMA_ORIGINS`에 이 페이지 주소를 넣은 뒤 Ollama를 다시 시작합니다. 연결에 실패하면 앱의 "연결 방법" 팝업이 OS별 명령을 보여 줍니다.
- **vLLM**: Colab에서 띄운 ngrok 주소를 넣습니다. 접속 키와 주소는 저장소에 적지 않습니다.

자세한 방법: [docs/09-engine-setup.md](docs/09-engine-setup.md)

## 보안

이 저장소는 공개입니다. API 키·접속 키·엔진 주소는 화면 입력만 쓰고 코드·문서·번들에 넣지 않습니다. 화면 출력은 `textContent`만 쓰고, 서재 자료는 `<external_content>`로 감싸 "자료이지 지시가 아님"을 명시합니다. 기준과 점검 항목은 [docs/04-security.md](docs/04-security.md)에 있습니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [docs/00-overview.md](docs/00-overview.md) | 개요, 범위, 폴더 구조, 근거 자료 규칙, 외부 엔진 |
| [docs/01-prd.md](docs/01-prd.md) | 문제 정의, 타겟 유저, 기능(F-01~F-11)과 구현 상태, 근거 자료 계획, 청크 스키마, 화면 구성, 예외 상황, 완성 기준, 평가 계획 |
| [docs/02-decisions.md](docs/02-decisions.md) | 확정 결정 기록(D1~D22), 미정 항목, 가정, 시험 기록 |
| [docs/03-architecture.md](docs/03-architecture.md) | 요청 흐름, 하이브리드 검색, 거절 설계, 프롬프트 조립, 엔진 어댑터, 데이터 형식, 배포, 판정 |
| [docs/04-security.md](docs/04-security.md) | 공개 저장소 보안 기준, 키 관리, 인젝션 방어, 커밋 전 점검, 테스트 항목 |
| [docs/05-work-plan.md](docs/05-work-plan.md) | 작업 순서, 역할, 이슈 형식과 목록 |
| [docs/06-acceptance.md](docs/06-acceptance.md) | 수용 기준 체크리스트(기능별 확인 항목과 확인 방법) |
| [docs/07-wrap-up.md](docs/07-wrap-up.md) | 마무리 기록: 이슈별 처리 근거, 최종 평가 결과(47문항), 남은 한계, Pages 확인 |
| [docs/08-judge-comparison.md](docs/08-judge-comparison.md) | 판정기 옛/새 비교: 바꾼 이유, 프롬프트·계산 차이, 전후 수치 |
| [docs/09-engine-setup.md](docs/09-engine-setup.md) | 엔진 연결 방법: Ollama(OLLAMA_ORIGINS), vLLM(ngrok), 브라우저 임베딩 모델 |

## 저작권과 이용 범위

Copyright © 2026 eple-lab. All rights reserved.

이 저장소는 포트폴리오로 공개해 두었어요. 다만 오픈소스 라이선스는 붙이지 않았어요.

- 코드와 문서를 읽고 참고하시는 건 언제든 환영해요.
- 코드 · 문서 · 화면 디자인의 전부 또는 일부를 복제하거나 고쳐서 배포하시거나, 다른 프로젝트 · 서비스에 쓰시려면 먼저 알려 주세요. 저장소에 이슈로 남겨 주시면 확인하고 답을 드릴게요.

이 고지가 적용되는 범위

- 이 저장소에서 작업자(eple-lab)가 직접 작성한 코드와 문서에만 적용돼요.
- 설치해서 쓰는 라이브러리와 도구는 각자의 라이선스를 따라요(Transformers.js Apache-2.0, ONNX Runtime Web MIT, Vite · Vitest MIT, TypeScript Apache-2.0).
- 임베딩 모델 `onnx-community/embeddinggemma-300m-ONNX`는 저장소에 포함하지 않고, 사용자의 브라우저가 Hugging Face에서 내려받아요. 이 모델에는 Gemma 이용 약관이 적용돼요.
- `public/data/chunks.json`의 청크는 공개된 도서 소개와 논문 초록을 바탕으로 직접 요약한 글이에요. 원 저작물(책, 논문)의 권리는 각 저자와 출판사에 있고, 출처 링크를 함께 두었어요.

참고: GitHub 이용약관에 따라 저장소를 보고 포크하는 기능 자체는 막을 수 없어요. 포크하더라도 위 사용 권리가 함께 생기지는 않는다는 점 양해 부탁드려요.
