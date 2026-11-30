// Copyright (C) 2026 yutoo77
// SPDX-License-Identifier: AGPL-3.0-only

import { useId, useRef, useState } from "react";
import type { Ref } from "react";
import { DEFAULT_RETRIEVAL_MODE } from "./api";
import { Icon, IconButton, Popover } from "./controls";
import { locationText, retrievalModeLabels, sourceIcon } from "./presentation";
import type { Answer, Health, RetrievalMode, Source } from "./types";

function SourceDetail({ source, onOpen }: { source: Source; onOpen: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const snippetId = useId();
  const isLong = source.snippet.length > 160 || source.snippet.split(/\r?\n/).length > 4;
  const location = locationText(source);
  return <article className="source-card">
    <div className="source-card-head">
      <div><h3>{source.document_name}</h3>{location && <p className="source-location">{location}</p>}</div>
      <IconButton icon="open" tooltip="元資料を開く" onClick={onOpen} />
    </div>
    {source.retrieval_origin === "visual" && <p className="source-grounding">画像で検索・登録済みの本文を使用</p>}
    <blockquote id={snippetId} className={isLong && !expanded ? "is-clamped" : undefined}>{source.snippet}</blockquote>
    {isLong && <button className="inline-button source-expand" type="button" aria-expanded={expanded} aria-controls={snippetId} onClick={() => setExpanded(!expanded)}>{expanded ? "閉じる" : "全文を見る"}</button>}
  </article>;
}

type QuestionWorkspaceProps = {
  question: string;
  answer: Answer | null;
  pending: boolean;
  blocked: boolean;
  loading: boolean;
  empty: { title: string; description: string; action: string; onAction: () => void } | null;
  indexWarning: boolean;
  error: string | null;
  onDismissError: () => void;
  modes: RetrievalMode[];
  mode: RetrievalMode;
  visualState?: Health["visual_retrieval"];
  onMode: (mode: RetrievalMode) => void;
  onQuestion: (value: string) => void;
  onRevise: () => void;
  onAsk: () => void;
  activeSource: string | null;
  onSource: (sourceId: string | null) => void;
  onOpenOriginal: (source: Source) => void;
  resultRef: Ref<HTMLElement>;
};

export default function QuestionWorkspace({
  question, answer, pending, blocked, loading, empty, indexWarning, error, onDismissError,
  modes, mode, visualState, onMode, onQuestion, onRevise, onAsk, activeSource, onSource, onOpenOriginal, resultRef,
}: QuestionWorkspaceProps) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const sourceDetail = useId();
  const composerValue = answer || pending ? "" : question;
  const canSend = Boolean(composerValue.trim()) && !blocked;
  const selected = answer?.sources.find((source) => source.chunk_id === activeSource);
  const candidate = answer?.status === "needs_clarification";
  const held = answer?.status === "held";
  const resultTitle = held ? "登録資料からは確認できません" : candidate ? "対象を確認してください" : "回答案";
  const resultText = answer?.answer.trim() || (held ? "" : "回答を表示できませんでした。");
  const paragraphs = resultText && resultText !== resultTitle + "。" ? resultText.split(/\r?\n(?:[^\S\r\n]*\r?\n)+/) : [];

  return <div className={`page-content ask-page ${answer || pending ? "has-result" : "ask-start"}`}>
    <h1 className="visually-hidden">質問する</h1>
    {loading ? <div className="empty-state" role="status">資料を確認しています…</div> : empty ? <div className="empty-state ask-empty">
      <strong>{empty.title}</strong><p>{empty.description}</p>
      <button className="button button-primary" type="button" onClick={empty.onAction}>{empty.action}</button>
    </div> : <>
      {indexWarning && <p className="warning-note ask-index-warning">一部の資料は検索情報の更新が必要です。</p>}
      {(answer || pending) && <div className="asked-question">
        <p>{question}</p>
        {answer && <IconButton icon="edit" tooltip="前の質問を編集" onClick={() => {
          onRevise();
          requestAnimationFrame(() => editor.current?.focus());
        }} />}
      </div>}
      {pending && <p className="question-progress" role="status"><span aria-hidden="true" />資料を確認して回答を作成しています…</p>}
      {answer && <section className="answer-section" id="answer-result" ref={resultRef} tabIndex={-1} aria-label={resultTitle}>
        <h2>{resultTitle}</h2>
        <div className={`answer-card ${held ? "held" : candidate ? "clarification" : ""}`}>
          {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          {held && <p className="held-guidance">質問を言い換えるか、関連する資料を確認・登録してください。</p>}
        </div>
        {answer.sources.length > 0 && <section className="answer-sources" aria-label={candidate ? "候補資料" : "根拠"}>
          <h3>{candidate ? "候補資料" : "根拠"} <span>{answer.sources.length}件</span></h3>
          <ul className="source-chips">
            {answer.sources.map((source) => <li key={source.chunk_id}><button className="source-chip" type="button"
              aria-expanded={activeSource === source.chunk_id} aria-controls={sourceDetail}
              onClick={() => onSource(activeSource === source.chunk_id ? null : source.chunk_id)}>
              <Icon name={sourceIcon(source.kind)} /><span>{source.document_name}</span>
              {source.page_number != null && <small>p.{source.page_number}</small>}
            </button></li>)}
          </ul>
          <div id={sourceDetail} hidden={!selected}>{selected && <SourceDetail key={selected.chunk_id} source={selected} onOpen={() => onOpenOriginal(selected)} />}</div>
        </section>}
        {Boolean(answer.retrieval_trace?.length) && <details className="retrieval-trace">
          <summary>検索の記録</summary>
          <ol>{answer.retrieval_trace?.map((entry, index) => <li key={`${entry.action}-${index}`}>
            <strong>{entry.action}</strong>
            {entry.mode && <span>{Object.hasOwn(retrievalModeLabels, entry.mode) ? retrievalModeLabels[entry.mode as RetrievalMode] : entry.mode}</span>}
            {entry.candidate_count != null && <span>候補 {entry.candidate_count}件</span>}
            {entry.elapsed_ms != null && <span>{Math.round(entry.elapsed_ms)} ms</span>}
            {entry.reason && <p>{entry.reason}</p>}
          </li>)}</ol>
        </details>}
      </section>}
      {error && <div className="ask-error" role="alert"><span>{error}</span><IconButton icon="close" tooltip="エラーを閉じる" onClick={onDismissError} /></div>}
      <form className={`question-panel ${answer ? "has-answer" : ""}`} aria-label="質問を入力" onSubmit={(event) => { event.preventDefault(); if (canSend) onAsk(); }}>
        <label className="visually-hidden" htmlFor="question">質問</label>
        <textarea id="question" ref={editor} rows={answer ? 1 : 2} placeholder={answer ? "次の質問を入力" : "例：この展示の体験時間は何分ですか？"}
          value={composerValue} maxLength={1500} disabled={pending}
          onChange={(event) => onQuestion(event.target.value)}
          onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !event.nativeEvent.isComposing && canSend) { event.preventDefault(); onAsk(); } }} />
        <div className="question-footer">
          <Popover icon="settings" label="検索方法" className={`retrieval-options ${mode !== DEFAULT_RETRIEVAL_MODE ? "mode-changed" : ""}`}>
            {() => <div className="retrieval-options-content">
              <label htmlFor="retrieval-mode">検索方法</label>
              <select id="retrieval-mode" value={mode} disabled={pending} onChange={(event) => onMode(event.target.value as RetrievalMode)}>
                {modes.map((item) => <option key={item} value={item}>{retrievalModeLabels[item]}</option>)}
              </select>
              {visualState === "needs_reindex" && <p>画像検索を使うには、登録済み画像・PDFの検索情報を更新してください。</p>}
              {visualState === "setup_failed" && <p>画像検索モデルを読み込めませんでした。文字による検索は利用できます。</p>}
            </div>}
          </Popover>
          <IconButton icon="send" type="submit" tooltip="資料から調べる" className="send-button" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={!canSend} />
        </div>
      </form>
    </>}
  </div>;
}
