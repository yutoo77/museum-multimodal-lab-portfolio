// Copyright (C) 2026 yutoo77
// SPDX-License-Identifier: AGPL-3.0-only

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { api, DEFAULT_RETRIEVAL_MODE } from "./api";
import { Icon, IconButton, Popover } from "./controls";
import { documentIcon, kindLabels, locationText, retrievalModeLabels, secondText } from "./presentation";
import QuestionWorkspace from "./QuestionWorkspace";
import type { Answer, ExtractedUnit, Health, Job, MuseumDocument, Page, RetrievalMode, Source } from "./types";
const nav: { id: Page; label: string }[] = [
  { id: "ask", label: "質問する" },
  { id: "documents", label: "保存した資料" },
  { id: "import", label: "資料を取り込む" },
];

const defaultRetrievalModes: RetrievalMode[] = [DEFAULT_RETRIEVAL_MODE, "legacy", "dense", "hybrid"];
const availableRetrievalModes = (health: Health | null): RetrievalMode[] => {
  const advertised = health?.retrieval_modes?.filter((mode) => Object.hasOwn(retrievalModeLabels, mode));
  return advertised?.length ? [...new Set(advertised)] : defaultRetrievalModes;
};

const statusLabels: Record<string, string> = {
  draft: "読み取り前",
  reviewed: "未登録",
  indexed: "登録済み",
  failed: "処理失敗",
  superseded: "旧版",
};

const rereadLabel = "読み取りをやり直す";
const rebuildSearchLabel = "検索用データを作り直す";

const documentStatus = (doc: MuseumDocument): string =>
  doc.original_available === false ? "原本なし" : doc.reindex_required ? "要更新" : doc.status === "draft" && doc.units?.length > 0 ? "確認待ち" : statusLabels[doc.status] ?? doc.status;

const documentStatusClass = (doc: MuseumDocument): string =>
  doc.original_available === false ? "status-failed" : doc.reindex_required ? "status-warning" : `status-${doc.status}`;

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : "処理を完了できませんでした。";

const dateText = (value?: string): string => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
};

const dateTimeText = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short" }).format(date);
};

const fileKind = (doc: MuseumDocument): string => {
  if (doc.mime_type === "application/pdf") return "PDF";
  if (doc.mime_type.startsWith("image/")) return "画像";
  if (doc.mime_type.startsWith("audio/")) return "音声";
  return "資料";
};

const jobStage = (job: Job): string => {
  if (job.phase) return job.phase;
  if (job.status === "pending") return "処理の順番を待っています";
  if (job.status === "failed") return "処理に失敗しました";
  if (job.status === "completed") return job.kind === "extract" ? "読み取りが完了しました" : "知識への登録が完了しました";
  return job.kind === "extract" ? "資料を読み取っています" : "検索用の情報を作っています";
};

const jobStatusLabel = (job: Job, doc: MuseumDocument): string =>
  job.kind === "extract" ? "読み取り中" : doc.status === "indexed" ? "検索情報を更新中" : "登録中";

const storedId = (key: string): string | null => {
  try { return window.sessionStorage.getItem(key); } catch { return null; }
};

type ComparisonTarget = {
  documentId: string;
  unitId: string;
  page: number | null;
  time: number | null;
  fromClarification: boolean;
  snippet: string;
};

type ScrollTarget = { area: "job" | "review" | "answer" | "upload" | "comparison" | "document"; documentId?: string };

