# 09. 엔진 연결 방법

앱은 서버 없이 브라우저가 고른 엔진 주소로 직접 호출한다. **엔진 설정**에서 엔진을 고르고 "연결 확인"이 통과해야 질문을 보낼 수 있다. 설계는 `03-architecture.md` 5장(엔진 어댑터)과 10장(임베딩 모델 로딩), 지원 환경은 `01-prd.md` 13장을 본다.

## 1. 공통

- 생성 모델명은 대화용 모델이어야 한다. 임베딩 전용 모델을 생성 모델로 고르면 엔진이 400을 돌려주고, 앱은 "대화용 모델을 고르세요"라고 안내하며 전송을 막는다.
- **임베딩은 어느 엔진을 고르든 브라우저가 계산한다.** 임베딩용 엔진 주소·키는 필요 없다(D13).
- 접속 키는 이 탭의 메모리에만 두고 저장소·번들·브라우저 저장소에 남기지 않는다(`04-security.md`).
- **온도·추론 옵션은 세 엔진 모두** 설정 화면에서 고른다. 기본은 온도 0.3, 추론 끄기다. 칸을 비우거나 "서버 기본"을 고르면 그 옵션을 보내지 않는다. 엔진이 옵션 때문에 400을 돌려주면 옵션 없이 한 번 다시 보내고 "옵션을 받지 않아 기본값으로 답했어요."라고 알린다(#68, #87).
- 엔진 종류를 바꾸면, 주소가 비었거나 이전 엔진의 기본값 그대로일 때만 새 엔진의 기본 주소·모델로 바꾼다. 직접 넣은 값은 그대로 둔다.
- 연결이 안 되면 안내 배너와 "다시 시도", "엔진 설정", "연결 방법 보기"가 보인다. 모델 없음(404), 키 오류(401·403), 임베딩 전용 모델 선택(400)은 각 원인 메시지만 보인다.

| 엔진 | 주소 | 접속 키 | 상태 (2026-12-11) |
| --- | --- | --- | --- |
| Ollama (내 컴퓨터) | `http://localhost:11434` | 보통 필요 없음 | 구현. 온도·추론 옵션 #87 |
| vLLM (ngrok) | ngrok 주소 | 서버 설정에 따라 선택 | 구현. Pages에서 연결과 숏 3문항 확인 |
| Gemini API | `https://generativelanguage.googleapis.com` | **필요** (사용자가 화면에 입력) | 구현(#87). 실제 키로 하는 화면 확인은 사람이 한다 |

## 2. Ollama (로컬)

1. Ollama를 설치하고 대화용 모델을 받는다. 예: `ollama pull qwen3.5:2b`. 설정의 "생성 모델" 이름과 같아야 한다.
2. 브라우저가 Ollama를 직접 부르므로 `OLLAMA_ORIGINS`에 **지금 열린 페이지의 주소**를 넣고 Ollama를 다시 시작한다. 와일드카드(`*`)가 아니라 정확한 주소를 쓴다. 배포 페이지는 `https://eple-lab.github.io`, 개발 서버는 `http://localhost:5173`이다.
   - Windows(PowerShell): `setx OLLAMA_ORIGINS "<주소>"` 후 작업 표시줄에서 Ollama를 종료하고 다시 실행한다(새 프로세스에만 적용).
   - macOS: `launchctl setenv OLLAMA_ORIGINS "<주소>"` 후 메뉴 막대의 Ollama 앱을 종료하고 다시 실행한다.
   - Linux: `sudo systemctl edit ollama.service`의 `[Service]` 아래에 `Environment="OLLAMA_ORIGINS=<주소>"`를 추가하고 `sudo systemctl restart ollama`.
3. 앱은 연결에 실패하면 "연결 방법" 팝업에 위 명령을 OS 탭(Windows·macOS·Linux)과 복사 버튼으로 보여 준다. 처음 열리는 탭은 판별한 OS다.
4. 옵션은 `/api/chat` 요청에 `think`(추론 켜기·끄기)와 `options.temperature`로 보낸다(#87). 추론을 지원하지 않는 모델이나 옛 Ollama가 400을 돌려주면 옵션 없이 다시 보낸다. 임베딩 전용 모델의 400은 다시 보내지 않고 그 안내를 낸다. 2026-12-11 로컬 Ollama 0.40.19 + `qwen3.5:2b`(추론 지원)에 같은 모양으로 직접 보내 보니(앱 화면이 아닌 curl, 비스트리밍) `think:false`는 thinking 없이 20토큰으로 답했고(15.2초, 모델 로딩 포함), `think:true`는 120초 안에 끝나지 않았다. 앱 화면에서의 확인은 `[확인 필요]`.
5. 브라우저는 Chrome·Edge를 권장한다. "로컬 네트워크" 접근 권한을 물으면 허용한다. HTTPS 배포 페이지에서 `http://localhost` 호출이 막히는 환경이 있는지는 `[확인 필요]`다(`01-prd.md` 13장).

## 3. vLLM (ngrok)

- vLLM의 OpenAI 호환 `/v1/chat/completions`를 스트리밍으로 부른다. 대화 전용이고 임베딩은 브라우저가 한다.
- 서버는 Colab 노트북(vLLM + ngrok)으로 띄운다. 브라우저에서 ngrok 주소를 부를 때 `ngrok-skip-browser-warning: 1` 헤더를 붙인다.
- 접속 키가 있으면 Bearer로 보낸다. 401·403이면 키 확인 안내가 뜬다. http 주소에 키를 넣으면 경고한다.
- 설정 화면에서 답변 온도(기본 0.3)와 추론(thinking) 끄기(기본)를 고를 수 있다. 엔진이 추론 옵션을 거절하면(400) 옵션 없이 한 번 다시 시도하고 알린다(#68).
- 시험에 쓴 모델: `cyankiwi/Qwen3.5-4B-AWQ-4bit`(평가 결과는 `07-wrap-up.md` 3절).
- **접속 키와 ngrok 주소는 저장소·문서·이슈에 적지 않는다.** Colab 노트북은 출력을 지운 뒤에만 커밋한다.

## 4. Gemini API

1. [Google AI Studio](https://aistudio.google.com/)에서 API 키를 만든다.
2. 엔진 설정에서 "Gemini API"를 고르면 주소가 `https://generativelanguage.googleapis.com`, 모델이 `gemini-flash-latest`(최신 Flash 별칭)로 채워진다. 다른 모델은 이름을 직접 넣는다(예: `gemini-2.5-flash`, 앞의 `models/`는 있어도 된다).
3. "접속 키"에 API 키를 넣고 "연결 확인"을 누른다. 앱은 `GET /v1beta/models/{모델}`로 키와 모델을 확인한다. 키가 없으면 요청하지 않고 키가 필요하다고 안내한다.

- 답변은 `POST /v1beta/models/{모델}:streamGenerateContent?alt=sse`로 스트리밍한다. 시스템 지시는 `systemInstruction`, 온도·추론은 `generationConfig`(추론 끄기 `thinkingBudget: 0`, 켜기 `-1`)로 보낸다. 추론 조각(`thought`)은 화면에 내보내지 않는다.
- **키는 주소(쿼리)에 넣지 않고 `x-goog-api-key` 헤더로만 보낸다.** 키는 이 탭의 메모리에만 있고 저장되지 않는다. 저장소·코드·번들·이슈에 적지 않는다.
- 오류 안내: 잘못된 키(400 `API_KEY_INVALID`·401·403)는 키 확인, 404는 모델 없음, 429는 요청 한도 초과, 대화를 못 하는 모델(`generateContent` 미지원)은 대화용 모델을 고르라는 안내.
- 모델이 추론 끄기를 받지 않으면(예: 추론을 끌 수 없는 모델) 400 뒤 옵션 없이 다시 보낸다. 무료 키는 분당 요청 한도가 있어 47문항 평가처럼 연달아 부르면 429가 날 수 있다 `[확인 필요]`.
- 서재 자료 일부(질문과 검색된 요약)가 Google로 전송된다. 개인정보를 질문에 넣지 않도록 안내하는 것은 다른 엔진과 같다.

## 5. 브라우저 임베딩 모델 (모든 엔진 공통)

- 모델 `onnx-community/embeddinggemma-300m-ONNX`, 768차원. Transformers.js 토크나이저와 ONNX Runtime WASM으로 브라우저가 질문을 임베딩한다.
- **첫 질문 때 약 200MB를 내려받고**, 이후에는 브라우저 캐시를 쓴다. 다운로드 진행률을 보여 준다.
- 모델을 받지 못하거나 실행이 실패하면 **BM25만 쓰는 안전 모드**로 동작하고 배너로 알린다. 안전 모드의 거절 기준은 BM25 점수 4.95다(D16).
- 문서 벡터는 같은 모델·같은 방식으로 미리 계산해 `public/data/vectorstore.json`에 둔다(`scripts/build-vectorstore.mjs`). 벡터 파일이 없으면 안전 모드다.
