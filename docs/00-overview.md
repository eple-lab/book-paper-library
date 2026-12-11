# 책논서재 (book-paper-library) 개요

> 상태: 기획 단계. 아래 내용은 2026-12-03 확정 결정 기준이며, `[결정 필요]`와 `[가정]`은 아직 확정되지 않은 항목이다.

## 한 줄 소개

기분·상황·문제의식을 대화로 말하면, 정해진 서재 자료에서 어울리는 책과 논문을 근거와 함께 추천하는 RAG 챗봇.

## 무엇을 하는가

| 항목 | 내용 |
| --- | --- |
| 입력 | 지금의 기분, 상황, 궁금한 문제의식 (자연어) |
| 근거 자료 | 공개 소개 페이지를 바탕으로 우리 말로 요약한 약 15개 청크 (출처 URL·ID 포함) |
| 검색 | 질문 임베딩 + 코사인 유사도와 BM25 하이브리드 검색 |
| 출력 | 추천 책·논문, 출처 칩, 근거 보기, 판정 배지 |
| 근거가 약할 때 | 답하지 않고 서재 범위를 안내 (거절) |
| 생성 엔진 | 설정 화면에서 선택: 로컬 Ollama, vLLM(ngrok), Gemini API |
| 배포 | GitHub Pages 정적 앱 |
| 성격 | 포트폴리오 프로젝트 (저장소 공개) |

## 하지 않는 것

| 제외 항목 | 이유 |
| --- | --- |
| 로그인, 회원 기능 | 범위 밖 (D1) |
| 외부 학술 DB·서점 실시간 검색, 재고·가격, 구매 | 범위 밖 (D1) |
| 전문 번역·대필 | 범위 밖 (D1) |
| n8n 연동 | 이번 범위 밖, 추후 검토 (D2) |

## 문서 목차

| 문서 | 내용 |
| --- | --- |
| [01-prd.md](01-prd.md) | 문제 정의, 타겟 유저, MVP 기능, 근거 자료 계획, 화면 구성 |
| [02-decisions.md](02-decisions.md) | 확정 결정 기록 (D1~D22), 미정 항목, 가정 |
| [03-architecture.md](03-architecture.md) | 검색·RAG·엔진·판정 구조, 데이터 흐름 |
| [04-security.md](04-security.md) | 공개 저장소 보안 기준, 인젝션 방어, 키 관리 |
| [05-work-plan.md](05-work-plan.md) | 작업 순서, 역할, 이슈 형식과 목록 |
| [07-wrap-up.md](07-wrap-up.md) | 마무리 기록: 이슈별 처리 근거, 최종 평가 결과(47문항), 남은 한계, Pages 확인 |
| [08-judge-comparison.md](08-judge-comparison.md) | 판정기 옛/새 비교: 바꾼 이유, 프롬프트·계산 차이, 전후 수치 |
| [09-engine-setup.md](09-engine-setup.md) | 엔진 연결 방법: Ollama(OLLAMA_ORIGINS), vLLM(ngrok), 브라우저 임베딩 모델 |

## 프로젝트 구성

### 폴더 구조 (2026-12-11 기준)

스택은 Vite + TypeScript 정적 앱(프레임워크 없음, 테스트는 vitest), 서버 없음 (D10 확정). 브라우저가 엔진 주소로 직접 호출한다.

```
book-paper-library/
├── docs/                  # 기획·설계·보안·작업·마무리 문서, 화면 시안, 평가 근거(evidence/)
├── public/data/
│   ├── chunks.json        # 서재 자료 청크 (id, kind, title, url, section, text 등)
│   ├── chunks.sample.json # 청크 파일이 없을 때 쓰는 샘플
│   └── vectorstore.json   # 청크 벡터 (model, dimensions, docPrefix, createdAt, items)
├── src/
│   ├── search/            # BM25(한국어 bigram), 코사인, 하이브리드 검색, 제목·저자 색인
│   ├── rag/               # 프롬프트 조립, external_content 감싸기, KST 시간 컨텍스트, 인젝션 탐지
│   ├── refusal/           # 거절 겹(인젝션·위기·정보 요청·근거 약함·모델), 표식 처리, 고정 문구
│   ├── embedding/         # 브라우저 임베딩 (Transformers.js + ONNX Runtime WASM)
│   ├── engines/           # 엔진 어댑터: Ollama, vLLM (Gemini는 예정)
│   ├── judge/             # LLM-as-a-Judge 판정 (D17)
│   ├── feedback/          # 답변 피드백 저장
│   ├── eval/              # 평가 실행(숏·빠른·전체), 외국 문자 감지
│   ├── ui/                # 첫 화면, 채팅, 출처 칩·근거 보기, 설정, 팝업, 연결 안내, 평가 패널
│   ├── data.ts            # 청크·벡터스토어 로딩 (실패 시 안전 모드)
│   ├── main.ts            # 앱 조립
│   └── types.ts
├── eval/                  # 평가 질문 세트(전체 47·숏 3·제목 색인), 검색·거절 측정 스크립트
├── scripts/               # 벡터스토어 생성, 개인정보·번들 검사
├── .githooks/, .github/   # 커밋 전 검사, CI·Pages 배포, 이슈 양식
└── package.json
```

### 근거 자료 규칙

| 항목 | 규칙 |
| --- | --- |
| 단위 | 사실 단위 청크 |
| 필수 필드 | id, kind, title, url, section, text |
| ID 형식 | `BP-001` 형식 |
| 범위 (초기) | 존재와 시간, 차이와 반복, 마음, 희생양, 물리학 책, 양자물리 책, AGI 관련 책, AI 최신 논문 (D3) |
| 책 제목·URL | `[결정 필요]` (확정 전) |

### 외부 엔진 (설정 화면에서 선택)

| 엔진 | 연결 방식 | 상태 |
| --- | --- | --- |
| Ollama (로컬) | `http://localhost:11434` | 구현. 대화용 모델은 사용자가 설치(예: llama3.2) |
| vLLM (ngrok) | ngrok 주소 + 접속 키(선택) | 구현. 2026-12-11 Pages에서 연결 확인 |
| Gemini API | 사용자가 키 입력 | **예정** (설계 단계) |

임베딩은 브라우저가 `onnx-community/embeddinggemma-300m-ONNX`(768차원)로 계산한다(D13). 모델을 받지 못하면 BM25만으로 동작하는 안전 모드를 둔다. 연결 방법은 [09-engine-setup.md](09-engine-setup.md).