function OriginalPreview({
  doc,
  page,
  time,
  onPageChange,
}: {
  doc: MuseumDocument;
  page: number | null;
  time: number | null;
  onPageChange: (page: number) => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const panStartRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [pdfError, setPdfError] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [dragging, setDragging] = useState(false);
  const original = api.originalUrl(doc.id);
  const isPdf = doc.mime_type === "application/pdf";
  const missingOriginal = doc.original_available === false;
  const currentPage = Math.max(1, page ?? 1);
  const maxPage = Math.max(1, doc.page_count ?? 1, ...(doc.units ?? []).map((unit) => unit.page_number ?? 1));

  useEffect(() => { setPdfError(false); setPdfLoading(true); }, [doc.id, currentPage]);

  useEffect(() => {
    setZoom(100);
    setDragging(false);
    panStartRef.current = null;
    viewportRef.current?.scrollTo(0, 0);
  }, [doc.id, currentPage]);

  useEffect(() => {
    if (time != null && audioRef.current) audioRef.current.currentTime = time;
  }, [doc.id, time]);

  const playAtTime = async () => {
    if (!audioRef.current || time == null) return;
    audioRef.current.currentTime = time;
    try {
      await audioRef.current.play();
    } catch {
      // Browser autoplay restrictions leave the controls available for a user click.
    }
  };

  const resetZoom = () => {
    if (zoom === 100) return;
    setZoom(100);
    viewportRef.current?.scrollTo(0, 0);
  };

  const startPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (zoom === 100 || event.pointerType !== "mouse" || event.button !== 0) return;
    panStartRef.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const movePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!panStartRef.current) return;
    event.currentTarget.scrollLeft = panStartRef.current.left - (event.clientX - panStartRef.current.x);
    event.currentTarget.scrollTop = panStartRef.current.top - (event.clientY - panStartRef.current.y);
  };

  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    panStartRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const previewClass = `preview-viewport ${zoom > 100 ? "is-zoomed" : ""} ${dragging ? "is-dragging" : ""}`;
  const previewEvents = { onPointerDown: startPan, onPointerMove: movePan, onPointerUp: endPan, onPointerCancel: endPan };

  return (
    <section className="original-panel" aria-label="元資料">
      {!missingOriginal && !pdfError && (isPdf || doc.mime_type.startsWith("image/")) && <div className="preview-controls" role="group" aria-label="元資料の表示倍率">
        <IconButton icon="zoomOut" tooltip="縮小" type="button" disabled={zoom <= 100} onClick={() => setZoom((current) => Math.max(100, current - 50))} />
        <button className="preview-scale" type="button" aria-label={`${zoom}%。表示を戻す`} aria-disabled={zoom === 100} title="表示を戻す" onClick={resetZoom}>{zoom}%</button>
        <IconButton icon="zoomIn" tooltip="拡大" type="button" disabled={zoom >= 300} onClick={() => setZoom((current) => Math.min(300, current + 50))} />
      </div>}
      {missingOriginal ? <p className="warning-note">元資料が見つかりません。回答の根拠として利用しないでください。</p> : isPdf ? (
        <div className="pdf-page">
          <div className="pdf-page-toolbar">
            <span>{currentPage} / {maxPage} ページ</span>
            {maxPage > 1 && <div>
              <button className="inline-button" type="button" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>前へ</button>
              <button className="inline-button" type="button" disabled={currentPage >= maxPage} onClick={() => onPageChange(currentPage + 1)}>次へ</button>
            </div>}
          </div>
          {pdfError ? <p className="preview-fallback">プレビューを表示できません。<a className="text-link" href={`${original}#page=${currentPage}`} target="_blank" rel="noopener noreferrer">PDFを開く</a></p> : <>
            {pdfLoading && <p className="pdf-page-loading" role="status">ページを表示しています…</p>}
            <div ref={viewportRef} className={previewClass} tabIndex={zoom > 100 ? 0 : -1} aria-label="PDFページ。拡大後はスクロールまたはドラッグで移動できます" {...previewEvents}>
              <img
                className="pdf-page-preview"
                style={{ width: `${zoom}%` }}
                src={`/api/documents/${encodeURIComponent(doc.id)}/pages/${currentPage}/preview`}
                alt={`${doc.name} の${currentPage}ページのプレビュー`}
                draggable={false}
                onLoad={() => setPdfLoading(false)}
                onError={() => { setPdfError(true); setPdfLoading(false); }}
              />
            </div></>}
        </div>
      ) : doc.mime_type.startsWith("image/") ? (
        <div ref={viewportRef} className={previewClass} tabIndex={zoom > 100 ? 0 : -1} aria-label="元画像。拡大後はスクロールまたはドラッグで移動できます" {...previewEvents}>
          <img className="image-preview" style={{ width: `${zoom}%` }} src={original} alt={`${doc.name} の元画像`} draggable={false} />
        </div>
      ) : doc.mime_type.startsWith("audio/") ? (
        <div className="audio-preview">
          <audio ref={audioRef} controls preload="metadata" src={original} aria-label={`${doc.name} の元音声`} />
          {time != null && (
            <button className="button button-quiet" type="button" onClick={() => void playAtTime()}>
              {secondText(time)}から再生
            </button>
          )}
        </div>
      ) : (
        <p className="muted"><a className="text-link" href={original} target="_blank" rel="noopener noreferrer">ファイルを開く</a></p>
      )}
    </section>
  );
}

function UnitEditor({
  unit,
  draft,
  onDraft,
  onSave,
  onLocate,
  saving,
  readOnly,
}: {
  unit: ExtractedUnit;
  draft: string;
  onDraft: (value: string) => void;
  onSave: () => void;
  onLocate: () => void;
  saving: boolean;
  readOnly: boolean;
}) {
  const changed = draft !== (unit.corrected_text ?? unit.extracted_text);
  const location = locationText(unit);
  return (
    <article className="unit-card">
      <div className="unit-topline">
        <span className="kind-tag">{kindLabels[unit.kind] ?? unit.kind}</span>
        {location && <button className="inline-button" type="button" aria-label={`原本の${location}を表示`} onClick={onLocate}>{location}</button>}
      </div>
      <label className="visually-hidden" htmlFor={`unit-${unit.id}`}>読み取り結果を修正</label>
      <textarea
        id={`unit-${unit.id}`}
        className="unit-textarea"
        value={draft}
        onChange={(event) => onDraft(event.target.value)}
        readOnly={readOnly}
        spellCheck={false}
      />
      <div className="unit-footer">
        <span className="muted-small" role="status">
          {readOnly && !saving ? "閲覧のみ" : changed ? "未保存" : unit.corrected_text != null ? "修正済み" : ""}
        </span>
        <button className="button button-quiet" type="button" disabled={readOnly || !changed || saving} onClick={onSave}>
          {saving ? "保存中…" : "保存"}
        </button>
      </div>
    </article>
  );
}

