// Copyright (C) 2026 yutoo77
// SPDX-License-Identifier: AGPL-3.0-only

import type { MuseumDocument, RetrievalMode, UnitKind } from "./types";

export const kindLabels: Record<UnitKind, string> = {
  pdf_text: "PDFの文字",
  table: "表の構造",
  image_interpretation: "AI解釈",
  audio_transcript: "音声認識",
};

export const retrievalModeLabels: Record<RetrievalMode, string> = {
  legacy: "従来方式",
  bm25: "語句の一致（BM25）",
  dense: "意味の近さ（Qdrant）",
  hybrid: "語句＋意味（Hybrid）",
  visual: "ページ画像から探す",
  multimodal: "文字＋画像から探す",
  agentic: "探し方を自動選択",
};

export const secondText = (value: number | null | undefined): string =>
  value == null ? "時刻未確定" : `${value.toFixed(1)}秒`;

export const locationText = (unit: { page_number: number | null; start_sec: number | null; end_sec: number | null }): string | null => {
  if (unit.page_number != null) return `${unit.page_number}ページ`;
  if (unit.start_sec != null) return unit.end_sec == null ? secondText(unit.start_sec) : `${secondText(unit.start_sec)}–${secondText(unit.end_sec)}`;
  return null;
};

export const documentIcon = (doc: MuseumDocument) =>
  doc.mime_type.startsWith("audio/") ? "audio" : doc.mime_type.startsWith("image/") ? "image" : "pdf";

export const sourceIcon = (kind: UnitKind) =>
  kind === "audio_transcript" ? "audio" : kind === "image_interpretation" ? "image" : "pdf";
