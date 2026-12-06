/**
 * VirtualDataTable.tsx
 *
 * MIT License
 *
 * Copyright (c) 2025 KIM YOUNG JIN (ehfuse@gmail.com)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import React from "react";
import type { VirtualDataTableProps } from "./types";
/**
 * 노션풍 선 색(밝은 화면) — 1.24.0 에서 #d9d8d5 → #cccccc(업무함 2026-11-26 사용자 지시 "진한 쪽으로 맞춰" — 대시보드 틀(사이드바 · 머리) 선 #cccccc 와 한 색).
 * 업무함 앱 · @ehfuse/taskbox 가 이 값을 공용 선 색으로 가져다 쓴다 — 바꾸면 표 · 업무 · 앱 선이 함께 바뀐다.
 */
export declare const NOTION_LINE_COLOR = "#cccccc";
/** 어두운 화면의 노션풍 선 색. */
export declare const NOTION_LINE_COLOR_DARK = "#3b434e";
/**
 * 앱 전역 로딩 관문(1.11.0) — LoadingComponent 를 주지 않은 표 모두에 걸린다.
 * 관문은 { visible, onComplete, fallback } 을 받아, 기본 로딩 표시(fallback)를 그리거나 다른 것을 그린다.
 * visible 이 false 가 되면 onComplete 를 불러야 표가 로딩 표시를 걷는다(fallback 을 그렸으면 fallback 이 부른다).
 */
export interface VirtualDataTableLoadingGateProps {
    visible: boolean;
    onComplete: () => void;
    fallback: React.ReactNode;
}
export declare function setVirtualDataTableLoadingGate(gate: React.ComponentType<VirtualDataTableLoadingGateProps> | null): void;
export declare const VirtualDataTable: <T>(props: VirtualDataTableProps<T>) => React.JSX.Element;