export default function App() {
  const [page, setPage] = useState<Page>(() => {
    const saved = storedId("mml.page");
    return saved === "documents" || saved === "ask" ? saved : "import";
  });
  const [health, setHealth] = useState<Health | null>(null);
  const [documents, setDocuments] = useState<MuseumDocument[]>([]);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => storedId("mml.selectedId"));
  const [selectedDocument, setSelectedDocument] = useState<MuseumDocument | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [jobId, setJobId] = useState<string | null>(() => storedId("mml.jobId"));
  const [job, setJob] = useState<Job | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [question, setQuestion] = useState("");
  const [retrievalMode, setRetrievalMode] = useState<RetrievalMode>(DEFAULT_RETRIEVAL_MODE);
  const retrievalModes = availableRetrievalModes(health);
  const selectedRetrievalMode = retrievalModes.includes(retrievalMode) ? retrievalMode : retrievalModes[0];
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [activeSource, setActiveSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorContext, setErrorContext] = useState<"upload" | "extract" | "approve" | "ask" | "reindex" | null>(null);
  const [previewPage, setPreviewPage] = useState<number | null>(null);
  const [previewTime, setPreviewTime] = useState<number | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [showDocumentDetail, setShowDocumentDetail] = useState(false);
  const [showRegisteredReview, setShowRegisteredReview] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [comparison, setComparison] = useState<ComparisonTarget | null>(null);
  const [scrollTarget, setScrollTarget] = useState<ScrollTarget | null>(null);
  const uploadRef = useRef<HTMLElement>(null);
  const workflowRef = useRef<HTMLElement>(null);
  const jobRef = useRef<HTMLDivElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<HTMLElement>(null);
  const comparisonRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const helpCloseRef = useRef<HTMLButtonElement>(null);
  const helpTriggerRef = useRef<HTMLButtonElement>(null);
  const loadSequence = useRef(0);
  const selection = useRef(selectedId);

  useEffect(() => {
    try { window.sessionStorage.setItem("mml.page", page); } catch { /* Private browsing may block storage. */ }
  }, [page]);

  useEffect(() => {
    selection.current = selectedId;
    try {
      if (selectedId) window.sessionStorage.setItem("mml.selectedId", selectedId);
      else window.sessionStorage.removeItem("mml.selectedId");
    } catch { /* Current page remains usable without storage. */ }
  }, [selectedId]);

  useEffect(() => {
    try {
      if (jobId) window.sessionStorage.setItem("mml.jobId", jobId);
      else window.sessionStorage.removeItem("mml.jobId");
    } catch { /* Current job remains visible until navigation. */ }
  }, [jobId]);

  useEffect(() => {
    if (!jobId) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [jobId]);

  const loadDocuments = useCallback(async () => {
    const list = await api.listDocuments();
    setDocuments(list);
    setDocumentsLoaded(true);
    return list;
  }, []);

  const loadDocument = useCallback(async (id: string) => {
    const request = ++loadSequence.current;
    const document = await api.getDocument(id);
    if (loadSequence.current === request) {
      setSelectedDocument(document);
      setReviewConfirmed(false);
    }
    return document;
  }, []);

  useEffect(() => {
    void api.health().then(setHealth).catch((err: unknown) => setError(errorText(err)));
    void loadDocuments().catch((err: unknown) => setError(errorText(err)));
  }, [loadDocuments]);

  useEffect(() => {
    if (!selectedId) {
      loadSequence.current += 1;
      setSelectedDocument(null);
      return;
    }
    void loadDocument(selectedId).catch((err: unknown) => setError(errorText(err)));
  }, [selectedId, loadDocument]);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const current = await api.getJob(jobId);
        if (cancelled) return;
        setJob(current);
        if (current.status === "completed" || current.status === "failed") {
          setJobId(null);
          if (current.status === "failed") {
            setError(current.error || "処理に失敗しました。");
            setErrorContext(current.kind === "extract" ? "extract" : "approve");
            setNotice(null);
          } else if (page !== "import" || current.document_id !== selectedId) {
            setNotice(current.kind === "extract" ? "読み取りが完了しました。内容を確認してください。" : "知識の登録が完了しました。質問できます。");
          } else {
            setNotice(null);
          }
          if (current.status === "completed") setAnswer(null);
          await loadDocuments();
          void api.health().then(setHealth).catch(() => {});
          if (selection.current) await loadDocument(selection.current);
          if (page === "import" && current.document_id === selectedId) {
            setScrollTarget({ area: current.status === "failed" ? "job" : current.kind === "extract" ? "review" : "job", documentId: selectedId });
          }
          return;
        }
        timer = setTimeout(() => void poll(), 1000);
      } catch (err) {
        if (!cancelled) {
          setJobId(null);
          setError(errorText(err));
          setErrorContext(null);
        }
      }
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, selectedId, page, loadDocument, loadDocuments]);

  const clearMessages = () => {
    setError(null);
    setErrorContext(null);
    setNotice(null);
  };

  const resetQuestionResult = () => {
    setAnswer(null);
    setActiveSource(null);
    if (errorContext === "ask") { setError(null); setErrorContext(null); }
  };

  const discardDrafts = (doc: MuseumDocument | null) => {
    if (!doc) return;
    const ids = new Set(doc.units.map((unit) => unit.id));
    setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.has(id))));
    setReviewConfirmed(false);
  };

  const editDraft = (unit: ExtractedUnit, value: string) => {
    setDrafts((current) => {
      const next = { ...current };
      if (value === (unit.corrected_text ?? unit.extracted_text)) delete next[unit.id];
      else next[unit.id] = value;
      return next;
    });
    setReviewConfirmed(false);
  };

  const chooseFile = (nextFile: File | null) => {
    if (busy === "upload" || jobId) return;
    setFile(nextFile);
    if (errorContext === "upload") clearMessages();
  };

  const upload = async () => {
    if (!file) return;
    if (hasUnsavedChanges && !window.confirm("保存していない修正があります。破棄して別の資料を追加しますか？")) return;
    clearMessages();
    setBusy("upload");
    try {
      const document = await api.uploadDocument(file);
      discardDrafts(activeDoc);
      // A revised upload can supersede the source before the new review begins.
      setAnswer(null);
      await loadDocuments();
      setSelectedId(document.id);
      setShowRegisteredReview(false);
      setFile(null);
      setFileInputKey((current) => current + 1);
      setShowUpload(false);
      setComparison(null);
      setScrollTarget({ area: "job", documentId: document.id });
      if (document.status === "indexed" || document.units?.length) setNotice("同じ内容の資料を開きました。");
    } catch (err) {
      setError(errorText(err));
      setErrorContext("upload");
    } finally {
      setBusy(null);
    }
  };

  const extract = async () => {
    if (!selectedDocument || selectedDocument.status === "superseded") return;
    if (hasUnsavedChanges && !window.confirm("保存していない修正があります。破棄して読み取りをやり直しますか？")) return;
    if (selectedDocument.status === "indexed" && !window.confirm("読み取り直しが完了すると、もう一度確認・登録するまでこの資料は質問に使えません。続けますか？")) return;
    clearMessages();
    setBusy("extract");
    try {
      const result = await api.extractDocument(selectedDocument.id);
      discardDrafts(selectedDocument);
      setJob(null);
      setJobId(result.job_id);
      setShowUpload(false);
      setScrollTarget({ area: "job", documentId: selectedDocument.id });
    } catch (err) {
      setError(errorText(err));
      setErrorContext("extract");
    } finally {
      setBusy(null);
    }
  };

  const saveUnit = async (unit: ExtractedUnit) => {
    if (!selectedDocument || selectedDocument.status === "superseded") return;
    clearMessages();
    setBusy(unit.id);
    try {
      await api.updateUnit(unit.id, drafts[unit.id] ?? "");
      const updated = await api.getDocument(selectedDocument.id);
      setSelectedDocument((current) => current?.id === updated.id ? updated : current);
      setDrafts((current) => {
        const next = { ...current };
        delete next[unit.id];
        return next;
      });
      setReviewConfirmed(false);
      setAnswer(null);
    } catch (err) {
      setError(errorText(err));
      setErrorContext("approve");
    } finally {
      setBusy(null);
    }
  };

  const approve = async () => {
    if (!selectedDocument || selectedDocument.status === "superseded" || !reviewConfirmed || hasUnsavedChanges || !reviewable) return;
    clearMessages();
    setBusy("approve");
    try {
      const result = await api.approveDocument(selectedDocument.id);
      if ("job_id" in result) {
        setJob(null);
        setJobId(result.job_id);
      } else {
        await loadDocuments();
        await loadDocument(result.id);
      }
    } catch (err) {
      setError(errorText(err));
      setErrorContext("approve");
    } finally {
      setBusy(null);
    }
  };

  const reindex = async () => {
    if (!selectedDocument || selectedDocument.status !== "indexed") return;
    if (hasUnsavedChanges) {
      setNotice("未保存の修正を先に保存してください。");
      return;
    }
    if (!window.confirm("本文は変えず、検索用データだけを作り直します。続けますか？")) return;
    clearMessages();
    setBusy("reindex");
    try {
      const result = await api.reindexDocument(selectedDocument.id);
      setJob(null);
      setJobId(result.job_id);
      await loadDocuments();
      await loadDocument(selectedDocument.id);
    } catch (err) {
      setError(errorText(err));
      setErrorContext("reindex");
    } finally {
      setBusy(null);
    }
  };

  const deleteDocument = async () => {
    if (!selectedDocument || !window.confirm(`「${selectedDocument.name}」を削除します。元に戻せません。よろしいですか？`)) return;
    clearMessages();
    setBusy("delete");
    try {
      await api.deleteDocument(selectedDocument.id);
      discardDrafts(selectedDocument);
      setSelectedId(null);
      setSelectedDocument(null);
      setShowDocumentDetail(false);
      setAnswer(null);
      await loadDocuments();
      setNotice("削除しました。");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const ask = async () => {
    if (!question.trim() || busy !== null || Boolean(jobId) || !hasSearchableDocument) return;
    clearMessages();
    setBusy("ask");
    setAnswer(null);
    setActiveSource(null);
    try {
      setAnswer(await api.ask(question.trim(), selectedRetrievalMode));
      setScrollTarget({ area: "answer" });
    } catch (err) {
      setError(errorText(err));
      setErrorContext("ask");
    } finally {
      setBusy(null);
    }
  };

  const selectDocument = (id: string, target: Page = "documents"): boolean => {
    if (hasUnsavedChanges && id !== selectedId) {
      if (!window.confirm("保存していない修正があります。破棄して別の資料を開きますか？")) return false;
      discardDrafts(activeDoc);
    }
    clearMessages();
    setSelectedId(id);
    setPage(target);
    setShowDocumentDetail(target === "documents");
    setShowRegisteredReview(false);
    setShowUpload(false);
    setShowHelp(false);
    setScrollTarget(target === "documents" ? { area: "document", documentId: id } : null);
    setPreviewPage(null);
    setPreviewTime(null);
    setComparison(null);
    window.scrollTo({ top: 0, behavior: "instant" });
    return true;
  };

  const openSource = (source: Source) => {
    if (!selectDocument(source.document_id, "documents")) return;
    setPreviewPage(source.page_number);
    setPreviewTime(source.start_sec);
    setComparison({ documentId: source.document_id, unitId: source.unit_id, page: source.page_number, time: source.start_sec, fromClarification: answer?.status === "needs_clarification", snippet: source.snippet });
    setScrollTarget({ area: "comparison", documentId: source.document_id });
  };

  const returnFromComparison = () => {
    setComparison(null);
    setPage("ask");
    setScrollTarget({ area: "answer" });
  };

  const showLibrary = () => {
    setShowDocumentDetail(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    if (selectedId) window.requestAnimationFrame(() => document.getElementById(`document-row-${selectedId}`)?.focus({ preventScroll: true }));
  };

  const showCurrentJob = () => {
    if (!job?.document_id || !jobId) return;
    if (!selectDocument(job.document_id, "import")) return;
    setShowUpload(false);
    setScrollTarget({ area: "job", documentId: job.document_id });
  };

  const locateUnit = (unit: ExtractedUnit) => {
    setPreviewPage(unit.page_number);
    setPreviewTime(unit.start_sec);
    document.querySelector(".original-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const activeDoc = selectedDocument && selectedDocument.id === selectedId ? selectedDocument : null;
  const visibleDocuments = documents.filter((doc) => doc.status !== "superseded");
  const hasSearchableDocument = visibleDocuments.some((doc) => doc.status === "indexed" && doc.original_available !== false && !doc.reindex_required);
  const hasIndexNeedingUpdate = visibleDocuments.some((doc) => doc.status === "indexed" && doc.reindex_required);
  const pendingDocument = visibleDocuments.find((doc) => doc.status === "draft" || doc.status === "reviewed" || doc.status === "failed");
  const staleDocument = visibleDocuments.find((doc) => doc.status === "indexed" && doc.reindex_required);
  const activeJob = job && activeDoc && job.document_id === activeDoc.id ? job : null;
  const showingJobError = page === "import" && activeJob?.status === "failed" && error === (activeJob.error || "処理に失敗しました。");
  const sourceUnit = comparison && activeDoc?.id === comparison.documentId
    ? activeDoc.units.find((unit) => unit.id === comparison.unitId)
    : null;
  const sourceText = sourceUnit?.corrected_text ?? sourceUnit?.extracted_text;
  const sourceLocation = sourceUnit && locationText(sourceUnit);
  const isOldVersion = activeDoc?.status === "superseded";
  const showReread = Boolean(!isOldVersion && activeDoc?.units.length);
  const showRebuildInMenu = activeDoc?.status === "indexed" && !activeDoc.reindex_required;
  const documentActionsBusy = busy !== null || Boolean(jobId);
  const originalActionDisabled = documentActionsBusy || activeDoc?.original_available === false;
  const reviewable = Boolean(activeDoc && activeDoc.original_available !== false && activeDoc.units?.length && activeDoc.units.every((unit) => (drafts[unit.id] ?? unit.corrected_text ?? unit.extracted_text).trim()));
  const hasUnsavedChanges = Boolean(activeDoc?.units?.some((unit) => drafts[unit.id] !== undefined));
  const elapsed = job?.started_at && !Number.isNaN(new Date(job.started_at).getTime())
    ? Math.max(0, Math.floor(((job.finished_at ? new Date(job.finished_at).getTime() : now) - new Date(job.started_at).getTime()) / 1000))
    : null;
  const navigate = (target: Page) => {
    if (target !== page && page === "import" && hasUnsavedChanges && !window.confirm("未保存の修正はこのタブに残ります。画面を切り替えますか？")) return;
    setPage(target);
    if (target === "documents") setShowDocumentDetail(false);
    setShowHelp(false);
    setScrollTarget(null);
    setComparison(null);
    clearMessages();
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const closeHelp = useCallback(() => {
    setShowHelp(false);
    helpTriggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!showHelp) return;
    helpCloseRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") closeHelp(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showHelp, closeHelp]);

  useEffect(() => {
    if (!scrollTarget) return;
    if (scrollTarget.documentId && activeDoc?.id !== scrollTarget.documentId) return;
    const element = scrollTarget.area === "upload" ? uploadRef.current
      : scrollTarget.area === "job" ? jobRef.current ?? workflowRef.current
      : scrollTarget.area === "review" ? reviewRef.current
      : scrollTarget.area === "answer" ? answerRef.current
      : scrollTarget.area === "document" ? detailRef.current
      : comparisonRef.current;
    if (!element) return;
    const frame = window.requestAnimationFrame(() => {
      element.scrollIntoView({ behavior: "instant", block: ["answer", "document", "comparison"].includes(scrollTarget.area) ? "nearest" : "start" });
      if (scrollTarget.area === "comparison" || scrollTarget.area === "answer" || scrollTarget.area === "document") element.focus({ preventScroll: true });
      setScrollTarget(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scrollTarget, activeDoc, activeJob, answer, page, showUpload, comparison, showRegisteredReview]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedChanges]);
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="rail-brand" aria-hidden="true"><span className="brand-mark"><i /><i /><i /><i /></span></div>
        <nav className="nav" aria-label="画面">
          {nav.map((item) => (
            <IconButton key={item.id} icon={item.id} tooltip={item.label}
              className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => navigate(item.id)} aria-current={page === item.id ? "page" : undefined} />
          ))}
        </nav>
      </aside>

      <main className="main-content">
        <div className="topbar">
          <div className="topbar-brand"><strong>Museum Multimodal Lab</strong></div>
          <div className="topbar-actions">
            {job && jobId && <button className="topbar-job" type="button" onClick={showCurrentJob}>処理中 · 状況を見る</button>}
            {!jobId && health?.ollama.available === false && <span className="topbar-ai-warning" role="status">AI未接続</span>}
            <IconButton ref={helpTriggerRef} icon="help" tooltip={showHelp ? "使い方を閉じる" : "使い方を開く"} aria-expanded={showHelp} aria-controls="app-help" onClick={() => showHelp ? closeHelp() : setShowHelp(true)} />
          </div>
        </div>
        {showHelp && <aside className="help-panel" id="app-help" aria-label="使い方">
          <div className="panel-heading"><div><p className="eyebrow">使い方</p><h2>6つの操作</h2></div><IconButton ref={helpCloseRef} icon="close" tooltip="使い方を閉じる" onClick={closeHelp} /></div>
          <ol><li>資料を追加</li><li>内容を読み取る</li><li>原本と照合し、必要なら修正</li><li>確認して知識に登録</li><li>資料に質問</li><li>根拠を元資料で確かめる</li></ol>
          <p>自動の読み取りは誤ることがあります。確認して登録した内容だけを質問に使います。回答は職員が確かめるための案です。</p>
          <details><summary>画面の移動・検索方法</summary><ul className="help-icons">{nav.map((item) => <li key={item.id}><Icon name={item.id} />{item.label}</li>)}<li><Icon name="settings" />検索方法（質問欄の左下）</li></ul></details>
          <details><summary>対応形式・待ち時間</summary><p>PDF（10ページ・20 MBまで）、PNG/JPEG、短いWAV音声に対応。画像や音声の読み取りは時間がかかる場合があります。工程と経過時間を画面に表示します。</p></details>
          <details><summary>保存と登録の違い</summary><p>「保存」は修正を残すだけです。原本と照らし合わせて「登録」した本文が質問に使われます。</p></details>
          <details><summary>読み取り直し・検索の更新</summary><dl className="help-definitions">
            <dt>{rereadLabel}</dt><dd>原本からもう一度読み取ります。成功すると、新しい結果の確認と登録が必要です。失敗しても登録済みの本文は残ります。</dd>
            <dt>{rebuildSearchLabel}</dt><dd>登録した本文は変えず、検索のためのデータだけを作り直します。資料が「要更新」のときに使います。</dd>
          </dl></details>
          <details><summary>技術情報</summary><p>このPC内で処理します。現行{visibleDocuments.length}件{health?.stale_index_count ? ` · 要更新${health.stale_index_count}件` : ""}。</p><dl className="diagnostics"><dt>AI接続</dt><dd>{health ? health.ollama.available ? "接続済み" : "未接続" : "未確認"}</dd><dt>回答</dt><dd>{health?.models?.answer ?? "未確認"}</dd><dt>文字の索引</dt><dd>{health?.models?.embedding ?? "未確認"}</dd><dt>画像の読み取り</dt><dd>{health?.models?.vision ?? "未確認"}</dd><dt>音声の読み取り</dt><dd>{health?.models?.asr ?? "未確認"}</dd><dt>視覚検索</dt><dd>{health?.visual_retrieval ?? "未確認"}</dd></dl><p>AIが未接続の場合は、このPCのOllamaが起動しているか確認してください。</p></details>
        </aside>}
        {error && !showingJobError && !(page === "ask" && errorContext === "ask" && hasSearchableDocument) && <div className="banner banner-error" role="alert"><span>{error}</span><div className="banner-actions">{errorContext === "upload" && <button className="banner-retry" type="button" onClick={() => { setFile(null); setFileInputKey((current) => current + 1); setShowUpload(true); setPage("import"); setScrollTarget({ area: "upload" }); clearMessages(); }}>ファイルを選び直す</button>}<IconButton icon="close" tooltip="エラーを閉じる" type="button" onClick={() => { setError(null); setErrorContext(null); }} /></div></div>}
        {notice && <div className="banner banner-notice" role="status"><span>{notice}</span><IconButton icon="close" tooltip="通知を閉じる" type="button" onClick={() => setNotice(null)} /></div>}

        {page === "import" && (
          <div className={`page-content import-page ${!activeDoc || showUpload ? "select-file" : ""}`}>
            {activeDoc && !showUpload && (
              <section className="workflow-section" ref={workflowRef}>
                <header className="workflow-title"><h1>{activeDoc.name}</h1>
                  {!jobId && busy === null && <IconButton icon="add" tooltip="別の資料を追加" onClick={() => { setShowUpload(true); window.scrollTo({ top: 0, behavior: "instant" }); }} />}
                </header>
                {activeDoc.warning && <p className="warning-note">{activeDoc.warning}</p>}
                {activeDoc.error && !jobId && activeJob?.status !== "failed" && <p className="warning-note">前回の処理: {activeDoc.error}</p>}
                {isOldVersion && <p className="old-version-note">この資料は旧版です。原本と抽出内容を閲覧できますが、検索には使われません。</p>}
                {activeJob && jobId && <div className={`job-state ${activeJob.status}`} role="status" aria-live="polite" ref={jobRef}><div><strong>{jobStage(activeJob)}</strong><span>{elapsed != null ? `経過 ${elapsed} 秒` : "受付中"}</span></div>{activeJob.kind === "approve" && activeDoc.status === "indexed" && <p>更新が成功するまで、以前の検索情報を保持します。</p>}</div>}
                {activeJob?.status === "failed" && !jobId && <div className="job-state failed" role="alert" ref={jobRef}><strong>{jobStage(activeJob)}</strong><p>{activeJob.error || "資料の状態を確認してください。"}</p>{activeJob.kind === "extract" ? <button className="button button-quiet" type="button" disabled={busy !== null} onClick={() => void extract()}>もう一度読み取る</button> : activeDoc.status === "indexed" ? <button className="button button-quiet" type="button" disabled={busy !== null} onClick={() => void reindex()}>検索情報をもう一度更新</button> : <button className="button button-quiet" type="button" onClick={() => setScrollTarget({ area: "review", documentId: activeDoc.id })}>内容を確認する</button>}</div>}
                {!activeDoc.units?.length && !jobId && activeJob?.status !== "failed" && <div className="step-block" ref={jobRef}><button className="button button-primary" type="button" disabled={busy !== null || isOldVersion || activeDoc.original_available === false} onClick={() => void extract()}>{busy === "extract" ? "開始中…" : "読み取りを開始"}</button></div>}
                {activeDoc.status === "indexed" && !jobId && <div className={`registered-next ${activeDoc.reindex_required ? "needs-update" : ""}`} ref={activeJob?.status === "failed" ? undefined : jobRef}><div><strong>{activeDoc.reindex_required ? "検索の準備が必要です" : "登録済み"}</strong><div><button className="inline-button registered-edit" type="button" aria-expanded={showRegisteredReview} onClick={() => setShowRegisteredReview(!showRegisteredReview)}>{showRegisteredReview ? "本文を閉じる" : "本文を表示"}</button></div></div><button className="button button-primary" type="button" disabled={originalActionDisabled} onClick={() => activeDoc.reindex_required ? void reindex() : navigate("ask")}>{activeDoc.reindex_required ? rebuildSearchLabel : "質問する"}</button></div>}
                {activeDoc.units?.length > 0 && !jobId && (activeDoc.status !== "indexed" || showRegisteredReview) && (
                  <>
                    <div className="review-grid" ref={reviewRef} role="region" aria-label="原本と読み取り結果">
                      <OriginalPreview doc={activeDoc} page={previewPage} time={previewTime} onPageChange={setPreviewPage} />
                      <div className="unit-list">{activeDoc.units.map((unit) => <UnitEditor key={unit.id} unit={unit} draft={drafts[unit.id] ?? unit.corrected_text ?? unit.extracted_text} onDraft={(value) => editDraft(unit, value)} onSave={() => void saveUnit(unit)} onLocate={() => locateUnit(unit)} saving={busy === unit.id} readOnly={isOldVersion || busy === unit.id} />)}</div>
                    </div>
                    {!isOldVersion && activeDoc.status !== "indexed" && <div className="approve-panel">
                      <div>
                        <label className="check-row"><input type="checkbox" disabled={isOldVersion || activeDoc.original_available === false || Boolean(jobId)} checked={reviewConfirmed} onChange={(event) => setReviewConfirmed(event.target.checked)} /> 原本と照合しました</label>
                        {!isOldVersion && hasUnsavedChanges && <p className="warning-note">保存していない修正があります。先に各テキストを保存してください。</p>}
                      </div>
                      <button className="button button-primary" type="button" disabled={isOldVersion || !reviewConfirmed || !reviewable || hasUnsavedChanges || Boolean(jobId) || busy !== null} onClick={() => void approve()}>{busy === "approve" ? "登録中…" : "登録"}</button>
                    </div>}
                  </>
                )}
                {!jobId && <div className="workflow-extras">
                  {showReread && <Popover icon="more" label="この資料の操作" className="management-menu">{(close) => <button type="button" disabled={originalActionDisabled} onClick={() => { close(); void extract(); }}>{rereadLabel}</button>}</Popover>}
                  <details className="technical-details"><summary>詳細</summary><p>版 {activeDoc.version} · 抽出結果 {activeDoc.units?.length ?? 0}件 · 読み取り方法 {activeDoc.extraction_model ?? "未解析"}</p></details>
                </div>}
              </section>
            )}
            {(!activeDoc || showUpload) && !jobId && <section className="upload-panel" ref={uploadRef} aria-label="ファイルを追加">
              <h1 className="visually-hidden">資料を取り込む</h1>
              {activeDoc && <IconButton icon="back" className="upload-back" tooltip="開いていた資料へ戻る" onClick={() => { clearMessages(); setShowUpload(false); }} />}
              <label className="dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (event.dataTransfer.files[0]) chooseFile(event.dataTransfer.files[0]); }}>
                <input key={fileInputKey} type="file" aria-label={file ? "ファイルを選び直す" : "ファイルを選ぶ"} disabled={busy === "upload"} accept=".pdf,.png,.jpg,.jpeg,.wav,application/pdf,image/png,image/jpeg,audio/wav" onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} />
                <Icon name={!file ? "add" : file.type.startsWith("image/") ? "image" : file.type.startsWith("audio/") ? "audio" : "pdf"} />
                {file ? <strong dir="auto">{file.name}</strong> : <span className="drop-instruction"><span>ファイルを選ぶ</span>{" "}<span className="drop-hint"><span>または</span>{" "}<span>ドロップ</span></span></span>}
              </label>
              <div className="upload-footer"><span>PDF・画像・WAV · 20 MBまで</span>{file && <button className="button button-primary" type="button" disabled={busy !== null || Boolean(jobId)} onClick={() => void upload()}>{busy === "upload" ? "追加中…" : "追加"}</button>}</div>
            </section>}
          </div>
        )}

        {page === "documents" && (
          <div className="page-content library-page">
            {!showDocumentDetail && !comparison && <header className="page-header library-heading"><h1>資料</h1></header>}
            <div className={`library-layout ${comparison ? "comparing" : ""}`}>
              {!comparison && !showDocumentDetail && <section className="document-list" aria-label="資料一覧">
                <div className="library-meta"><span>{documents.length}件</span>{documents.length > 0 && !jobId && <IconButton icon="add" tooltip="新しい資料を追加" onClick={() => { navigate("import"); setShowUpload(true); }} />}</div>
                {!documentsLoaded ? <p role="status" className="empty-state">資料を確認しています…</p> : documents.length === 0 ? <div className="empty-state"><strong>まだ資料がありません</strong><button className="button button-quiet" type="button" onClick={() => navigate("import")}>追加</button></div> : documents.map((doc) => <button id={`document-row-${doc.id}`} className={`document-row ${selectedId === doc.id ? "selected" : ""}`} type="button" key={doc.id} onClick={() => selectDocument(doc.id)}>
                  <span className="document-kind"><Icon name={documentIcon(doc)} /><span className="visually-hidden">{fileKind(doc)}</span></span>
                  <strong>{doc.name}</strong>
                  <span className={`status-pill ${jobId && job?.document_id === doc.id ? "status-running" : documentStatusClass(doc)}`}>{jobId && job?.document_id === doc.id ? jobStatusLabel(job, doc) : documentStatus(doc)}</span>
                  <Icon name="chevron" />
                </button>)}
              </section>}
              {(comparison || showDocumentDetail) && <section className="document-detail">
                {!activeDoc ? <div className="empty-state detail-loading"><IconButton icon="back" tooltip={comparison ? "質問結果へ戻る" : "資料一覧へ戻る"} onClick={comparison ? returnFromComparison : showLibrary} /><strong role="status">{error ? "資料を開けませんでした" : "読み込み中…"}</strong></div> : comparison ? <div className="comparison-view">
                  <header className="detail-toolbar" ref={comparisonRef} tabIndex={-1}>
                    <IconButton icon="back" tooltip="質問結果へ戻る" onClick={returnFromComparison} />
                    <h1>{activeDoc.name}</h1>
                  </header>
                  {sourceUnit ? <div className="source-comparison-grid">
                    <OriginalPreview doc={activeDoc} page={previewPage ?? comparison.page} time={previewTime ?? comparison.time} onPageChange={setPreviewPage} />
                    <section className="comparison-text" aria-label={comparison.fromClarification ? "候補の本文" : "根拠"}>
                      <h2>{comparison.fromClarification ? "候補の本文" : "根拠"}</h2>
                      {sourceLocation && <p className="comparison-location">{sourceLocation}</p>}
                      <blockquote>{comparison.snippet || sourceText}</blockquote>
                      {comparison.snippet && comparison.snippet !== sourceText && <details><summary>全文を見る</summary><p>{sourceText}</p></details>}
                    </section>
                  </div> : <div className="panel comparison-missing" role="alert">参照した内容がこの資料に見つかりません。出典の状態を確認してください。</div>}
                </div> : <>
                  <header ref={detailRef} tabIndex={-1} className="detail-toolbar">
                    <IconButton icon="back" tooltip="資料一覧へ戻る" onClick={showLibrary} />
                    <h1>{activeDoc.name}</h1>
                    <Popover icon="more" label="資料の操作" className="management-menu">{(close) => <>
                        <button type="button" onClick={() => { close(); setShowUpload(false); setShowRegisteredReview(true); navigate("import"); }}>{isOldVersion ? "本文を見る" : activeDoc.units.length ? "編集" : "読み取る"}</button>
                        <button type="button" className="danger-action" disabled={documentActionsBusy} onClick={() => { close(); void deleteDocument(); }}>削除</button>
                        {(showReread || showRebuildInMenu) && <details className="management-advanced">
                          <summary>その他</summary>
                          {showReread && <button type="button" disabled={originalActionDisabled} onClick={() => { close(); void extract(); }}>{rereadLabel}</button>}
                          {showRebuildInMenu && <button type="button" disabled={originalActionDisabled} onClick={() => { close(); void reindex(); }}>{rebuildSearchLabel}</button>}
                        </details>}
                    </>}</Popover>
                  </header>
                  {activeJob && jobId && <p className="warning-note" role="status">{jobStatusLabel(activeJob, activeDoc)}</p>}
                  {isOldVersion && <p className="old-version-note">旧版のため検索には使われません。</p>}
                  {activeDoc.reindex_required && <div className="warning-note index-recovery"><span>この資料を質問に使うには、検索の準備が必要です。</span><button className="inline-button" type="button" disabled={originalActionDisabled} onClick={() => void reindex()}>{rebuildSearchLabel}</button></div>}
                  {hasUnsavedChanges && <p className="warning-note">取り込み画面に未保存の修正があります。</p>}
                  {activeDoc.error && <p className="warning-note">前回の処理: {activeDoc.error}</p>}
                  {activeDoc.warning && <p className="warning-note">{activeDoc.warning}</p>}
                  <div className="document-reading-grid">
                    <OriginalPreview doc={activeDoc} page={previewPage} time={previewTime} onPageChange={setPreviewPage} />
                    <section className="unit-summary"><h2>本文</h2>{activeDoc.units.length ? activeDoc.units.map((unit) => {
                      const location = locationText(unit);
                      return <div className="read-unit" key={unit.id}>
                        <div><span className="kind-tag">{kindLabels[unit.kind]}</span>{unit.corrected_text != null && <span className="muted-small">修正済み</span>}
                          {location && <button className="inline-button" type="button" aria-label={`原本の${location}を表示`} onClick={() => locateUnit(unit)}>{location}</button>}</div>
                        <p>{unit.corrected_text ?? unit.extracted_text}</p>
                      </div>;
                    }) : <p className="muted">読み取り結果はありません。</p>}</section>
                  </div>
                  <details className="technical-details"><summary>詳細</summary><p>{fileKind(activeDoc)} · 版 {activeDoc.version} · 抽出結果 {activeDoc.units.length}件 · 更新 {dateText(activeDoc.updated_at)}</p><p>読み取り方法 {activeDoc.extraction_model ?? "未解析"} · {documentStatus(activeDoc)}</p></details>
                  {Boolean(activeDoc.review_history?.length) && <details className="review-history"><summary>履歴（{activeDoc.review_history?.length}件）</summary><div>{activeDoc.review_history?.map((record) => <article key={record.id}><strong>{record.action === "edited" ? "修正" : "登録"}</strong><time>{dateTimeText(record.created_at)}</time>{record.action === "edited" && <div className="review-change"><p><span>修正前</span>{record.previous_text}</p><p><span>修正後</span>{record.new_text}</p></div>}</article>)}</div></details>}
                </>}
              </section>}
            </div>
          </div>
        )}

        {page === "ask" && (
          <QuestionWorkspace question={question} answer={answer} pending={busy === "ask"}
            blocked={busy !== null || Boolean(jobId)}
            loading={!documentsLoaded}
            empty={hasSearchableDocument ? null : {
              title: staleDocument ? "検索情報の更新が必要です" : "まだ質問に使える資料がありません",
              description: staleDocument ? "検索情報を更新すると質問できます。" : pendingDocument ? "読み取った内容を確認して、知識に登録してください。" : "資料を追加して、内容を確認してください。",
              action: pendingDocument ? "内容を確認して登録" : staleDocument ? "資料を確認する" : "資料を追加する",
              onAction: () => { if (pendingDocument) selectDocument(pendingDocument.id, "import"); else if (staleDocument) selectDocument(staleDocument.id); else navigate("import"); },
            }}
            indexWarning={hasIndexNeedingUpdate} error={errorContext === "ask" ? error : null}
            onDismissError={clearMessages}
            modes={retrievalModes} mode={selectedRetrievalMode} visualState={health?.visual_retrieval}
            onMode={(mode) => { setRetrievalMode(mode); resetQuestionResult(); }}
            onQuestion={(value) => { setQuestion(value); resetQuestionResult(); }}
            onRevise={resetQuestionResult}
            onAsk={() => void ask()} activeSource={activeSource} onSource={setActiveSource}
            onOpenOriginal={openSource} resultRef={answerRef} />
        )}
      </main>
    </div>
  );
}
