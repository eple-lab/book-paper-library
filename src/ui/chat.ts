import { createAdapter, EngineError } from "../engines";
import type { Chunk } from "../types";
import { storeSafeReason } from "../embedding";
import type { EmbedProgress, QueryEmbedder, Vectorstore } from "../embedding";
import { buildPrompt, retrieve } from "../rag";
import type { Retrieval } from "../rag";
import {
  MODEL_REFUSAL_TAG,
  REFUSAL_CONFIG,
  buildReaskExamples,
  decideInputLayer,
  decideLayer,
  finalizeModelAnswer,
  fixedRefusal,
  visibleText,
} from "../refusal";
import type { LayerDecision } from "../refusal";
import { el } from "./dom";
import type { SettingsPanel } from "./settings";
import { createAnswerIdGenerator } from "../feedback/answer-id";
import { createFeedbackStore } from "../feedback/store";
import { createJudgeRunner } from "../judge/judge";
import { createJudgePanel } from "./judge-panel";
import { createBottomFollower } from "./scroll";
import { renderPickedSources, renderSources } from "./sources";

const JUDGE_TIMEOUT_MS = 90_000;

/** 답변 위의 작은 영문 라벨. 거절 겹에 대응한다(추천은 Answer). */
const LAYER_LABEL = {
  injection: "Blocked",
  crisis: "Take a rest",
  "info-request": "No info",
  "weak-evidence": "No evidence",
  model: "Out of shelf",
} as const;

import { MAX_INPUT, checkQuestion } from "./input";
export { MAX_INPUT };

export interface ChatPanel {
  root: HTMLElement;
  setChunks(c: Chunk[]): void;
  setStore(v: Vectorstore | null): void;
  /** 설정이 바뀌어 전송 가능 여부가 달라졌을 때 호출 */
  refresh(): void;
}

export function formatProgress(p: EmbedProgress): string {
  if (p.phase === "download") {
    if (p.cached) return "임베딩 모델: 캐시에서 불러오는 중";
    const mb = (n: number) => `${Math.round(n / 1048576)}MB`;
    return p.total ? `임베딩 모델 내려받는 중 ${mb(p.loaded ?? 0)} / ${mb(p.total)}` : "임베딩 모델 내려받는 중";
  }
  return p.phase === "load" ? "임베딩 모델 준비 중" : "질문 임베딩 계산 중";
}

