# 09. 엔진 연결 방법

앱은 서버 없이 브라우저가 고른 엔진 주소로 직접 호출한다. **엔진 설정**에서 엔진을 고르고 "연결 확인"이 통과해야 질문을 보낼 수 있다. 설계는 `03-architecture.md` 5장(엔진 어댑터)과 10장(임베딩 모델 로딩), 지원 환경은 `01-prd.md` 13장을 본다.

## 1. 공통

- 생성 모델명은 대화용 모델이어야 한다. 임베딩 전용 모델을 생성 모델로 고르면 엔진이 400을 돌려주고, 앱은 "대화용 모델을 고르세요"라고 안내하며 전송을 막는다.
- **임베딩은 어느 엔진을 고르든 브라우저가 계산한다.** 임베딩용 엔진 주소·키는 필요 없다(D13).
- 접속 키는 이 탭의 메모리에만 두고 저장소·번들·브라우저 저장소에 남기지 않는다(`04-security.md`).
- 연결이 안 되면 안내 배너와 "다시 시도", "엔진 설정", "연결 방법 보기"가 보인다. 모델 없음(404), 키 오류(401·403), 임베딩 전용 모델 선택(400)은 각 원인 메시지만 보인다.

| 엔진 | 주소 | 접속 키 | 상태 (2026-12-11) |
| --- | --- | --- | --- |
| Ollama (내 컴퓨터) | `http://localhost:11434` | 보통 필요 없음 | 구현 |
| vLLM (ngrok) | ngrok 주소 | 서버 설정에 따라 선택 | 구현. Pages에서 연결과 숏 3문항 확인 |
| Gemini API | - | 사용자가 화면에 입력 | **예정** (설계 단계) |

## 2. Ollama (로컬)

1. Ollama를 설치하고 대화용 모델을 받는다. 예: `ollama pull llama3.2`. 설정의 "생성 모델" 이름과 같아야 한다.
2. 브라우저가 Ollama를 직접 부르므로 `OLLAMA_ORIGINS`에 **지금 열린 페이지의 주소**를 넣고 Ollama를 다시 시작한다. 와일드카드(`*`)가 아니라 정확한 주소를 쓴다. 배포 페이지는 `https://eple-lab.github.io`, 개발 서버는 `http://localhost:5173`이다.
   - Windows(PowerShell): `setx OLLAMA_ORIGINS "<주소>"` 후 작업 표시줄에서 Ollama를 종료하고 다시 실행한다(새 프로세스에만 적용).
   - macOS: `launchctl setenv OLLAMA_ORIGINS "<주소>"` 후 메뉴 막대의 Ollama 앱을 종료하고 다시 실행한다.
   - Linux: `sudo systemctl edit ollama.service`의 `[Service]` 아래에 `Environment="OLLAMA_ORIGINS=<주소>"`를 추가하고 `sudo systemctl restart ollama`.
3. 앱은 연결에 실패하면 "연결 방법" 팝업에 위 명령을 OS 탭(Windows·macOS·Linux)과 복사 버튼으로 보여 준다. 처음 열리는 탭은 판별한 OS다.
4. 브라우저는 Chrome·Edge를 권장한다. "로컬 네트워크" 접근 권한을 물으면 허용한다. HTTPS 배포 페이지에서 `http://localhost` 호출이 막히는 환경이 있는지는 `[확인 필요]`다(`01-prd.md` 13장).

## 3. vLLM (ngrok)

- vLLM의 OpenAI 호환 `/v1/chat/completions`를 스트리밍으로 부른다. 대화 전용이고 임베딩은 브라우저가 한다.
- 서버는 Colab 노트북(vLLM + ngrok)으로 띄운다. 브라우저에서 ngrok 주소를 부를 때 `ngrok-skip-browser-warning: 1` 헤더를 붙인다.
- 접속 키가 있으면 Bearer로 보낸다. 401·403이면 키 확인 안내가 뜬다. http 주소에 키를 넣으면 경고한다.
- 설정 화면에서 답변 온도(기본 0.3)와 추론(thinking) 끄기(기본)를 고를 수 있다. 엔진이 추론 옵션을 거절하면(400) 옵션 없이 한 번 다시 시도하고 알린다(#68).
- 시험에 쓴 모델: `cyankiwi/Qwen3.5-4B-AWQ-4bit`(평가 결과는 `07-wrap-up.md` 3절).
- **접속 키와 ngrok 주소는 저장소·문서·이슈에 적지 않는다.** Colab 노트북은 출력을 지운 뒤에만 커밋한다.

## 4. Gemini API (예정)

- 사용자가 화면에 API 키를 입력하는 방식으로 설계했다. 키는 저장소·코드·번들에 넣지 않는다. 앱의 엔진 목록에는 "준비 중"으로 보인다.

## 5. 브라우저 임베딩 모델 (모든 엔진 공통)

- 모델 `onnx-community/embeddinggemma-300m-ONNX`, 768차원. Transformers.js 토크나이저와 ONNX Runtime WASM으로 브라우저가 질문을 임베딩한다.
- **첫 질문 때 약 200MB를 내려받고**, 이후에는 브라우저 캐시를 쓴다. 다운로드 진행률을 보여 준다.
- 모델을 받지 못하거나 실행이 실패하면 **BM25만 쓰는 안전 모드**로 동작하고 배너로 알린다. 안전 모드의 거절 기준은 BM25 점수 4.95다(D16).
- 문서 벡터는 같은 모델·같은 방식으로 미리 계산해 `public/data/vectorstore.json`에 둔다(`scripts/build-vectorstore.mjs`). 벡터 파일이 없으면 안전 모드다.
