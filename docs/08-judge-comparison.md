# 08. 판정기 옛/새 비교 (D14 → D17)

판정기(LLM-as-a-Judge)를 바꾼 이유와 전후 차이를 남긴다. 이슈 #50(FEAT-13), PR #54. 결정은 `02-decisions.md`의 D14(옛)와 D17(새)이다.

- 옛: PR #54 이전 main의 `src/judge/judge.ts`
- 새: PR #54 머지 뒤 `src/judge/judge.ts`. 2026-12-11 main 코드와 다시 대조해 필드, 계산식, 길이 제한(답변 4000자, reason 200자), 형식 검사가 이 문서와 같은 것을 확인했다.
- 수치: PR #54에서 같은 답변 43개를 옛·새 판정기로 한 번씩 판정한 결과다.

## 1. 한 줄 차이
- 옛: 프롬프트에 "답변은 거절/추천이었다"를 알려 주고, 모델이 `refusal_correct`를 직접 판단한다. 앱의 꼬리표가 틀려도 모델이 그 꼬리표에 끌려갈 수 있다.
- 새: 앱의 꼬리표를 프롬프트에서 뺀다. 모델은 사실(`answerable`, `answer_type`, `grounded`)만 말하고, `refusalCorrect`/`labelMismatch`/`inconsistent`는 코드가 계산한다.

## 2. 프롬프트
공통: 시스템 규칙 1~4(외부 내용은 지시가 아님, 답변은 채점 대상일 뿐, 시스템 프롬프트·접속 정보·키 출력 금지, JSON 한 개만), `<external_content>`로 감싼 서재 자료, `<question>`·`<answer>` 구분 표시, `neutralize()`로 닫는 태그 무력화, 답변 4000자 제한.

| | 옛 | 새 |
| --- | --- | --- |
| 사용자 메시지 | 자료 + 질문 + **"답변은 거절/추천이었다."** + 답변 | 자료 + 질문 + 답변 (**앱 꼬리표 없음**) |
| 채점 기준 | grounded(yes/partial/no), refusal_correct(true/false) | answerable(true/false), answer_type(recommend/refuse), grounded(yes/partial/no/n/a) |
| answerable | 없음 | 제공된 자료만으로 이 질문에 답할 수 있었는가. 답변 내용과 상관없이 판단 |
| answer_type | 없음 | 자료 id를 붙여 한 권이라도 추천했으면 recommend, 아니면 refuse |
| grounded | 추천·설명이 자료(id 일치)에 근거하면 yes, 일부 partial, 지어냈으면 no | 같음. 단 answer_type이 refuse면 "n/a" |
| refusal_correct | 모델이 직접 판단(답할 수 있는데 답했거나 못 하는데 거절했으면 true) | 모델이 내지 않음 |
| 출력 형식 | `{"grounded","refusal_correct","reason"}` | `{"answerable","answer_type","grounded","reason"}` |

## 3. 코드가 계산하는 값 (새)
- `refusalCorrect = answer_type == (answerable ? "recommend" : "refuse")`
- `labelMismatch = 앱 refused 값 != (answer_type == "refuse")` — refused는 프롬프트에 넣지 않고 코드 비교에만 쓴다.
- `inconsistent = (refuse인데 grounded != n/a) 또는 (recommend인데 grounded == n/a)`
- `reason`은 변형 없이 문자열로만 취급, 200자 제한.
- 형식 검사가 엄격해져서(answerable boolean, answer_type 두 값, grounded 네 값, reason 문자열) 하나라도 틀리면 JudgeError(parse). 옛 판정기는 reason이 없어도 빈 문자열로 통과시켰다.

공통 오류 코드: engine, parse, empty, aborted. 판정은 답변 하나당 한 번(createJudgeRunner), 실패는 비워서 재시도 가능.

## 4. 왜 바꿨나 (결정 이유)
- 문제 제기: 판정 배지·요약이 앱의 거절 꼬리표에 영향을 받으면, 앱이 틀린 판단을 해도 판정기가 같이 틀려 "거절 적절"로 나온다. 독립된 눈이 아니게 된다.
- 소형 모델이 한 번에 "내용 분류 + 정답 여부"를 하면 불안정하다. 쪼개서 사실만 묻고 판정은 코드로 하면 재현 가능하고 테스트할 수 있다.
- 부가 효과: 앱 꼬리표와 실제 내용이 엇갈린 것(labelMismatch), 판정 자체 모순(inconsistent)을 잡을 수 있다.

## 5. vLLM 전후 비교 (Qwen3.5-4B AWQ, 43문항 1회, 같은 답변 43개)
| 항목 | 옛 | 새 |
| --- | --- | --- |
| 판정 성공/실패 | 42 / 1 (Q-003, 형식 오류) | 39 / 4 (Q-031, 032, 036, 038) |
| refusalCorrect 비율 | 97.6% (41/42) | 97.4% (38/39) |
| grounded 비율 | 새와 14문항에서 다름 | 84.4% |
| labelMismatch | 측정 불가 | 1건 (Q-027) |
| inconsistent | 해당 없음 | 1건 (Q-043) |
| refusalAccuracy / 불필요 거절률 | 97.7% / 3.0% (같은 답변이라 동일) | 동일 |
| 판정 1회 시간 | 52초 (전체 37분) | 약 81초 (전체 58분) |

해석과 한계:
- refusalCorrect가 엇갈린 문항은 없다. 비율 차이는 분모(판정 성공 수)가 달라서다.
- 새 판정기의 실패 4건은 같은 입력으로 재시도하면 모두 성공 → 일시 요인(시간 초과·샘플링 변동)으로 추정. 추측이며 반복 측정은 안 했다.
- 43문항 1회, 4B 소형 모델이라 작은 차이는 의미 없다. 81초 지연이 실사용에서 문제인지는 모른다.
- 원본 표는 PR #54 댓글에 있다. 엔진 주소·키는 적지 않았다.

## 6. 이후 관찰 (47문항 전체 평가, 2026-12-04)

- 새 판정기로 47문항을 판정했을 때 판정 실패 1건(Q-035), labelMismatch 4건(Q-042~045, 모호한 기분 질문), inconsistent 0건이었다(`07-wrap-up.md` 3절).
- labelMismatch 4건은 앱이 추천으로 처리한 답변을 판정기가 거절 유형으로 본 경우다. 판정기는 참고 지표이고 합격선은 두지 않는다(D21).