export function createChat(
  settings: SettingsPanel,
  onBanner: (text: string | null) => void,
  embedder: QueryEmbedder | null = null,
): ChatPanel {
  let chunks: Chunk[] = [];
  let store: Vectorstore | null = null;
  let busy = false;
  let controller: AbortController | null = null;
  let storage: Storage | null = null;
  try {
    storage = sessionStorage;
  } catch {
    storage = null;
  }
  const feedback = createFeedbackStore(storage);
  // 새로고침해도 이전 기록과 id가 겹치지 않는다(이전 판정·평가가 새 답변에 보이는 문제 방지).
  const nextAnswerId = createAnswerIdGenerator((id) => feedback.get(id) !== undefined);

  const log = el("div", { cls: "log", attrs: { "aria-live": "polite" } });
  const follower = createBottomFollower(log);
  const input = el("textarea", {
    attrs: { id: "question", rows: "3", maxlength: String(MAX_INPUT), placeholder: "기분이나 상황을 말해 보세요. 예: 마음이 지쳤는데 무엇을 읽을까?" },
  });
  const counter = el("small", { cls: "counter", text: `0/${MAX_INPUT}` });
  const sendBtn = el("button", { text: "보내기", attrs: { type: "button", id: "send-btn" } });
  const cancelBtn = el("button", { text: "취소", attrs: { type: "button", id: "cancel-btn", hidden: "" } });
  const hint = el("p", { cls: "hint", attrs: { role: "status" } });

  const updateControls = () => {
    const ready = settings.isReady();
    sendBtn.disabled = busy || !ready;
    input.disabled = busy;
    if (busy) {
      cancelBtn.removeAttribute("hidden");
    } else {
      cancelBtn.setAttribute("hidden", "");
    }
    if (!busy && !ready) hint.textContent = "먼저 엔진 설정에서 '연결 확인'을 눌러 주세요.";
    else if (!busy && hint.textContent?.startsWith("먼저")) hint.textContent = "";
  };

  input.addEventListener("input", () => {
    counter.textContent = `${input.value.length}/${MAX_INPUT}`;
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void submit();
    }
  });
  sendBtn.addEventListener("click", () => void submit());
  cancelBtn.addEventListener("click", () => controller?.abort());

  async function submit(): Promise<void> {
    if (busy) return; // 연타·답변 중 잠금
    if (!settings.isReady()) {
      hint.textContent = "먼저 엔진 설정에서 '연결 확인'을 눌러 주세요.";
      return;
    }
    const checked = checkQuestion(input.value);
    if (!checked.ok) {
      hint.textContent = "질문을 입력해 주세요.";
      input.value = checked.reason === "empty" ? "" : input.value;
      counter.textContent = `${input.value.length}/${MAX_INPUT}`;
      return;
    }
    const question = checked.text;
    hint.textContent = checked.truncated ? `질문이 길어 앞 ${MAX_INPUT}자만 사용했어요.` : "";
    busy = true;
    controller = new AbortController();
    const { signal } = controller;
    input.value = "";
    counter.textContent = `0/${MAX_INPUT}`;
    updateControls();

    log.appendChild(el("div", { cls: "msg user", text: question }));
    const bubble = el("div", { cls: "msg bot" });
    const textNode = document.createTextNode("");
    const body = el("div", { cls: "body" });
    body.appendChild(textNode);
    const label = el("span", { cls: "label", text: "Answer" });
    bubble.append(label, body);
    // 거절이면 왼쪽 선을 주황으로 바꾸고 라벨을 거절 겹에 맞춘다.
    const markRefused = (layer: keyof typeof LAYER_LABEL) => {
      bubble.classList.add("refuse");
      label.textContent = LAYER_LABEL[layer];
    };
    log.appendChild(bubble);
    follower.pin();

    const stage = el("div", { cls: "tag stage" });
    bubble.appendChild(stage);
    // ① 인젝션은 검색(임베딩) 앞에서 판정해 일찍 끝낸다(임베딩·LLM 호출 없음).
    const early = decideInputLayer(question);
    let r: Retrieval | null = null;
    if (!early) {
      let queryVec: number[] | null = null;
      let safeReason = "";
      if (!embedder) safeReason = "임베딩 모듈 없음";
      else if (!store || storeSafeReason(store)) safeReason = storeSafeReason(store); // 첫 화면 배너와 같은 판정
      else {
        stage.textContent = "1/3 임베딩";
        try {
          const v = await embedder.embedQuery(question, (p) => {
            stage.textContent = `1/3 ${formatProgress(p)}`;
          });
          if (signal.aborted) throw new DOMException("aborted", "AbortError");
          if (v.length !== store.dimensions) safeReason = "임베딩 차원 불일치";
          else queryVec = v;
        } catch (e) {
          if (signal.aborted) {
            stage.textContent = "취소됨";
            busy = false;
            controller = null;
            updateControls();
            return;
          }
          safeReason = "임베딩 모델을 쓸 수 없음";
          void e;
        }
      }
      stage.textContent = "2/3 검색";
      r = retrieve(question, chunks, { queryVec, vectors: queryVec ? store!.vectors : null });
      if (r.safeMode) {
        bubble.appendChild(el("div", { cls: "tag safe", text: `안전 모드: 키워드(BM25)만 사용 (${safeReason || "벡터 없음"})` }));
      }
    }

    let completed: { refused: boolean } | null = null;
    try {
      // 거절 겹 ①②③: 위에서부터 적용하고 먼저 걸린 겹에서 멈춘다(LLM 호출 없음). 평가 실행도 같은 함수를 쓴다.
      const decision: LayerDecision =
        early ??
        decideLayer({
          question,
          search: { safeMode: r?.safeMode ?? false, topScore: r?.topScore ?? null },
          lookup: r?.lookup ?? null,
        });
      if (decision.action === "refuse") {
        const out = fixedRefusal(decision);
        markRefused(decision.layer);
        textNode.data = out.text;
        bubble.appendChild(el("div", { cls: "tag", text: out.tag }));
        // ②만 가까운 자료 칩을 보인다(①·③은 없음).
        if (out.showNearbyChips && r && r.hits.length > 0) bubble.appendChild(renderSources(r.hits, r.chunks));
        // ③으로 거절된 기분 질문: 고정 문구 아래에 사람이 고른 "서재지기 추천"을 덧붙인다(검색 결과 칩과 이름표로 구분).
        if (out.mood) {
          const picks = out.mood.bookIds.length > 0 ? renderPickedSources(out.mood.bookIds, chunks) : null;
          const reco = el("div", { cls: "reask mood-reco" }, [el("p", { text: out.mood.note })]);
          if (picks) {
            reco.prepend(el("span", { cls: "sources-label", text: out.mood.label }));
            reco.appendChild(picks);
          }
          bubble.appendChild(reco);
        }
        // ①(인젝션)과 위기 표현은 엔진을 한 번도 부르지 않는다(판정도 하지 않는다).
        completed = decision.layer === "injection" || decision.layer === "crisis" ? null : { refused: true };
      } else if (r) {
        // 생성 중임을 알리는 움직이는 점(CSS). 느린 모델에서도 멈춘 것으로 보이지 않게 한다.
        stage.textContent = "3/3 답변 생성 중";
        stage.appendChild(el("span", { cls: "dots", attrs: { "aria-hidden": "true" } }));
        const built = buildPrompt(question, r.chunks);
        if (built.injectionWarnings.length > 0) {
          bubble.appendChild(
            el("div", { cls: "tag warn", text: "자료에서 지시문처럼 보이는 문장을 발견해 따르지 않았어요." }),
          );
        }
        const { kind, cfg } = settings.get();
        // ④ 첫 줄 지연 검사: 첫 줄이 끝날 때까지 화면에 내보내지 않고 모은다(표식이 보이지 않게).
        let raw = "";
        await createAdapter(kind, cfg).generate(
          {
            prompt: built.user,
            system: built.system,
            signal,
            // 엔진이 옵션(온도·추론)을 받지 않아 옵션 없이 다시 보냈으면 한 줄 알린다.
            onNotice: (msg) => bubble.appendChild(el("div", { cls: "tag", text: msg })),
          },
          (t) => {
            raw += t;
            textNode.data = visibleText(raw);
            follower.update();
          },
        );
        const knownIds = r.chunks.map((c) => c.id);
        if (signal.aborted) {
          // 취소해도 모아 둔 첫 줄은 같은 검사를 거친 뒤 내보낸다.
          textNode.data = visibleText(raw, true);
          bubble.appendChild(el("div", { cls: "tag", text: "취소됨 (부분 답변)" }));
          if (r.hits.length > 0) bubble.appendChild(renderSources(r.hits, r.chunks, textNode.data));
        } else {
          const m = finalizeModelAnswer(raw, knownIds);
          textNode.data = m.text;
          if (m.refused) {
            // 모델이 거절하면 거절을 존중한다(추천으로 바꾸지 않는다). 막다른 답이 되지 않게 칩과 예시를 함께 보인다.
            markRefused("model");
            bubble.appendChild(el("div", { cls: "tag", text: MODEL_REFUSAL_TAG }));
            if (r.hits.length > 0) bubble.appendChild(renderSources(r.hits, r.chunks));
            const examples = buildReaskExamples(r.chunks.slice(0, REFUSAL_CONFIG.maxReaskExamples).map((c) => c.title));
            if (examples.length > 0) {
              bubble.appendChild(
                el("div", { cls: "reask" }, [
                  el("span", { cls: "sources-label", text: "이렇게 다시 물어보세요" }),
                  ...examples.map((t) => el("p", { text: t })),
                ]),
              );
            }
            completed = { refused: true };
          } else {
            bubble.appendChild(renderSources(r.hits, r.chunks, textNode.data));
            completed = { refused: false };
          }
        }
      }
      if (completed && textNode.data.trim().length > 0) {
        // 판정은 답변 표시를 막지 않는다. 같은 엔진으로 한 번 더 호출한다.
        const answerId = nextAnswerId();
        const { kind, cfg } = settings.get();
        const runner = createJudgeRunner(createAdapter(kind, cfg));
        const answer = textNode.data;
        const refused = completed.refused;
        const judgeChunks = r?.chunks ?? [];
        const judgeCtl = new AbortController();
        const timer = setTimeout(() => judgeCtl.abort(), JUDGE_TIMEOUT_MS);
        const panel = createJudgePanel({
          answerId,
          store: feedback,
          runJudge: () =>
            runner.run(answerId, { question, answer, chunks: judgeChunks, refused }, judgeCtl.signal).finally(() => clearTimeout(timer)),
        });
        bubble.appendChild(panel);
      }
    } catch (e) {
      const msg = e instanceof EngineError ? e.message : "답변을 만드는 중 오류가 났어요.";
      bubble.appendChild(el("div", { cls: "tag bad", text: msg }));
      onBanner(msg);
    } finally {
      if (stage.textContent?.includes("/3")) stage.textContent = "";
      busy = false;
      controller = null;
      updateControls();
      if (!input.disabled) input.focus();
    }
  }

  const root = el("section", { cls: "chat" }, [
    log,
    el("div", { cls: "composer" }, [input, el("div", { cls: "actions" }, [counter, cancelBtn, sendBtn])]),
    hint,
  ]);
  updateControls();

  return {
    root,
    setChunks: (c) => {
      chunks = c;
    },
    setStore: (v) => {
      store = v;
    },
    refresh: updateControls,
  };
}
