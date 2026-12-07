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

import React, {
    forwardRef,
    useCallback,
    useMemo,
    useRef,
    useEffect,
    useLayoutEffect,
    memo,
    useState,
} from "react";
import { formatVdtDate } from "./dateFormat";

/** 첫 칸이 날짜 칸일 때의 고정 폭(1.15.0). */
const FIRST_DATE_COLUMN_WIDTH = 160;
/** 줄 끌기 손잡이 자리(왼쪽) — 손잡이(왼쪽 4 + 폭 16) 오른쪽에 4 를 띄운다. */
const ROW_DRAG_LANE = 24;
import {
    Box,
    Table,
    TableBody as MuiTableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableFooter as MuiTableFooter,
    TableRow as MuiTableRow,
    TableSortLabel,
    Paper,
    Typography,
    useTheme,
    useMediaQuery,
    type SxProps,
    type Theme,
} from "@mui/material";
import { TableVirtuoso } from "react-virtuoso";
import { HANDLE_ICON, REORDER_COLUMN_ID, useRowReorder } from "./rowReorder";
import { useI18n } from "./i18n";
import { applyColumnOrder, useColumnReorder } from "./columnReorder";
import type { TableComponents } from "react-virtuoso";
import { LoadingProgress } from "@ehfuse/mui-fadeout-loading-progress";
import { CssSpinner } from "./CssSpinner";
import { HeaderMenu, HeaderFilterIcon } from "./HeaderMenu";

import OverlayScrollbar from "@ehfuse/overlay-scrollbar";
import type { DataColumn, SortDirection, VDTColumnWidths, VirtualDataTableProps } from "./types";

// OverlayScrollbar 설정을 컴포넌트 외부에 상수로 선언 (재렌더링 시 동일한 참조 유지)
const OVERLAY_SCROLLBAR_TRACK_CONFIG = {
    // 막대를 트랙 오른쪽 끝에 붙인다(1.25.1, 2026-12-07 사용자 지적 "메일 목록 스크롤이 오른쪽 끝에 안 붙어 있다").
    // "default" 는 16px 트랙 가운데라 끝에서 4px 떨어져 화면 · 사이드바 스크롤바(끝에 붙음)와 어긋났다.
    alignment: "outside" as const,
    margin: 0,
    radius: 0,
};
const ROW_CLICK_DRAG_THRESHOLD_PX = 5;
/** 바꾼 열 폭이 없을 때의 빈 표 — 매 렌더 새 객체를 만들면 폭 계산 memo 가 매번 다시 돈다. */
const EMPTY_WIDTHS: VDTColumnWidths = {};
/** 열 폭 끌기로 칠 최소 이동 px — 경계를 눌렀다 떼는 것(두 번 누르기 포함)은 끌기가 아니다. */
const RESIZE_DRAG_THRESHOLD_PX = 3;

/** 숫자 폭은 px 글자로 — CSS 변수의 기본값(var(--x, 기본값))에 넣으려면 단위가 있어야 한다. */
function cssPx(value: string | number | undefined): string | undefined {
    return typeof value === "number" ? `${value}px` : value;
}

/** 머리 칸의 폭(style width 기준) — content-box 칸이면 그려진 폭에서 안쪽 여백 · 테두리를 뺀다. */
function headerCellWidth(th: HTMLElement): number {
    const cs = window.getComputedStyle(th);
    const extra =
        cs.boxSizing === "border-box"
            ? 0
            : (parseFloat(cs.paddingLeft) || 0) +
              (parseFloat(cs.paddingRight) || 0) +
              (parseFloat(cs.borderLeftWidth) || 0) +
              (parseFloat(cs.borderRightWidth) || 0);
    return th.getBoundingClientRect().width - extra;
}

/**
 * 표 상자에 얹은 CSS 변수(--vdt-*)를 vars 대로 맞춘다(없는 이름은 뗀다). 끄는 동안 React 상태를 바꾸면 표 부품이 다시 만들어져
 * 가상 목록 줄까지 다시 그리므로, 끄는 동안은 변수만 바꾸고 놓을 때 한 번 상태로 옮긴다.
 */
function applyResizeVars(el: HTMLElement, vars: Record<string, string>) {
    const stale: string[] = [];
    for (let i = 0; i < el.style.length; i += 1) {
        const name = el.style[i];
        if (name.startsWith("--vdt-") && !(name in vars)) stale.push(name);
    }
    stale.forEach((name) => el.style.removeProperty(name));
    Object.entries(vars).forEach(([name, value]) => el.style.setProperty(name, value));
}

/**
 * 데이터 기반 무한 스크롤 및 가상화를 지원하는 테이블 컴포넌트
 */
/**
 * 노션풍(variant="notion") 색 — @ehfuse/taskbox 의 목록표 팔레트(light: border/borderStrong/textSecondary/surfaceHover,
 * dark: 같은 이름의 다크 값)를 그대로 옮긴 것이다. 두 패키지가 서로를 참조하지 않아 값을 베껴 둔다 — 그쪽이 바뀌면 여기도 맞춘다.
 */
/**
 * 노션풍 선 색 하나(1.11.4) — 바깥 틀 · 머리줄 아래 · 칸 사이 선을 모두 이 색으로 그린다. 소비처가 표 밖의 선(달력 격자 등)도 같은 색으로 맞추게 내보낸다.
 * 1.11.3 에서 한 단계 진하게 했고(예전 #e6e6e3 · #dedddb 는 밝은 모니터에서 잘 안 보였다), 1.11.4 에서 두 단계를 하나로 합쳤다
 * (2026-11-03 사용자 지적 "머리 아래 선만 더 흐리다 — 통일").
 */

/** 칸 내용 — render 가 있으면 그것, format 이면 날짜 서식(1.15.0), 아니면 값 글. */
function cellContent<T>(column: DataColumn<T>, item: T, index: number, keepZero = false): React.ReactNode {
    if (column.render) return column.render(item, index);
    const raw = column.value ? column.value(item) : (item as any)[column.id];
    if (column.format) return formatVdtDate(raw, column.format);
    // 표 칸은 예전처럼 거짓 값(0 포함)을 빈칸으로, 폰 카드는 0 을 그대로(이전 동작 그대로).
    return keepZero ? String(raw ?? "") : String(raw || "");
}

/**
 * 노션풍 선 색(밝은 화면) — 1.24.0 에서 #d9d8d5 → #cccccc(업무함 2026-11-26 사용자 지시 "진한 쪽으로 맞춰" — 대시보드 틀(사이드바 · 머리) 선 #cccccc 와 한 색).
 * 업무함 앱 · @ehfuse/taskbox 가 이 값을 공용 선 색으로 가져다 쓴다 — 바꾸면 표 · 업무 · 앱 선이 함께 바뀐다.
 */
export const NOTION_LINE_COLOR = "#cccccc";
/** 어두운 화면의 노션풍 선 색. */
export const NOTION_LINE_COLOR_DARK = "#3b434e";

const NOTION_LIGHT = {
    bg: "#ffffff",
    border: NOTION_LINE_COLOR,
    borderStrong: NOTION_LINE_COLOR,
    headerColor: "#787774",
    hoverBg: "#f8f8f7",
    emptyColor: "#9b9a97",
    selectedBg: "#dbeafe",
    selectedBar: "#3b82f6",
};
/** 노션풍 종이 위아래 여백 — 좌우 기본(12px)과 같다. */
const NOTION_PADDING_Y = "12px";
const NOTION_DARK = {
    bg: "#1e1e1e",
    border: NOTION_LINE_COLOR_DARK,
    borderStrong: NOTION_LINE_COLOR_DARK,
    headerColor: "#a3adbb",
    hoverBg: "#272d36",
    emptyColor: "#7d8590",
    selectedBg: "rgba(59, 130, 246, 0.22)",
    selectedBar: "#60a5fa",
};

/** 바깥 스크롤일 때의 스크롤 상자 자리 — 굴리지 않는 평범한 상자(1.7.0) */
const PlainScroller = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>((props, ref) => <div {...props} ref={ref} />);
PlainScroller.displayName = "VdtPlainScroller";

/** 폰 목록으로 바꾸는 기본 폭 — MUI sm(600) 미만 */
const DEFAULT_MOBILE_QUERY = "(max-width:599.95px)";

/** 이 열이 머리 메뉴에 거르기 목록을 갖는지 — 값 목록과 바뀜 알림이 둘 다 있어야 한다. */
function hasColumnFilter<T>(col: DataColumn<T>): boolean {
    return Boolean(col.filterOptions && col.onFilterChange);
}

/**
 * 정렬 화살표 자리(1.10.4) — 칸 맞춤(align)으로 정한다. 표 꼴(variant)과 상관없이 같다(1.10.3 까지는 노션풍 CSS 에만 있어 기본 꼴 표는 화살표가 밖에 떠 잘렸다).
 * 왼쪽 맞춤: 머리글 오른쪽 안(상자 오른쪽 20px) · 오른쪽 맞춤: 머리글 왼쪽 안(상자 왼쪽 20px — 머리글 끝이 값 끝과 맞는다) ·
 * 가운데 맞춤: 머리글 묶음 밖(left 100%) — 호버 때만 보이니 묶음을 밀지 않고 묶음이 칸 가운데에 선다.
 */
function sortPlacement(align?: "left" | "center" | "right") {
    if (align === "right") return { box: { paddingLeft: "20px" }, label: { left: 0, marginLeft: 0 } };
    if (align === "center") return { box: {}, label: { left: "100%", marginLeft: "4px" } };
    return { box: { paddingRight: "20px" }, label: { left: "auto", right: 0, marginLeft: 0 } };
}

function VirtualDataTableComponent<T>({
    data,
    loading = false,
    columns: columnsProp,
    onRowClick,
    getRowId,
    selectedRowId,
    rowKeyNav,
    selectedRowSx: selectedRowSxProp,
    rowHeight: rowHeightProp,
    columnHeight: columnHeightProp,
    striped,
    rowDivider = true,
    onSort,
    onSortClear,
    onHeaderContextMenu,
    onLoadMore,
    sortBy,
    sortDirection,
    showPaper = true,
    paddingX: paddingXProp,
    paddingTop = 0,
    paddingBottom = 0,
    rowHoverColor: rowHoverColorProp,
    rowHoverOpacity: rowHoverOpacityProp,
    viewportBuffer,
    overscan,
    initialItemCount,
    scrollbars,
    emptyMessage = "NO DATA",
    autoHeight = false,
    LoadingComponent,
    showFooter,
    footerHeight,
    footerSx,
    variant = "default",
    borderColor,
    framed = true,
    headerTopBorder = false,
    scrollbarGutter = false,
    rowHeightMode = "fixed",
    tableLayout = "fixed",
    renderFullWidthRow,
    fullWidthRowSx,
    onRowContextMenu,
    pinnedRows,
    pinnedRowsMaxHeight,
    pinnedRowsSx,
    resetScrollOnDataChange = true,
    rowKeyFromId = false,
    onEndReached,
    colorMode,
    mobile,
    scrollParent,
    headerShadow = true,
    columnResize,
    columnWidths,
    onColumnWidthsChange,
    rowReorder,
    rowDrag,
    multiSelect,
    columnReorder,
    columnOrder,
    onColumnOrderChange,
}: VirtualDataTableProps<T>) {
    // 노션풍(variant="notion") — @ehfuse/taskbox 목록표와 같은 값이다. 기본값만 바꾸고 직접 준 prop 이 이긴다.
    const notion = variant === "notion";
    const muiTheme = useTheme();
    // colorMode 를 주면 앱 테마와 달리 이 표만 그 모드로 칠한다(앱은 밝은데 업무함만 어두운 경우).
    const baseNotionTokens = (colorMode ?? muiTheme.palette.mode) === "dark" ? NOTION_DARK : NOTION_LIGHT;
    // 바깥에서 선 색을 주면 틀 · 머리줄 · 칸 선 모두 그 색(1.11.3).
    const notionTokens = borderColor ? { ...baseNotionTokens, border: borderColor, borderStrong: borderColor } : baseNotionTokens;
    const hasPinnedRows = (pinnedRows?.length ?? 0) > 0;
    const columnHeight = columnHeightProp ?? (notion ? 40 : 56);
    // 노션풍 줄 높이 기본 44(1.22.0 — 아래선 1 포함 실측 45, 업무함 목록 표 기준 2026-11-19. 예전 48).
    const rowHeight = rowHeightProp ?? (notion ? 44 : 50);
    // 틀 없이(framed=false) 그릴 때는 바깥 상자가 이미 테두리를 둘렀다 — 좌우 여백 없이 표가 상자에 꽉 찬다.
    const paddingX = framed ? (paddingXProp ?? (notion ? "12px" : "1rem")) : 0;
    // 폰 목록(1.6.0) — 켠 표만, 화면이 좁을 때만 카드 줄로 그린다
    const mobileConfig = mobile === true ? {} : mobile || null;
    const mobileMatch = useMediaQuery(mobileConfig?.query ?? DEFAULT_MOBILE_QUERY, { noSsr: true });
    const mobileList = Boolean(mobileConfig) && mobileMatch;
    // 줄 끌어 옮기기(1.9.0) — 손잡이 열을 맨 앞에 끼운다. 표 상자 · 굴리는 요소 ref 는 아래에서 채워진다(끄는 동안에만 읽는다)
    const reorderBoxRef = useRef<HTMLDivElement | null>(null);
    const reorderScrollerRef = useRef<() => HTMLElement | null>(() => null);
    const dataLengthRef = useRef(data.length);
    dataLengthRef.current = data.length;
    // 줄 끌기(1.14.0) — 끌 때 최신 설정을 읽는다(줄 부품을 다시 만들지 않게 ref).
    const rowDragRef = useRef(rowDrag);
    rowDragRef.current = rowDrag;
    const rowDragOn = Boolean(rowDrag);

    // 여러 줄 고르기(1.16.0) — 고른 줄 id 와 Shift 범위의 기준 줄. 줄을 다시 그리지 않게 칠하기는 표 상자의 CSS 규칙으로 한다.
    // 1.17.0 — 줄 누름(onRowClick)이 있는 표는 기본으로 켠다(폰 목록은 Ctrl · Shift 가 없어 끈다 — mobileList 는 아래에서 정해져 클릭 처리 때 본다).
    const multiSelectOn = !mobileList && (multiSelect === undefined ? Boolean(onRowClick) : Boolean(multiSelect));
    const multiSelectRef = useRef<typeof multiSelect | true>(multiSelect);
    multiSelectRef.current = multiSelectOn ? (multiSelect ?? true) : false;
    const controlledPicked = multiSelect && typeof multiSelect === "object" && multiSelect.selected ? multiSelect.selected.map(String) : null;
    const [ownPicked, setPicked] = useState<string[]>([]);
    const picked = controlledPicked ?? ownPicked;
    const pickedRef = useRef<string[]>([]);
    pickedRef.current = picked;
    // 소비처가 쥔 선택(체크 칸 목록)은 그냥 클릭 · Esc · 목록 바뀜으로 비우지 않는다 — 체크해 둔 뒤 줄을 눌러 보기만 해도 체크가 사라지면 안 된다.
    const pickedControlledRef = useRef(false);
    pickedControlledRef.current = controlledPicked !== null;
    const pickAnchorRef = useRef<number>(-1);
    const dataRef = useRef(data);
    dataRef.current = data;
    const updatePicked = useCallback((next: string[]) => {
        setPicked(next);
        pickedRef.current = next;
        const cfg = multiSelectRef.current;
        if (cfg && typeof cfg === "object") cfg.onChange?.(next);
    }, []);
    // 목록에서 사라진 줄은 고른 것에서 뺀다(거르기 · 지우기).
    useEffect(() => {
        if (!pickedRef.current.length || pickedControlledRef.current) return;
        const ids = new Set(data.map((row, i) => String(getRowIdRef.current ? getRowIdRef.current(row, i) : i)));
        const kept = pickedRef.current.filter((id) => ids.has(id));
        if (kept.length !== pickedRef.current.length) updatePicked(kept);
    }, [data, updatePicked]);
    // Esc — 고른 것을 비운다.
    useEffect(() => {
        if (!multiSelectOn) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && pickedRef.current.length && !pickedControlledRef.current) updatePicked([]);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [multiSelectOn, updatePicked]);
    const { t: tDrag } = useI18n();
    const rowDragLabel = rowDrag?.label ?? tDrag("rowDragHandle");
    const reorder = useRowReorder<T>({
        config: rowReorder,
        tableBoxRef: reorderBoxRef,
        getScroller: () => reorderScrollerRef.current(),
        dataLengthRef,
        anyPinned: columnsProp.some((c) => c.pinned === "left"),
    });
    // 열 순서 바꾸기(1.12.0, 2026-11-14) — 폰 목록은 칸 하나라 끌기도 바꾼 순서도 쓰지 않는다(열 폭 끌기와 같다).
    const colReorderConfig = columnReorder === true ? {} : columnReorder || null;
    const colReorderOn = Boolean(colReorderConfig) && !mobileList;
    // 놓은 뒤 소비처가 새 순서를 넘겨 줄 때까지 쥐는 값 — 소비처가 순서를 넘기지 않으면 이것이 곧 표 안 기억이다.
    const [localOrder, setLocalOrder] = useState<string[] | null>(null);
    useEffect(() => {
        setLocalOrder(null);
    }, [columnOrder]);
    const activeOrder = colReorderOn ? (localOrder ?? columnOrder ?? null) : null;
    const orderedColumns = useMemo(() => applyColumnOrder(columnsProp, activeOrder), [columnsProp, activeOrder]);
    const orderedColumnsRef = useRef(orderedColumns);
    orderedColumnsRef.current = orderedColumns;
    const onColumnOrderChangeRef = useRef(onColumnOrderChange);
    onColumnOrderChangeRef.current = onColumnOrderChange;
    const colReorderBoxRef = useRef<HTMLDivElement | null>(null);
    const colReorder = useColumnReorder<T>({
        on: colReorderOn,
        config: colReorderConfig,
        tableBoxRef: colReorderBoxRef,
        columnsRef: orderedColumnsRef,
        onCommit: useCallback((order: string[]) => {
            setLocalOrder(order);
            onColumnOrderChangeRef.current?.(order);
        }, []),
    });
    const columns = useMemo(() => {
        // 첫 칸이 날짜 칸(format "date" · "datetime")이면 폭 160 고정(1.15.0 — 2026-11-17 사용자 지정, 번호 칸 대신 날짜가 첫 칸인 상담 목록 등).
        // 줄 끌기 손잡이 자리(왼쪽 24)까지 들어가는 폭이고, 끌어 바꾸지 못한다(resizable: false — 남는 폭은 다른 열이 나눈다).
        const first = orderedColumns[0];
        const fixed =
            first && (first.format === "date" || first.format === "datetime")
                ? [{ ...first, width: FIRST_DATE_COLUMN_WIDTH, resizable: false as const }, ...orderedColumns.slice(1)]
                : orderedColumns;
        // 가운데 맞춤 첫 칸(체크 칸 등) + 줄 끌기(1.20.0 — 2026-11-17 사용자 지적 "첫 칸이 체크박스일 때 드래그 핸들 위치가 애매") — 손잡이 자리(왼쪽 24)만큼 칸을 넓힌다.
        // 넓히지 않으면 52 칸 가운데의 체크 상자가 손잡이와 겹쳤다. 머리 칸도 같은 여백이라 전체 고르기 상자와 줄이 맞는다.
        const lane = rowDragOn && fixed[0] && fixed[0].align === "center" && typeof fixed[0].width === "number" && fixed[0].cellPadding === undefined;
        const laned = lane ? [{ ...fixed[0], width: (fixed[0].width as number) + ROW_DRAG_LANE, resizable: false as const }, ...fixed.slice(1)] : fixed;
        return reorder.handleColumn ? [reorder.handleColumn, ...laned] : laned;
    }, [reorder.handleColumn, orderedColumns, rowDragOn]);
    /** 손잡이 자리만큼 넓힌 첫 칸의 id(없으면 null) — 머리 · 본문 칸이 같은 여백을 쓴다. */
    const dragLaneId = rowDragOn && !reorder.handleColumn && columns[0] && columns[0].align === "center" && columns[0].cellPadding === undefined && typeof columns[0].width === "number" ? String(columns[0].id) : null;
    // 열 수 — 표 부품 안(spacer 행 colSpan)에서 읽는다(부품을 다시 만들지 않게, 1.14.1).
    const columnCountRef = useRef(columns.length);
    columnCountRef.current = columns.length;
    // 바깥 스크롤(1.7.0) — 페이지가 굴리고 표는 그 스크롤에 맞춰 보이는 줄만 그린다(높이는 내용만큼)
    const external = Boolean(scrollParent);
    // 데이터가 바뀔 때 맨 위로 올리는 효과가 읽는다(1.21.1) — 바깥 스크롤이면 그 요소.
    const scrollParentRef = useRef<HTMLElement | null>(null);
    scrollParentRef.current = external ? (scrollParent as HTMLElement | null) : null;
    // 높이를 내용에 맡기는가 — autoHeight(가상화 없음) · 바깥 스크롤(가상화 있음)
    const sizeAuto = autoHeight || external;
    // 카드 줄은 내용만큼 높아진다(rowHeight 는 최소 높이)
    const autoRowHeight = rowHeightMode === "auto" || mobileList;
    // 호버는 단색(불투명) — 기본 모양의 반투명 검정은 흰 종이 위에서 회색이 아니라 탁한 색으로 보인다.
    // 끝 칸 스크롤바 자리(scrollbarGutter, 1.11.1) — 끝 칸 오른쪽 여백 = 원래 칸 여백 + 스크롤바 폭.
    const gutterPx =
        typeof scrollbarGutter === "number"
            ? scrollbarGutter
            : scrollbarGutter
              ? (Number((scrollbars as { thumb?: { width?: number } } | undefined)?.thumb?.width) || 8) + 8
              : 0;
    const gutterSx =
        gutterPx > 0
            ? {
                  "& thead tr th:last-of-type:not([data-vdt-pad]), & tbody tr td:last-of-type:not([data-vdt-pad])": {
                      paddingRight: `${(notion ? 14 : 16) + gutterPx}px !important`,
                  },
              }
            : {};
    const rowHoverColor = rowHoverColorProp ?? (notion ? notionTokens.hoverBg : undefined);
    const rowHoverOpacity = rowHoverOpacityProp ?? (notion ? 1 : undefined);
    const defaultViewportBufferTop = Math.max(rowHeight * 12, 480);
    const defaultViewportBufferBottom = Math.max(rowHeight * 12, 480);
    const viewportBufferTop =
        typeof viewportBuffer === "number"
            ? viewportBuffer
            : (viewportBuffer?.top ?? defaultViewportBufferTop);
    const viewportBufferBottom =
        typeof viewportBuffer === "number"
            ? viewportBuffer
            : (viewportBuffer?.bottom ?? defaultViewportBufferBottom);
    const defaultOverscanMain = Math.max(rowHeight * 8, 420);
    const defaultOverscanReverse = Math.max(rowHeight * 10, 520);
    const virtuosoOverscan =
        typeof overscan === "number"
            ? overscan
            : {
                  main: overscan?.main ?? defaultOverscanMain,
                  reverse: overscan?.reverse ?? defaultOverscanReverse,
              };
    const estimatedItemHeight = rowHeight + (rowDivider ? 1 : 0);

    // 선택 행 하이라이트는 selectedRowSx 가 객체(또는 미지정)면 CSS 셀렉터로 처리한다.
    // 컨테이너 sx 에 `tr[data-row-id="..."]` 규칙을 넣으면 selectedRowId 변경 시 components/행을
    // 재렌더하지 않고(컨테이너 1개만 갱신) CSS 로만 강조돼 row 클릭 반응이 즉각적이다.
    // 함수형 selectedRowSx(행마다 동적)는 CSS 로 표현 불가하므로 기존 per-row 경로를 유지한다.
    // 노션풍은 선택 줄 모양을 기본으로 갖는다 — 옅은 파란 바탕 + 왼쪽 파란 띠 3px(목록 표의 "지금 열어 둔 줄").
    // 띠는 줄(tr)의 그림자가 브라우저마다 그려지지 않아 첫 칸 안쪽 그림자로 긋는다. 고정 열 칸은 제 바탕을 칠하므로 같은 색을 준다.
    const notionSelectedSx = useMemo(
        () =>
            notion
                ? {
                      backgroundColor: notionTokens.selectedBg,
                      "& > td:first-of-type": { boxShadow: `inset 3px 0 0 ${notionTokens.selectedBar}` },
                      "& > td[data-vdt-pinned]": { backgroundColor: notionTokens.selectedBg },
                  }
                : undefined,
        [notion, notionTokens],
    );
    const selectedRowSx = selectedRowSxProp ?? notionSelectedSx;
    const useCssRowHighlight = !selectedRowSx || typeof selectedRowSx !== "function";
    const selectedRowCssSx = useMemo<Record<string, unknown> | null>(() => {
        if (
            !useCssRowHighlight ||
            selectedRowId === null ||
            selectedRowId === undefined ||
            !selectedRowSx
        ) {
            return null;
        }
        const escaped = String(selectedRowId).replace(/["\\]/g, "\\$&");
        return {
            [`& tbody tr[data-row-id="${escaped}"]`]: selectedRowSx,
        };
    }, [useCssRowHighlight, selectedRowId, selectedRowSx]);

    // 여러 줄 고르기로 고른 줄의 바탕(1.16.0) — 지금 열어 둔 줄(왼쪽 띠)과 구분되게 바탕만 칠한다.
    const pickedCssSx = useMemo<Record<string, unknown> | null>(() => {
        if (!picked.length) return null;
        const bg = notion ? notionTokens.selectedBg : muiTheme.palette.action.selected;
        const selector = picked.map((id) => `& tbody tr[data-row-id="${String(id).replace(/["\\]/g, "\\$&")}"]`).join(", ");
        return { [selector]: { backgroundColor: bg, "& > td[data-vdt-pinned]": { backgroundColor: bg } } };
    }, [picked, notion, notionTokens, muiTheme]);

    const isDev =
        typeof window !== "undefined" &&
        (window.location.hostname === "localhost" ||
            window.location.hostname === "127.0.0.1");

    const [perfDebugEnabled] = useState(() => {
        if (typeof window === "undefined") {
            return false;
        }
        return window.localStorage.getItem("vdt-perf-debug") === "1";
    });
    const perfStatsRef = useRef({
        wheelEvents: 0,
        wheelInputPx: 0,
        wheelHandlerMs: 0,
        wheelRafFlushes: 0,
        wheelRafMs: 0,
        rangeChangedCalls: 0,
        rangeChangedMs: 0,
        rowContentCalls: 0,
        rowContentMs: 0,
        rowContentMaxMs: 0,
        cellRenderCalls: 0,
        cellRenderMs: 0,
        cellRenderMaxMs: 0,
    });

    // 누적된 성능 통계를 콘솔에 주기적으로 출력한다.
    const flushPerfStats = useCallback(
        (reason: string) => {
            if (!perfDebugEnabled) {
                return;
            }
            const stats = perfStatsRef.current;
            const hasData =
                stats.wheelEvents > 0 ||
                stats.rangeChangedCalls > 0 ||
                stats.rowContentCalls > 0 ||
                stats.cellRenderCalls > 0;
            if (!hasData) {
                return;
            }

            const rowAvgMs =
                stats.rowContentCalls > 0
                    ? stats.rowContentMs / stats.rowContentCalls
                    : 0;
            const cellAvgMs =
                stats.cellRenderCalls > 0
                    ? stats.cellRenderMs / stats.cellRenderCalls
                    : 0;

            console.log("[VDT perf]", {
                reason,
                wheel: {
                    events: stats.wheelEvents,
                    inputPx: Math.round(stats.wheelInputPx),
                    handlerMs: Number(stats.wheelHandlerMs.toFixed(2)),
                    rafFlushes: stats.wheelRafFlushes,
                    rafMs: Number(stats.wheelRafMs.toFixed(2)),
                },
                rangeChanged: {
                    calls: stats.rangeChangedCalls,
                    totalMs: Number(stats.rangeChangedMs.toFixed(2)),
                },
                rowContent: {
                    calls: stats.rowContentCalls,
                    totalMs: Number(stats.rowContentMs.toFixed(2)),
                    avgMs: Number(rowAvgMs.toFixed(3)),
                    maxMs: Number(stats.rowContentMaxMs.toFixed(3)),
                },
                cellRender: {
                    calls: stats.cellRenderCalls,
                    totalMs: Number(stats.cellRenderMs.toFixed(2)),
                    avgMs: Number(cellAvgMs.toFixed(3)),
                    maxMs: Number(stats.cellRenderMaxMs.toFixed(3)),
                },
            });

            perfStatsRef.current = {
                wheelEvents: 0,
                wheelInputPx: 0,
                wheelHandlerMs: 0,
                wheelRafFlushes: 0,
                wheelRafMs: 0,
                rangeChangedCalls: 0,
                rangeChangedMs: 0,
                rowContentCalls: 0,
                rowContentMs: 0,
                rowContentMaxMs: 0,
                cellRenderCalls: 0,
                cellRenderMs: 0,
                cellRenderMaxMs: 0,
            };
        },
        [perfDebugEnabled],
    );

    useEffect(() => {
        if (!perfDebugEnabled || typeof window === "undefined") {
            return;
        }

        console.log("[VDT perf] enabled (localStorage vdt-perf-debug=1)");

        const intervalId = window.setInterval(() => {
            flushPerfStats("interval");
        }, 1500);

        return () => {
            window.clearInterval(intervalId);
            flushPerfStats("cleanup");
        };
    }, [flushPerfStats, perfDebugEnabled]);

    // 각 테이블 인스턴스별로 Scroller 컴포넌트 생성 (scrollbars, paddingX를 초기값으로 고정)
    const VirtuosoScroller = useMemo(
        () =>
            forwardRef<HTMLDivElement, any>((props, ref) => {
                const scrollContainerRef = useRef<HTMLElement | null>(null);
                const wheelDeltaRef = useRef(0);
                const wheelRafRef = useRef<number | null>(null);

                // 휠 이벤트를 직접 제어해 브라우저 smooth-scroll 보간 없이 즉시 scrollTop 반영
                useEffect(() => {
                    const el = scrollContainerRef.current;
                    if (!el) return;

                    // 휠 델타를 프레임 단위로 합산 반영해 과도한 scrollTop 갱신을 줄인다.
                    const handleWheel = (e: WheelEvent) => {
                        const wheelStart = perfDebugEnabled
                            ? performance.now()
                            : 0;
                        // 가로 휠(트랙패드 옆 밀기 · Shift+휠)은 브라우저에 맡긴다 — 아래에서 세로로만 옮기므로 막으면
                        // 열이 많은 표(tableLayout="auto")를 옆으로 밀 수 없다.
                        if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
                            return;
                        }
                        // 머리 아래 고정 줄 영역(pinnedRows)처럼 안에서 따로 굴리는 상자 위에서는 그 상자를 먼저 굴린다 —
                        // 여기서 막으면 그 영역의 6번째 줄부터는 볼 방법이 없다. 끝에 닿았으면 본문을 굴린다.
                        const inner = (e.target as HTMLElement | null)?.closest?.("[data-vdt-inner-scroll]") as HTMLElement | null;
                        if (inner && el.contains(inner)) {
                            const canScroll =
                                e.deltaY < 0
                                    ? inner.scrollTop > 0
                                    : inner.scrollTop + inner.clientHeight < inner.scrollHeight - 1;
                            if (canScroll) return;
                        }
                        e.preventDefault();
                        let delta = e.deltaY;
                        // deltaMode 1 = 라인 단위, 2 = 페이지 단위 변환
                        if (e.deltaMode === 1) {
                            delta *= 40;
                        } else if (e.deltaMode === 2) {
                            delta *= el.clientHeight;
                        }

                        if (perfDebugEnabled) {
                            perfStatsRef.current.wheelEvents += 1;
                            perfStatsRef.current.wheelInputPx += delta;
                        }

                        wheelDeltaRef.current += delta;
                        if (wheelRafRef.current !== null) {
                            return;
                        }

                        wheelRafRef.current = requestAnimationFrame(() => {
                            const rafStart = perfDebugEnabled
                                ? performance.now()
                                : 0;
                            const maxStep = Math.max(
                                el.clientHeight * 0.4,
                                160,
                            );
                            const batchedDelta = Math.max(
                                -maxStep,
                                Math.min(maxStep, wheelDeltaRef.current),
                            );
                            wheelDeltaRef.current = 0;
                            wheelRafRef.current = null;
                            if (batchedDelta !== 0) {
                                el.scrollTop += batchedDelta;
                            }
                            if (perfDebugEnabled) {
                                perfStatsRef.current.wheelRafFlushes += 1;
                                perfStatsRef.current.wheelRafMs +=
                                    performance.now() - rafStart;
                            }
                        });

                        if (perfDebugEnabled) {
                            perfStatsRef.current.wheelHandlerMs +=
                                performance.now() - wheelStart;
                        }
                    };

                    el.addEventListener("wheel", handleWheel, {
                        passive: false,
                    });
                    return () => {
                        el.removeEventListener("wheel", handleWheel);
                        if (wheelRafRef.current !== null) {
                            cancelAnimationFrame(wheelRafRef.current);
                            wheelRafRef.current = null;
                        }
                        wheelDeltaRef.current = 0;
                    };
                }, []);

                return (
                    <OverlayScrollbar
                        detectInnerScroll={true}
                        track={OVERLAY_SCROLLBAR_TRACK_CONFIG}
                        {...scrollbars}
                    >
                        <TableContainer
                            component={Box}
                            {...props}
                            ref={(node) => {
                                scrollContainerRef.current =
                                    node as HTMLElement;
                                if (typeof ref === "function") {
                                    ref(node as HTMLDivElement);
                                } else if (ref) {
                                    ref.current = node as HTMLDivElement;
                                }
                            }}
                            sx={{
                                userSelect: "auto",
                                WebkitUserSelect: "auto",
                                position: "relative",
                                width: "100%",
                                height: "100%",
                                overflow: "auto",
                                display: "flex",
                                flexDirection: "column",
                                scrollbarWidth: "none",
                                msOverflowStyle: "none",
                                // 깜박임 방지를 위한 GPU 가속
                                transform: "translateZ(0)",
                                backfaceVisibility: "hidden",
                                willChange: "scroll-position",
                                "&::-webkit-scrollbar": {
                                    display: "none",
                                },
                                "& .MuiTable-root": {
                                    // 노션풍은 좌우 여백을 종이(Paper/Box) 쪽에 준다 — 테두리가 여백 안쪽에 그려져야 한다.
                                    paddingRight: notion ? 0 : paddingX,
                                    // 숫자는 px 로 준다 — sx 에 숫자를 그대로 넣으면 MUI 가 간격 단위(×8)로 읽어 106 이 848px 가 됐다(1.7.1 · 글은 그대로 1.7.2)
                                    paddingTop: typeof paddingTop === "number" ? `${paddingTop}px` : paddingTop,
                                    paddingBottom: typeof paddingBottom === "number" ? `${paddingBottom}px` : paddingBottom,
                                },
                            }}
                        />
                    </OverlayScrollbar>
                );
            }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [], // 빈 배열: 최초 마운트 시에만 생성, scrollbars, paddingX, paddingTop, paddingBottom, notion 은 클로저로 고정
    );

    // Striped row 배경색 계산
    const stripedRowColor = useMemo(() => {
        if (striped === true) {
            return "#f5f5f5"; // 기본 회색
        } else if (typeof striped === "string") {
            return striped; // 사용자 지정 색상
        }
        return undefined; // 배경색 없음
    }, [striped]);

    // 로딩 상태 관리 (원본 방식)
    const [internalLoading, setInternalLoading] = useState(loading);

    // 테이블 재마운트를 위한 키 (데이터가 비워지면 재마운트)
    const [tableKey, setTableKey] = useState(0);

    // 로딩 상태 변경 감지
    useEffect(() => {
        if (loading) {
            // 로딩이 시작되면 즉시 표시
            setInternalLoading(true);
        }
        // 로딩이 끝나도 internalLoading은 handleLoadingComplete에서만 false로 설정
        // LoadingProgress에서는 visible={false}로 페이드아웃을 시작함
    }, [loading]);

    // 로딩 완료 핸들러 - LoadingProgress의 페이드아웃이 완료된 후 호출됨
    const handleLoadingComplete = useCallback(() => {
        setInternalLoading(false);
    }, []);

    // 로딩 오버레이 표시 조건
    const shouldShowLoading = internalLoading;

    // 더보기 로딩 여부 (데이터가 있고 로딩 중이면 더보기 로딩)
    const isLoadMoreLoading = loading && data.length > 0;

    // 무한 스크롤 로딩 상태 (기존 VirtualDataTable 방식)
    const isLoadingMoreRef = useRef(false);
    // 직전에 loadMore 를 요청한 시점의 데이터 길이. 요청 후 길이가 늘지 않았다면
    // (= 서버에 더 이상 데이터 없음) 같은 길이로는 다시 요청하지 않아, 바닥에서
    // endReached ↔ onLoadMore 가 무한 반복되는 것을 막는다.
    const lastLoadMoreLengthRef = useRef<number>(-1);
    const virtuosoRef = useRef<any>(null); // TableVirtuoso ref
    // 줄들이 스크롤 영역보다 긴가 — 길면 맨 끝 줄이 틀 바닥에 닿으므로 그 줄의 아래선을 뺀다(아래 노션 스타일).
    const scrollerElRef = useRef<HTMLElement | null>(null);
    // 머리 줄 그림자(1.25.0) — 스크롤 상자가 내려가 있으면 표 상자에 data-vdt-head-lifted 를 단다(React 는 다시 그리지 않는다). 그림자는 sx 가 그린다.
    const headShadowValue =
        headerShadow === false ? null : typeof headerShadow === "string" ? headerShadow : muiTheme.palette.mode === "dark" ? "0 3px 6px -2px rgba(0, 0, 0, 0.6)" : "0 3px 6px -2px rgba(15, 23, 42, 0.16)";
    useEffect(() => {
        const box = tableBoxRef.current;
        if (!box) return;
        const target = external ? (scrollParent as HTMLElement | null) : autoHeight ? null : scrollerElRef.current;
        if (!headShadowValue || !target) {
            box.removeAttribute("data-vdt-head-lifted");
            return;
        }
        const update = () => {
            // 바깥 스크롤은 페이지가 굴러 표 윗변이 스크롤 상자 윗변보다 올라가야(머리가 걸려 서야) 그림자.
            const lifted = external ? box.getBoundingClientRect().top < target.getBoundingClientRect().top - 0.5 : target.scrollTop > 0;
            if (lifted !== box.hasAttribute("data-vdt-head-lifted")) {
                if (lifted) box.setAttribute("data-vdt-head-lifted", "");
                else box.removeAttribute("data-vdt-head-lifted");
            }
        };
        update();
        target.addEventListener("scroll", update, { passive: true });
        return () => target.removeEventListener("scroll", update);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [headShadowValue, external, scrollParent, autoHeight, tableKey, mobileList]);
    const [listOverflows, setListOverflows] = useState(false);
    const checkListOverflow = useCallback(() => {
        const el = scrollerElRef.current;
        if (el) setListOverflows(el.scrollHeight > el.clientHeight + 1);
    }, []);
    useEffect(() => {
        const el = scrollerElRef.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver(() => checkListOverflow());
        observer.observe(el);
        // 안쪽 내용 상자도 본다(1.22.1).
        if (el.firstElementChild) observer.observe(el.firstElementChild);
        return () => observer.disconnect();
    }, [checkListOverflow, autoHeight]);
    // 줄 수가 바뀌거나 처음 그린 뒤에 한 번 더 잰다(1.22.1) — 화면을 준비하는 동안(영역이 아직 작을 때) 잰 "넘침" 이 남아
    // 세로 스크롤이 없는데도 마지막 줄 아래선이 빠진 채였다(업무함 점검표 · 서류함 2026-11-22). 다음 프레임 · 조금 뒤 두 번 잰다.
    useEffect(() => {
        const frame = window.requestAnimationFrame(() => checkListOverflow());
        const timer = window.setTimeout(() => checkListOverflow(), 300);
        return () => {
            window.cancelAnimationFrame(frame);
            window.clearTimeout(timer);
        };
    }, [data.length, checkListOverflow]);

    // 소비처가 인라인으로 넘기는 콜백(onRowClick/getRowId)은 매 렌더마다 identity 가 바뀐다.
    // 이를 ref 로 잡아 두면 VirtuosoTableComponents(memo)를 재생성하지 않아도 최신 콜백을 쓸 수 있어,
    // 검색/필터로 부모가 리렌더돼도 행(및 이미지)이 리마운트되지 않는다(사진 깜빡임 방지).
    const onRowClickRef = useRef(onRowClick);
    onRowClickRef.current = onRowClick;
    const getRowIdRef = useRef(getRowId);
    getRowIdRef.current = getRowId;
    const onRowContextMenuRef = useRef(onRowContextMenu);
    onRowContextMenuRef.current = onRowContextMenu;
    const onEndReachedRef = useRef(onEndReached);
    onEndReachedRef.current = onEndReached;
    // 고정 줄(pinnedRows)은 머리 안에 그리는데 머리 내용이 줄 부품보다 먼저 만들어진다 — 줄 부품은 ref 로 늦게 잡는다.
    const rowComponentRef = useRef<React.ComponentType<any> | null>(null);

    // 열 폭 끌어 바꾸기(1.8.0) — 폰 목록은 칸 하나라 열 폭이 없어 손잡이도 바꾼 폭도 쓰지 않는다.
    const resizeConfig = columnResize === true ? {} : columnResize || null;
    const resizeOn = Boolean(resizeConfig) && !mobileList;
    const resizeMinDefault = resizeConfig?.minWidth ?? 48;
    // 놓은 뒤 소비처가 새 폭을 넘겨 줄 때까지 쥐는 값 — 저장이 늦어도 놓은 폭이 옛 폭으로 튀지 않게. 소비처가 폭을 넘기지 않으면 이것이 곧 표 안 기억이다.
    const [localWidths, setLocalWidths] = useState<VDTColumnWidths | null>(null);
    useEffect(() => {
        setLocalWidths(null);
    }, [columnWidths]);
    const activeWidths: VDTColumnWidths = resizeOn ? (localWidths ?? columnWidths ?? EMPTY_WIDTHS) : EMPTY_WIDTHS;
    const activeWidthsRef = useRef(activeWidths);
    activeWidthsRef.current = activeWidths;
    const onColumnWidthsChangeRef = useRef(onColumnWidthsChange);
    onColumnWidthsChangeRef.current = onColumnWidthsChange;
    const columnsRef = useRef(columns);
    columnsRef.current = columns;
    const tableBoxRef = useRef<HTMLDivElement | null>(null);
    // 끌어 옮기기(1.9.0)의 자동 스크롤이 굴릴 요소 — 바깥 스크롤이면 그것, 아니면 표의 스크롤러(autoHeight 는 null → 가까운 굴리는 조상 · 문서)
    reorderScrollerRef.current = () => (external ? (scrollParent as HTMLElement | null) : autoHeight ? null : scrollerElRef.current);

    /**
     * 바꾼 폭 → 표 상자의 CSS 변수. 칸 폭은 --vdt-cw-열순번, 표 최소 폭은 --vdt-tmin, 모든 열 폭이 정해졌으면 표 폭 --vdt-tw.
     * 표 폭을 100% 로 두면 모든 열이 숫자일 때 남는 폭이 열마다 나눠져 끈 폭과 그려진 폭이 어긋난다 — 그때는 표를 열 폭 합으로 세운다.
     * 남는 폭을 갖는 열(width 없음)이 있으면 표 최소 폭에 그 열의 최소 폭을 넣는다 — 옆 열을 넓히다 0 으로 접히지 않게.
     */
    /**
     * 남는 폭을 받을 열(1.13.2) — 모든 열이 숫자 폭이면 표(100%)의 남는 폭을 브라우저가 열마다 나눠, 폭을 못 바꾸는 열(resizable: false — 번호 칸)까지 넓어졌다
     * (고객 목록에서 상세를 열어 열을 접으면 번호 칸이 커짐 — 사용자 지적). 그때는 폭을 바꿀 수 있는 마지막 열 하나만 남는 폭을 받는다(제 폭은 최소 폭으로).
     */
    const absorbIndex = useMemo(() => {
        if (!columns.length || !columns.every((col) => typeof col.width === "number") || !columns.some((col) => col.resizable === false)) return -1;
        for (let i = columns.length - 1; i >= 0; i -= 1) if (columns[i].resizable !== false) return i;
        return -1;
    }, [columns]);

    /**
     * 남는 폭 나누기(1.13.4) — 폭을 못 바꾸는 열(번호)은 제 px 그대로 두고, 나머지 열이 틀의 남는 폭을 제 폭 비율대로 나눠 갖는다
     * (사용자 지적 "번호는 px 고정이고 나머지는 늘어나야지 — 마지막 칸만 넓어진다"). 배율은 표 상자의 CSS 변수 --vdt-fs 하나라
     * 틀 폭이 바뀌어도 칸을 다시 그리지 않는다. 남는 폭이 없으면 1(표가 열 폭 합으로 서고 옆으로 민다).
     */
    const [flexScale, setFlexScale] = useState(1);
    // 그리기 전에 잰다(1.14.3) — useEffect 면 열이 바뀐 화면(분할을 열어 열을 접음)이 지난 배율로 한 번 그려져 표가 틀보다 넓어지고
    // 줄이 개행됐다가 돌아왔다(사용자 지적 "분할 열 때 목록이 흔들린다"). 틀 폭 변화(ResizeObserver)는 변수를 상자에 바로 적어 한 프레임 늦지 않게 한다.
    useLayoutEffect(() => {
        const box = tableBoxRef.current;
        if (absorbIndex < 0 || !box || typeof ResizeObserver === "undefined") return;
        const fixedSum = columns.reduce((sum, col) => sum + (col.resizable === false ? (col.width as number) : 0), 0);
        const flexSum = columns.reduce((sum, col) => sum + (col.resizable === false ? 0 : (col.width as number)), 0);
        const measure = () => {
            const avail = box.clientWidth;
            const next = flexSum > 0 && avail > 0 ? Math.max(1, Math.floor(((avail - fixedSum) / flexSum) * 1000) / 1000) : 1;
            box.style.setProperty("--vdt-fs", String(next));
            setFlexScale((prev) => (Math.abs(prev - next) > 0.001 ? next : prev));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(box);
        return () => observer.disconnect();
    }, [absorbIndex, columns]);

    const computeResizeVars = useCallback(
        (widths: VDTColumnWidths): Record<string, string> => {
            const vars: Record<string, string> = {};
            let changed = false;
            let allFixed = true;
            let minSum = 0;
            let fixedSum = 0;
            columns.forEach((col, index) => {
                // 폭을 바꿀 수 없는 열(resizable: false, 1.13.0)은 넘겨받은 폭을 쓰지 않는다 — 예전에 바꿔 저장된 폭이 남아 있어도 늘 width.
                const w = col.resizable === false ? undefined : widths[String(col.id)];
                // 남는 폭을 갖는 열(width 없음)은 바꾼 폭을 "최소 폭" 으로만 쓴다(1.13.1) — 고정 폭으로 박으면 모든 열이 숫자가 되어
                // 표가 열 폭 합으로 서고, 열 몇 개를 접은 화면(분할 보기 등)에서 표 오른쪽이 비었다. 이제 그 열이 남는 폭을 채우고,
                // 바꾼 폭은 표 최소 폭에 들어가 그보다 좁아지지 않는다.
                const flexible = typeof col.width !== "number" || index === absorbIndex;
                if (flexible && typeof w === "number" && Number.isFinite(w) && w > 0) {
                    allFixed = false;
                    minSum += Math.max(col.minWidth ?? resizeMinDefault, Math.round(w));
                    changed = true;
                    return;
                }
                if (typeof w === "number" && Number.isFinite(w) && w > 0) {
                    const cw = Math.max(col.minWidth ?? resizeMinDefault, Math.round(w));
                    vars[`--vdt-cw-${index}`] = `${cw}px`;
                    changed = true;
                    minSum += cw;
                    fixedSum += cw;
                } else if (index === absorbIndex) {
                    allFixed = false;
                    minSum += col.width as number;
                } else if (typeof col.width === "number") {
                    minSum += col.width;
                    fixedSum += col.width;
                } else {
                    allFixed = false;
                    minSum += col.minWidth ?? resizeMinDefault;
                }
            });
            if (changed) {
                vars["--vdt-tmin"] = `${minSum}px`;
                if (allFixed) vars["--vdt-tw"] = `${fixedSum}px`;
            }
            return vars;
        },
        [columns, resizeMinDefault, absorbIndex],
    );
    const computeResizeVarsRef = useRef(computeResizeVars);
    computeResizeVarsRef.current = computeResizeVars;
    const resizeVars = useMemo(
        () => (resizeOn ? computeResizeVars(activeWidths) : null),
        [resizeOn, computeResizeVars, activeWidths],
    );

    /**
     * 칸 폭 style. 끌어 바꾸기를 켜면 표 상자의 CSS 변수를 먼저 본다 — 끄는 동안 칸을 다시 그리지 않고 변수 하나로 머리 · 본문 · 합계 칸이 함께 바뀐다.
     * 변수가 없으면 원래 폭(없으면 auto)이다.
     */
    const colWidthStyle = useCallback(
        (col: DataColumn<T>, index: number, minWidth: string | number | undefined): React.CSSProperties => {
            const name = `--vdt-cw-${index}`;
            if (index === absorbIndex) {
                // 남는 폭을 받는 열 — 폭은 비우고(auto) 제 폭 · 끌어 바꾼 폭을 최소 폭으로.
                if (!resizeOn) return { minWidth: col.width };
                return { minWidth: `var(${name}, ${cssPx(col.width)})` };
            }
            // 남는 폭 나누기(1.13.4) — 폭을 바꿀 수 있는 열은 제 폭 × 배율(--vdt-fs), 최소는 제 폭. 끌어 바꾼 폭(--vdt-cw-n)이 있으면 그것.
            if (absorbIndex >= 0 && col.resizable !== false && typeof col.width === "number") {
                const scaled = `calc(${col.width}px * var(--vdt-fs, 1))`;
                if (!resizeOn) return { width: scaled, minWidth: col.width };
                return { width: `var(${name}, ${scaled})`, minWidth: `var(${name}, ${col.width}px)` };
            }
            if (!resizeOn) return { width: col.width, minWidth };
            const w = cssPx(col.width);
            const m = cssPx(minWidth);
            return {
                width: w !== undefined ? `var(${name}, ${w})` : `var(${name})`,
                minWidth: m !== undefined ? `var(${name}, ${m})` : `var(${name})`,
            };
        },
        [resizeOn, absorbIndex],
    );

    // 고정 열(pinned: "left")이 붙을 왼쪽 자리 — 앞쪽 고정 열 폭의 합. 고정 열이 아니면 없다.
    // 끌어 바꾸기를 켜면 앞 열 폭이 CSS 변수라 합도 calc 로 둔다.
    const pinnedLeft = useMemo(() => {
        const map = new Map<string, number | string>();
        let left = 0;
        const parts: string[] = [];
        columns.forEach((col, index) => {
            if (col.pinned !== "left") return;
            map.set(String(col.id), resizeOn && parts.length > 0 ? `calc(${parts.join(" + ")})` : left);
            const w = typeof col.width === "number" ? col.width : 0;
            left += w;
            parts.push(`var(--vdt-cw-${index}, ${w}px)`);
        });
        return map;
    }, [columns, resizeOn]);
    // 표 최소 폭 — minWidth 를 준 열이 있거나 남는 폭을 받는 열(absorbIndex)이 있을 때. 열마다 width(숫자) 또는 minWidth 의 합이고, 틀이 좁으면 가로로 민다.
    // 남는 폭을 받는 열은 폭을 비워(auto) 두므로, 표 최소 폭에 제 폭이 들지 않으면 틀이 좁을 때 그 열이 0 이 되어 글이 칸 밖으로 꺾였다(1.13.3 — 고객 목록 마지막 "최근 방문").
    const tableMinWidth = useMemo(() => {
        if (absorbIndex < 0 && !columns.some((col) => typeof col.minWidth === "number")) return undefined;
        return columns.reduce(
            (sum, col) =>
                sum + (typeof col.width === "number" ? col.width : typeof col.minWidth === "number" ? col.minWidth : 0),
            0,
        );
    }, [columns, absorbIndex]);
    /** 고정 열 칸의 sticky 자리. 머리 칸은 본문 고정 칸보다 위(zIndex 3)에 선다. */
    const pinnedStyle = useCallback(
        (col: DataColumn<T>, head: boolean): React.CSSProperties => {
            const left = pinnedLeft.get(String(col.id));
            if (left === undefined) return {};
            return { position: "sticky", left, zIndex: head ? 3 : 1 };
        },
        [pinnedLeft],
    );
    // truthiness 가 바뀌면(클릭 가능 여부) hover/cursor 스타일이 달라지므로 deps 에는 boolean 만 넣는다.
    const hasRowClick = !!onRowClick;

    // ↑ · ↓ 로 연 줄 옮기기(1.23.0) — 마지막으로 누른 표가 키를 받는다. 포커스에 기대지 않는다:
    // 줄을 눌러도 포커스가 body 에 남는 화면이 있다(상세 패널이 열리며 포커스를 건드리는 곳 — 업무함 임대 계약 목록에서 실측).
    // 표 안을 누르면 켜지고 표 밖(상세 패널 · 사이드바 등)을 누르면 꺼진다. 포커스가 body 이거나 표 안일 때만 받는다.
    const keyNavOn = hasRowClick && !mobileList && rowKeyNav !== false;
    const selectedRowIdRef = useRef(selectedRowId);
    selectedRowIdRef.current = selectedRowId;
    useEffect(() => {
        if (!keyNavOn) return;
        let active = false;
        const onPointerDown = (e: MouseEvent) => {
            active = Boolean(tableBoxRef.current && e.target instanceof Node && tableBoxRef.current.contains(e.target));
        };
        const onKey = (e: KeyboardEvent) => {
            if (!active || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
            const box = tableBoxRef.current;
            const target = e.target;
            if (!box || !(target instanceof HTMLElement)) return;
            if (target !== document.body && !box.contains(target)) return;
            if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
            if (target.closest('[role="menu"], [role="listbox"], [role="dialog"], [role="combobox"]')) return;
            const selected = selectedRowIdRef.current;
            const click = onRowClickRef.current;
            if (selected === null || selected === undefined || !click) return;
            const rows = dataRef.current;
            const idOf = (row: T, i: number) => String(getRowIdRef.current ? getRowIdRef.current(row, i) : i);
            const index = rows.findIndex((row, i) => row !== undefined && row !== null && idOf(row, i) === String(selected));
            if (index < 0) return;
            const next = index + (e.key === "ArrowDown" ? 1 : -1);
            if (next < 0 || next >= rows.length || !rows[next]) return;
            // 표 안 스크롤 상자(오버레이 스크롤바)가 같은 키로 굴리지 않게 여기서 끝낸다 — 그래서 캡처 단계에서 받는다.
            e.preventDefault();
            e.stopPropagation();
            click(rows[next], next);
            // 보이는 줄이면 그대로, 밖이면 가장자리까지만 굴린다(가상 표라 아직 안 그린 줄도 맞춘다).
            virtuosoRef.current?.scrollIntoView?.({ index: next, behavior: "auto" });
        };
        document.addEventListener("mousedown", onPointerDown, true);
        window.addEventListener("keydown", onKey, true);
        return () => {
            document.removeEventListener("mousedown", onPointerDown, true);
            window.removeEventListener("keydown", onKey, true);
        };
    }, [keyNavOn]);

    // 스크롤 컨테이너 참조 (OverlayScrollbar용)
    const isScrollDraggingRef = useRef(false); // OverlayScrollbar 드래그 스크롤 감지용
    const mouseDownPositionRef = useRef({ x: 0, y: 0 }); // 마우스 다운 시작 위치

    useEffect(() => {
        const handleDocumentMouseMove = (event: MouseEvent) => {
            const dx = event.clientX - mouseDownPositionRef.current.x;
            const dy = event.clientY - mouseDownPositionRef.current.y;
            if (Math.sqrt(dx * dx + dy * dy) > ROW_CLICK_DRAG_THRESHOLD_PX) {
                isScrollDraggingRef.current = true;
            }
        };

        document.addEventListener("mousemove", handleDocumentMouseMove);
        return () => {
            document.removeEventListener("mousemove", handleDocumentMouseMove);
        };
    }, []);

    // 정렬이 변경될 때 모든 TableSortLabel의 hover 상태 초기화
    useEffect(() => {
        // sortBy가 변경되면 모든 TableSortLabel 요소의 hover 상태를 강제로 초기화
        const tableContainer = document.querySelector(
            '[data-testid="virtuoso-scroller"]',
        );
        if (tableContainer) {
            const sortLabels = tableContainer.querySelectorAll(
                ".MuiTableSortLabel-root",
            );
            sortLabels.forEach((label) => {
                // 마우스 이벤트를 시뮬레이션하여 hover 상태 해제
                const mouseLeaveEvent = new MouseEvent("mouseleave", {
                    bubbles: true,
                    cancelable: true,
                });
                label.dispatchEvent(mouseLeaveEvent);
            });
        }
    }, [sortBy]);

    // 정렬 핸들러
    const handleSort = useCallback(
        (columnId: string) => {
            if (!onSort) return;

            const newDirection: SortDirection =
                sortBy === columnId && sortDirection === "asc" ? "desc" : "asc";

            onSort(columnId, newDirection);
        },
        [onSort, sortBy, sortDirection],
    );

    /**
     * 머리 우클릭 메뉴(1.4.0). 열은 요소가 아니라 id 로 쥔다 — 값을 고르면 소비처가 columns 를 새로 만들어 머리 칸이 다시 그려지는데,
     * 요소를 쥐면 옛 요소에 붙어 메뉴가 엉뚱한 데로 가거나 닫힌다. 자리도 좌표로 둔다(누른 x · 머리 칸 바닥 y).
     */
    const [headerMenu, setHeaderMenu] = useState<{ colId: string; x: number; y: number } | null>(null);
    const onHeaderContextMenuRef = useRef(onHeaderContextMenu);
    onHeaderContextMenuRef.current = onHeaderContextMenu;
    const onSortRef = useRef(onSort);
    onSortRef.current = onSort;

    /**
     * 머리 칸 우클릭 — 브라우저 메뉴는 늘 막는다(머리에서 "뒤로 · 새로고침" 메뉴는 쓸 데가 없고, 정렬 · 거르기 메뉴와 겹쳐 뜬다).
     * 소비처 처리(headerProps.onContextMenu · onHeaderContextMenu)가 먼저다 — 그쪽이 preventDefault 했거나 true 를 돌려주면 기본 메뉴를 띄우지 않는다.
     * 그래서 막는 preventDefault 는 소비처를 부른 뒤에 한다(먼저 막으면 "처리했다" 를 가려낼 수 없다).
     */
    const handleHeaderContextMenu = useCallback(
        (col: DataColumn<T> | null, event: React.MouseEvent<HTMLTableCellElement>) => {
            if (!col) {
                event.preventDefault();
                return;
            }
            col.headerProps?.onContextMenu?.(event);
            let handled = event.defaultPrevented;
            if (!handled) handled = onHeaderContextMenuRef.current?.(col, event) === true || event.defaultPrevented;
            event.preventDefault();
            if (handled || col.headerMenu === false) return;
            const canSort = Boolean((col.sortMenu ?? col.sortable) && onSortRef.current);
            if (!canSort && !hasColumnFilter(col)) return;
            const rect = event.currentTarget.getBoundingClientRect();
            setHeaderMenu({ colId: String(col.id), x: event.clientX, y: rect.bottom });
        },
        [],
    );

    /**
     * 열 폭 끌기 시작(1.8.0). 머리 칸의 끌어 옮기기(draggable) · 글자 고르기 · 정렬 클릭이 함께 시작되지 않게 여기서 끊는다.
     * 시작 폭은 그려진 칸 폭을 잰다 — 폭을 비운 열 · % 열도 지금 보이는 폭에서 이어 간다.
     */
    const handleResizeMouseDown = useCallback(
        (col: DataColumn<T>, event: React.MouseEvent<HTMLElement>) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const handle = event.currentTarget;
            const th = handle.closest("th");
            const box = tableBoxRef.current;
            if (!th || !box) return;
            const startWidth = headerCellWidth(th);
            const startX = event.clientX;
            const key = String(col.id);
            const min = col.minWidth ?? resizeMinDefault;
            let base = activeWidthsRef.current;
            // 남는 폭을 갖는 열(width 없음)이 없는 표는 브라우저가 남는 폭을 모든 열에 나눠 그린다. 한 열을 바꾸면 표가 열 폭 합으로 서면서
            // 다른 열이 모두 선언 폭으로 움찔 줄었다(1.8.1) — 그래서 지금 그려진 폭을 모든 열의 폭으로 붙잡고 시작한다.
            const cols = columnsRef.current;
            const hasFlex = cols.some((c) => !(String(c.id) in base) && typeof c.width !== "number");
            if (!hasFlex) {
                const snap: VDTColumnWidths = { ...base };
                box.querySelectorAll<HTMLElement>("thead th [data-vdt-col]").forEach((h) => {
                    const c = cols[Number(h.getAttribute("data-vdt-col"))];
                    const cell = h.closest("th");
                    if (!c || !cell || String(c.id) in snap) return;
                    snap[String(c.id)] = Math.round(headerCellWidth(cell));
                });
                base = snap;
            }
            let next = base;
            let moved = false;
            let raf = 0;
            handle.setAttribute("data-active", "");
            // 끄는 동안 손이 칸 밖으로 나가도 커서가 바뀌지 않게
            const prevCursor = document.body.style.cursor;
            document.body.style.cursor = "col-resize";
            const onMove = (ev: MouseEvent) => {
                const dx = ev.clientX - startX;
                if (!moved && Math.abs(dx) < RESIZE_DRAG_THRESHOLD_PX) return;
                moved = true;
                next = { ...base, [key]: Math.max(min, Math.round(startWidth + dx)) };
                if (!raf) {
                    raf = requestAnimationFrame(() => {
                        raf = 0;
                        applyResizeVars(box, computeResizeVarsRef.current(next));
                    });
                }
            };
            const onUp = () => {
                document.removeEventListener("mousemove", onMove);
                document.removeEventListener("mouseup", onUp);
                if (raf) cancelAnimationFrame(raf);
                handle.removeAttribute("data-active");
                document.body.style.cursor = prevCursor;
                if (!moved) return;
                applyResizeVars(box, computeResizeVarsRef.current(next));
                // 놓은 자리의 click 이 머리 칸(정렬 · 소비처 머리 클릭)으로 가지 않게 한 번 삼킨다 — click 은 mouseup 바로 뒤 같은 차례에 온다.
                const swallow = (ce: MouseEvent) => {
                    ce.stopPropagation();
                    ce.preventDefault();
                };
                window.addEventListener("click", swallow, true);
                window.setTimeout(() => window.removeEventListener("click", swallow, true), 0);
                setLocalWidths(next);
                onColumnWidthsChangeRef.current?.(next);
            };
            document.addEventListener("mousemove", onMove);
            document.addEventListener("mouseup", onUp);
        },
        [resizeMinDefault],
    );

    /**
     * 경계 두 번 누르기 — 그 열을 처음 폭으로. 바꾼 적 없는 열이면 아무것도 하지 않는다.
     * 남는 폭을 갖는 열이 없는 표는 첫 끌기 때 모든 열 폭을 붙잡았으므로(handleResizeMouseDown) 키만 빼면 선언 폭(늘어나기 전)으로 줄어든다 —
     * 처음 화면에서 늘어나 있던 폭(선언 폭 × 틀 폭 / 선언 폭 합)으로 되돌리고, 모든 열이 그 폭이면 바꾼 폭을 통째로 비운다(처음 상태).
     */
    const handleResizeDoubleClick = useCallback((col: DataColumn<T>, event: React.MouseEvent<HTMLElement>) => {
        event.preventDefault();
        event.stopPropagation();
        const key = String(col.id);
        const base = activeWidthsRef.current;
        if (!(key in base)) return;
        let next: VDTColumnWidths = { ...base };
        delete next[key];
        const cols = columnsRef.current;
        const table = tableBoxRef.current?.querySelector("table");
        const parent = table?.parentElement;
        if (table && parent && cols.every((c) => typeof c.width === "number")) {
            const declaredSum = cols.reduce((sum, c) => sum + (c.width as number), 0);
            // 표는 width 100% 라 부모 폭을 그대로 받는다(오른쪽 덧여백은 폭을 줄이지 않고 바깥으로 붙는다).
            const avail = parent.clientWidth;
            const scale = declaredSum > 0 ? Math.max(1, avail / declaredSum) : 1;
            const initial = (c: DataColumn<T>) => Math.round((c.width as number) * scale);
            if (scale > 1) next[key] = initial(col);
            // 모두 처음 폭이면 붙잡은 폭을 다 비운다 — 저장된 값 없이 처음 그대로 그리게(틀 폭이 바뀌면 다시 늘어난다).
            if (cols.every((c) => !(String(c.id) in next) || Math.abs(next[String(c.id)] - initial(c)) <= 1)) next = {};
        }
        setLocalWidths(next);
        onColumnWidthsChangeRef.current?.(next);
    }, []);

    /** 머리 칸 오른쪽 경계의 손잡이 — 모양(호버 때 얇은 선)은 표 상자 sx 의 [data-vdt-resize] 가 정한다. */
    const renderResizeHandle = useCallback(
        (col: DataColumn<T>) =>
            resizeOn && col.id !== REORDER_COLUMN_ID && col.resizable !== false ? (
                <span
                    data-vdt-resize=""
                    data-vdt-col={columns.indexOf(col)}
                    aria-hidden
                    onMouseDown={(e) => handleResizeMouseDown(col, e)}
                    onDoubleClick={(e) => handleResizeDoubleClick(col, e)}
                    // 손잡이 클릭이 머리 칸 클릭(소비처 headerProps.onClick)으로 번지지 않게
                    onClick={(e) => e.stopPropagation()}
                />
            ) : null,
        [resizeOn, handleResizeMouseDown, handleResizeDoubleClick, columns],
    );

    /** 머리글 — 거를 수 있는 열은 거르기 아이콘을 붙이고, 걸려 있으면 강조색으로 선다(걸린 줄 모르고 "왜 몇 줄 없지" 하지 않게). */
    const renderHeaderText = useCallback(
        (col: DataColumn<T>) => {
            if (!hasColumnFilter(col)) return col.text;
            const active = Boolean(col.filterValues && col.filterValues.length > 0);
            // 거르기 아이콘은 늘 보이니 글자와 한 묶음으로 선다 — 가운데 맞춤이면 묶음이 가운데(1.10.3, 1.10.1 의 밖에 띄우기를 되돌림).
            // 정렬 화살표만 호버 때 보이는 것이라 묶음 밖(left: 100%)에 뜬다.
            return (
                <Box
                    component="span"
                    sx={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 0.5,
                        maxWidth: "100%",
                        color: active ? "primary.main" : undefined,
                        fontWeight: active ? 600 : undefined,
                        verticalAlign: "middle",
                    }}
                >
                    <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {col.text}
                    </Box>
                    <HeaderFilterIcon active={active} />
                </Box>
            );
        },
        [],
    );

    // 스크롤 끝 근처에서만 추가 로드를 실행해 scroll 핫패스 부담을 줄인다.
    const handleEndReached = useCallback(
        (endIndex: number) => {
            const rangeStart = perfDebugEnabled ? performance.now() : 0;
            onEndReachedRef.current?.();
            if (!onLoadMore) {
                if (perfDebugEnabled) {
                    perfStatsRef.current.rangeChangedCalls += 1;
                    perfStatsRef.current.rangeChangedMs +=
                        performance.now() - rangeStart;
                }
                return;
            }

            if (loading && data.length === 0) {
                if (perfDebugEnabled) {
                    perfStatsRef.current.rangeChangedCalls += 1;
                    perfStatsRef.current.rangeChangedMs +=
                        performance.now() - rangeStart;
                }
                return;
            }

            const hasMinimumData = data.length >= 30;
            const nearEnd = endIndex >= data.length - 1;

            // 직전 요청 이후 길이가 그대로면(서버에 더 이상 데이터 없음) 재요청하지 않는다.
            const alreadyRequestedAtThisLength =
                lastLoadMoreLengthRef.current === data.length;

            if (
                nearEnd &&
                hasMinimumData &&
                !isLoadingMoreRef.current &&
                !alreadyRequestedAtThisLength
            ) {
                isLoadingMoreRef.current = true;
                lastLoadMoreLengthRef.current = data.length;
                const offset = data.length;
                const limit = 50;
                onLoadMore(offset, limit);
            }

            if (perfDebugEnabled) {
                perfStatsRef.current.rangeChangedCalls += 1;
                perfStatsRef.current.rangeChangedMs +=
                    performance.now() - rangeStart;
            }
        },
        [data.length, loading, onLoadMore, perfDebugEnabled],
    );

    // 로딩 상태가 변경되면 isLoadingMoreRef 업데이트 (기존 VirtualDataTable 방식)
    useEffect(() => {
        if (!loading) {
            isLoadingMoreRef.current = false;
        }
    }, [loading]);

    // 데이터가 비워지면 테이블을 재마운트하여 스크롤을 맨 위로 이동
    useEffect(() => {
        if (data.length === 0) {
            setTableKey((prev) => prev + 1);
        }
    }, [data.length]);

    const resetScrollOnDataChangeRef = useRef(resetScrollOnDataChange);
    resetScrollOnDataChangeRef.current = resetScrollOnDataChange;
    // 이전 데이터 길이 / 첫 행 식별자를 추적
    const prevDataLengthRef = useRef(data.length);
    const prevFirstRowKeyRef = useRef<unknown>(undefined);

    // 데이터가 '진짜로 교체'된 경우(정렬/필터/재조회)에만 스크롤을 맨 위로 이동한다.
    // 단순히 같은 목록의 항목이 in-place 로 바뀌었을 뿐(체크박스 토글, 무한 스크롤
    // 빈 결과, 부모 리렌더로 인한 새 배열 참조 등)인데도 맨 위로 튀던 문제를 막는다.
    // → 첫 행 식별자(getRowId)와 길이로 '교체' 여부를 판별한다.
    useEffect(() => {
        const prevLength = prevDataLengthRef.current;
        const currentLength = data.length;

        // 첫 행 키: getRowId 가 있으면 값 기반(참조가 매번 바뀌어도 안정), 없으면 객체 참조.
        const firstRowKey =
            currentLength > 0
                ? getRowIdRef.current
                    ? getRowIdRef.current(data[0], 0)
                    : (data[0] as unknown)
                : undefined;
        const prevFirstRowKey = prevFirstRowKeyRef.current;

        // 데이터 길이가 증가한 경우 (무한 스크롤) - 스크롤 위치 유지
        if (currentLength > prevLength && prevLength > 0) {
            prevDataLengthRef.current = currentLength;
            prevFirstRowKeyRef.current = firstRowKey;
            return;
        }

        // '교체'로 판단: 길이가 줄었거나, 첫 행 식별자가 바뀐 경우에만 맨 위로.
        // (같은 길이 + 같은 첫 행 = in-place 업데이트 → 스크롤 유지)
        const dataReplaced =
            currentLength < prevLength ||
            (prevLength > 0 && firstRowKey !== prevFirstRowKey);

        // 목록이 교체(정렬/검색/필터로 1페이지 재조회)되면 더보기 래치를 풀어 무한 스크롤이
        // 다시 동작하게 한다. 래치는 "요청한 길이에서 안 늘면 서버 소진"이라는 전제인데,
        // 교체로 길이가 우연히 같아지면(예: 100→50 이 아니라 소진 후 다른 검색이 50) 그 전제가
        // 깨져 onLoadMore 가 영구히 멈춘다. append/빈응답은 위 early-return·동일 firstRowKey 로
        // 걸러지므로(=dataReplaced=false) 1.1.29 가 고친 "바닥 떨림"은 되살아나지 않는다.
        if (dataReplaced) {
            lastLoadMoreLengthRef.current = -1;
        }

        if (virtuosoRef.current && currentLength > 0 && dataReplaced && resetScrollOnDataChangeRef.current) {
            const outer = scrollParentRef.current;
            const box = tableBoxRef.current;
            if (outer && box) {
                // 바깥 스크롤(scrollParent — 폰 셸 목록)은 페이지 전체가 한 스크롤이다. scrollToIndex(0, start) 는 표 첫 줄을 스크롤 상자 맨 위로
                // 맞춰 표 위의 머리(검색 · 거르기)를 화면 밖으로 밀어냈다(1.21.1 — 거르기를 건 채 열면 열자마자 내려가 있었다).
                // 이미 표 시작점보다 아래로 굴려 둔 때만 표 시작점까지 올린다 — 위에 있으면 그대로 둔다.
                const tableTop = box.getBoundingClientRect().top - outer.getBoundingClientRect().top + outer.scrollTop;
                if (outer.scrollTop > tableTop) outer.scrollTop = tableTop;
            } else {
                virtuosoRef.current.scrollToIndex({
                    index: 0,
                    align: "start",
                    behavior: "auto",
                });
            }
        }

        prevDataLengthRef.current = currentLength;
        prevFirstRowKeyRef.current = firstRowKey;
    }, [data]);

    /**
     * 테이블 고정 헤더 컨텐츠 정의 (기존 VirtualDataTable 스타일)
     * 정렬 기능이 포함된 컬럼 헤더를 렌더링
     */
    const headerRowsContent = useCallback(() => {
        // 1. 그룹 정보 추출
        const groupMap: { [group: string]: DataColumn<T>[] } = {};
        const noGroupColumns: DataColumn<T>[] = [];

        columns.forEach((col) => {
            if (col.group) {
                if (!groupMap[col.group]) {
                    groupMap[col.group] = [];
                }
                groupMap[col.group].push(col);
            } else {
                noGroupColumns.push(col);
            }
        });

        // 그룹이 있는 경우 2줄 헤더, 없는 경우 1줄 헤더
        const hasGroups = Object.keys(groupMap).length > 0;

        if (!hasGroups) {
            // 단일 행 헤더
            return (
                <MuiTableRow>
                    {columns.map((col, colIndex) => (
                        <TableCell
                            key={String(col.id)}
                            align={col.align || "left"}
                            // 노션풍 머리는 한 줄 말줄임이라 글자 머리는 전체 이름을 툴팁으로 보인다(headerProps.title 이 있으면 그것이 이긴다).
                            title={typeof col.text === "string" ? col.text : undefined}
                            {...col.headerProps}
                            // 머리 칸 여백을 따로 준 열은 노션풍 머리 여백(!important)에서 빠진다(1.21.0, headerPadding).
                            data-vdt-pad={col.headerPadding !== undefined ? "" : undefined}
                            onContextMenu={(e: React.MouseEvent<HTMLTableCellElement>) => handleHeaderContextMenu(col, e)}
                            // 길게 눌러 열 옮기기(1.12.0) — 켜지 않았거나 옮길 수 없는 열이면 아무것도 얹지 않는다
                            {...colReorder.headerCellProps(col)}
                            data-vdt-drag-lane={dragLaneId === String(col.id) ? "" : undefined}
                            style={{
                                ...colWidthStyle(col, colIndex, col.width ?? col.minWidth),
                                ...col.style,
                                fontWeight: "bold",
                                position: "sticky",
                                top: 0,
                                zIndex: 2,
                                padding: col.headerPadding ?? "16px",
                                ...pinnedStyle(col, true),
                                ...col.headerProps?.style,
                            }}
                        >
                            {col.sortable ? (
                                <div
                                    style={{
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent:
                                            col.align === "center"
                                                ? "center"
                                                : col.align === "right"
                                                  ? "flex-end"
                                                  : "flex-start",
                                        position: "relative",
                                        width: "100%",
                                    }}
                                >
                                    <Box
                                        className="vdt-sort-box"
                                        data-align={col.align || "left"}
                                        data-filter={hasColumnFilter(col) ? "1" : undefined}
                                        sx={{
                                            position: "relative",
                                            ...sortPlacement(col.align).box,
                                            cursor: "default",
                                            "&:hover .MuiTableSortLabel-root": {
                                                opacity: "1 !important",
                                                "& .MuiSvgIcon-root": {
                                                    color: "#000",
                                                    opacity: "1 !important",
                                                },
                                            },
                                        }}
                                        onClick={() =>
                                            handleSort(String(col.id))
                                        }
                                    >
                                        {renderHeaderText(col)}
                                        <TableSortLabel
                                            active={sortBy === col.id}
                                            direction={
                                                sortBy === col.id
                                                    ? sortDirection
                                                    : "desc"
                                            }
                                            sx={{
                                                position: "absolute",
                                                top: "50%",
                                                transform: "translateY(-50%)",
                                                ...sortPlacement(col.align).label,
                                                minWidth: "auto",
                                                width: "16px",
                                                height: "16px",
                                                cursor: "default",
                                                opacity:
                                                    sortBy === col.id ? 1 : 0,
                                                transition: "opacity 0.2s ease",
                                                "& .MuiTableSortLabel-icon": {
                                                    position: "relative",
                                                    marginLeft: 0,
                                                    marginRight: 0,
                                                    opacity: 1,
                                                    transition:
                                                        "color 0.2s ease",
                                                },
                                                "& .MuiTableSortLabel-iconDirectionAsc":
                                                    {
                                                        transform:
                                                            "rotate(180deg)",
                                                    },
                                                "& .MuiTableSortLabel-iconDirectionDesc":
                                                    {
                                                        transform:
                                                            "rotate(0deg)",
                                                    },
                                            }}
                                        />
                                    </Box>
                                </div>
                            ) : (
                                renderHeaderText(col)
                            )}
                            {renderResizeHandle(col)}
                        </TableCell>
                    ))}
                </MuiTableRow>
            );
        }

        // 2줄 헤더 (그룹이 있는 경우)
        const firstRowCells = [
            ...noGroupColumns.map((col) => (
                <TableCell
                    key={String(col.id)}
                    rowSpan={2}
                    align={col.align || "left"}
                    // 노션풍 머리는 한 줄 말줄임이라 글자 머리는 전체 이름을 툴팁으로 보인다(headerProps.title 이 있으면 그것이 이긴다).
                    title={typeof col.text === "string" ? col.text : undefined}
                    {...col.headerProps}
                    // 머리 칸 여백을 따로 준 열은 노션풍 머리 여백(!important)에서 빠진다(1.21.0, headerPadding).
                    data-vdt-pad={col.headerPadding !== undefined ? "" : undefined}
                    onContextMenu={(e: React.MouseEvent<HTMLTableCellElement>) => handleHeaderContextMenu(col, e)}
                    // 길게 눌러 열 옮기기(1.12.0) — 켜지 않았거나 옮길 수 없는 열이면 아무것도 얹지 않는다
                    {...colReorder.headerCellProps(col)}
                    style={{
                        ...colWidthStyle(col, columns.indexOf(col), col.width),
                        ...col.style,
                        fontWeight: "bold",
                        position: "sticky",
                        top: 0,
                        zIndex: 2,
                        padding: col.headerPadding ?? "16px",
                        ...pinnedStyle(col, true),
                        ...col.headerProps?.style,
                    }}
                >
                    {col.sortable && onSort ? (
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent:
                                    col.align === "center"
                                        ? "center"
                                        : col.align === "right"
                                          ? "flex-end"
                                          : "flex-start",
                                position: "relative",
                                width: "100%",
                            }}
                        >
                            <Box
                                className="vdt-sort-box"
                                        data-align={col.align || "left"}
                                        data-filter={hasColumnFilter(col) ? "1" : undefined}
                                sx={{
                                    position: "relative",
                                    ...sortPlacement(col.align).box,
                                    cursor: "default",
                                    "&:hover .MuiTableSortLabel-root": {
                                        opacity: "1 !important",
                                        "& .MuiSvgIcon-root": {
                                            color: "#000",
                                            opacity: "1 !important",
                                        },
                                    },
                                }}
                                onClick={() => handleSort(String(col.id))}
                            >
                                {renderHeaderText(col)}
                                <TableSortLabel
                                    active={sortBy === col.id}
                                    direction={
                                        sortBy === col.id
                                            ? sortDirection
                                            : "desc"
                                    }
                                    sx={{
                                        position: "absolute",
                                        top: "50%",
                                        transform: "translateY(-50%)",
                                        ...sortPlacement(col.align).label,
                                        minWidth: "auto",
                                        width: "16px",
                                        height: "16px",
                                        cursor: "default",
                                        opacity: sortBy === col.id ? 1 : 0,
                                        transition: "opacity 0.2s ease",
                                        "&:hover": {
                                            opacity: "1 !important",
                                            "& .MuiSvgIcon-root": {
                                                color: "#000",
                                                opacity: "1 !important",
                                            },
                                        },
                                        "& .MuiTableSortLabel-icon": {
                                            position: "relative",
                                            marginLeft: 0,
                                            marginRight: 0,
                                            opacity: 1,
                                            transition: "color 0.2s ease",
                                        },
                                        "& .MuiTableSortLabel-iconDirectionAsc":
                                            {
                                                transform: "rotate(180deg)",
                                            },
                                        "& .MuiTableSortLabel-iconDirectionDesc":
                                            {
                                                transform: "rotate(0deg)",
                                            },
                                    }}
                                />
                            </Box>
                        </div>
                    ) : (
                        renderHeaderText(col)
                    )}
                    {renderResizeHandle(col)}
                </TableCell>
            )),
            ...Object.entries(groupMap).map(([group, cols]) => (
                <TableCell
                    key={group}
                    align="center"
                    colSpan={cols.length}
                    onContextMenu={(e: React.MouseEvent<HTMLTableCellElement>) => handleHeaderContextMenu(null, e)}
                    style={{
                        fontWeight: "bold",
                        position: "sticky",
                        top: 0,
                        zIndex: 2,
                        padding: "16px",
                    }}
                >
                    {group}
                </TableCell>
            )),
        ];

        const secondRowCells = [
            ...Object.values(groupMap)
                .flat()
                .map((col) => (
                    <TableCell
                        key={String(col.id)}
                        align={col.align || "left"}
                        // 노션풍 머리는 한 줄 말줄임이라 글자 머리는 전체 이름을 툴팁으로 보인다(headerProps.title 이 있으면 그것이 이긴다).
                        title={typeof col.text === "string" ? col.text : undefined}
                        {...col.headerProps}
                        // 머리 칸 여백을 따로 준 열은 노션풍 머리 여백(!important)에서 빠진다(1.21.0, headerPadding).
                        data-vdt-pad={col.headerPadding !== undefined ? "" : undefined}
                        onContextMenu={(e: React.MouseEvent<HTMLTableCellElement>) => handleHeaderContextMenu(col, e)}
                        // 길게 눌러 열 옮기기(1.12.0) — 켜지 않았거나 옮길 수 없는 열이면 아무것도 얹지 않는다
                        {...colReorder.headerCellProps(col)}
                        style={{
                            ...colWidthStyle(col, columns.indexOf(col), col.width),
                            ...col.style,
                            fontWeight: "bold",
                            position: "sticky",
                            top: 0,
                            zIndex: 2,
                            padding: col.headerPadding ?? "16px",
                            ...pinnedStyle(col, true),
                            ...col.headerProps?.style,
                        }}
                    >
                        {col.sortable && onSort ? (
                            <div
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent:
                                        col.align === "center"
                                            ? "center"
                                            : col.align === "right"
                                              ? "flex-end"
                                              : "flex-start",
                                    position: "relative",
                                    width: "100%",
                                }}
                            >
                                <Box
                                    className="vdt-sort-box"
                                        data-align={col.align || "left"}
                                        data-filter={hasColumnFilter(col) ? "1" : undefined}
                                    sx={{
                                        position: "relative",
                                        ...sortPlacement(col.align).box,
                                        cursor: "default",
                                        "&:hover .MuiTableSortLabel-root": {
                                            opacity: "1 !important",
                                            "& .MuiSvgIcon-root": {
                                                color: "#000",
                                                opacity: "1 !important",
                                            },
                                        },
                                    }}
                                    onClick={() => handleSort(String(col.id))}
                                >
                                    {renderHeaderText(col)}
                                    <TableSortLabel
                                        active={sortBy === col.id}
                                        direction={
                                            sortBy === col.id
                                                ? sortDirection
                                                : "desc"
                                        }
                                        sx={{
                                            position: "absolute",
                                            top: "50%",
                                            transform: "translateY(-50%)",
                                            ...sortPlacement(col.align).label,
                                            minWidth: "auto",
                                            width: "16px",
                                            height: "16px",
                                            cursor: "default",
                                            opacity: sortBy === col.id ? 1 : 0,
                                            transition: "opacity 0.2s ease",
                                            "&:hover": {
                                                opacity: "1 !important",
                                                "& .MuiSvgIcon-root": {
                                                    color: "#000",
                                                    opacity: "1 !important",
                                                },
                                            },
                                            "& .MuiTableSortLabel-icon": {
                                                position: "relative",
                                                marginLeft: 0,
                                                marginRight: 0,
                                                opacity: 1,
                                                transition: "color 0.2s ease",
                                            },
                                            "& .MuiTableSortLabel-iconDirectionAsc":
                                                {
                                                    transform: "rotate(0deg)",
                                                },
                                            "& .MuiTableSortLabel-iconDirectionDesc":
                                                {
                                                    transform: "rotate(180deg)",
                                                },
                                        }}
                                    />
                                </Box>
                            </div>
                        ) : (
                            renderHeaderText(col)
                        )}
                        {renderResizeHandle(col)}
                    </TableCell>
                )),
        ];

        return (
            <>
                <MuiTableRow>{firstRowCells}</MuiTableRow>
                <MuiTableRow>{secondRowCells}</MuiTableRow>
            </>
        );
    }, [columns, sortBy, sortDirection, handleSort, onSort, columnHeight, pinnedStyle, handleHeaderContextMenu, renderHeaderText, colWidthStyle, renderResizeHandle, colReorder.headerCellProps]);

    /**
     * 테이블 행 컨텐츠 렌더링 함수 (기존 VirtualDataTable 스타일)
     * 각 데이터 항목에 대한 셀 내용을 정의
     */
    /** 폰 목록의 열 자리 — 열의 mobile 힌트로 나눈다(없으면 첫 열은 제목, 나머지는 정보 줄) */
    const mobileSlots = useMemo(() => {
        const shown = columns.filter((c) => c.mobile !== false);
        const title = shown.find((c) => c.mobile === "title") ?? shown.find((c) => !c.mobile);
        return {
            title,
            thumb: shown.filter((c) => c.mobile === "thumb"),
            badge: shown.filter((c) => c.mobile === "badge"),
            sub: shown.filter((c) => c.mobile === "sub"),
            meta: shown.filter((c) => c !== title && (!c.mobile || c.mobile === "meta")),
        };
    }, [columns]);

    /** 폰 목록 카드 한 줄 — [사진] [제목 · 칩 / 아래 한 줄 / 머리글 값 묶음] */
    const renderMobileRow = useCallback(
        (item: T, index: number): React.ReactNode => {
            if (mobileConfig?.renderRow) return mobileConfig.renderRow(item, index);
            const cell = (c: DataColumn<T>) => cellContent(c, item, index, true);
            const { title, thumb, badge, sub, meta } = mobileSlots;
            return (
                <Box sx={{ display: "flex", gap: "12px", alignItems: "flex-start", py: "12px", px: "14px", minWidth: 0 }}>
                    {thumb.map((c) => (
                        <Box key={String(c.id)} sx={{ flexShrink: 0 }}>
                            {cell(c)}
                        </Box>
                    ))}
                    <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "4px" }}>
                        {(title || badge.length > 0) && (
                            <Box sx={{ display: "flex", alignItems: "flex-start", gap: "8px", minWidth: 0 }}>
                                {/* 글자 크기(1.21.2) — 제목 16 · 아래 줄 · 값 줄 15. 13 은 폰에서 작았다(2026-11-18 사용자 지적 "카드 글자 너무 작지 않아?" · 앱 규칙 14 미만 금지). */}
                                <Box sx={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 500, overflowWrap: "anywhere" }}>
                                    {title ? cell(title) : null}
                                </Box>
                                {badge.map((c) => (
                                    <Box key={String(c.id)} sx={{ flexShrink: 0 }}>
                                        {cell(c)}
                                    </Box>
                                ))}
                            </Box>
                        )}
                        {sub.map((c) => (
                            <Box key={String(c.id)} sx={{ fontSize: 15, color: notionTokens.headerColor, minWidth: 0 }}>
                                {cell(c)}
                            </Box>
                        ))}
                        {meta.length > 0 && (
                            <Box sx={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", fontSize: 15, minWidth: 0 }}>
                                {meta.map((c) => {
                                    const label = c.mobileLabel === false ? null : (c.mobileLabel ?? (typeof c.text === "string" ? c.text : null));
                                    return (
                                        <Box key={String(c.id)} sx={{ display: "inline-flex", alignItems: "center", gap: "4px", minWidth: 0, maxWidth: "100%" }}>
                                            {label ? <Box component="span" sx={{ color: notionTokens.headerColor, flexShrink: 0 }}>{label}</Box> : null}
                                            <Box component="span" sx={{ minWidth: 0, "& > *": { width: "auto !important", textAlign: "left !important" } }}>
                                                {cell(c)}
                                            </Box>
                                        </Box>
                                    );
                                })}
                            </Box>
                        )}
                    </Box>
                </Box>
            );
        },
        [mobileConfig, mobileSlots, notionTokens],
    );

    const rowContent = useCallback(
        (index: number, item: T) => {
            const rowStart = perfDebugEnabled ? performance.now() : 0;
            // console.log("rowContent 렌더링:", { index, item: item ? "있음" : "없음" });

            if (!item) {
                if (perfDebugEnabled) {
                    perfStatsRef.current.rowContentCalls += 1;
                    const rowDuration = performance.now() - rowStart;
                    perfStatsRef.current.rowContentMs += rowDuration;
                    perfStatsRef.current.rowContentMaxMs = Math.max(
                        perfStatsRef.current.rowContentMaxMs,
                        rowDuration,
                    );
                }
                return null;
            }

            // 폰 목록 — 모든 열을 합친 칸 하나에 카드(머리 줄이 없어 열 폭은 의미가 없다)
            if (mobileList) {
                const card = renderMobileRow(item, index);
                return (
                    <TableCell colSpan={columns.length} data-vdt-pad="" sx={{ padding: 0 }}>
                        {reorder.on ? (
                            // 끌어 옮기기(1.9.0) — 카드 왼쪽에 손잡이. 카드 자체의 여백은 그대로다
                            <Box sx={{ display: "flex", alignItems: "stretch", minWidth: 0 }}>
                                <Box sx={{ display: "flex", alignItems: "center", pl: "6px", flexShrink: 0 }}>{reorder.renderHandle(item, index)}</Box>
                                <Box sx={{ flex: 1, minWidth: 0 }}>{card}</Box>
                            </Box>
                        ) : (
                            card
                        )}
                    </TableCell>
                );
            }

            // 한 칸 줄(묶음 머리 등) — 모든 열을 합친 칸 하나. 여백 · 바탕은 fullWidthRowSx 가 정한다.
            const fullWidth = renderFullWidthRow
                ? renderFullWidthRow(item, index)
                : null;
            if (fullWidth !== null && fullWidth !== undefined) {
                return (
                    <TableCell
                        colSpan={columns.length}
                        data-vdt-pad=""
                        sx={[
                            { padding: notion ? "0 14px" : "8px 16px" },
                            ...(Array.isArray(fullWidthRowSx)
                                ? fullWidthRowSx
                                : fullWidthRowSx
                                  ? [fullWidthRowSx]
                                  : []),
                        ]}
                    >
                        {fullWidth}
                    </TableCell>
                );
            }

            // 오른쪽으로 합친 칸(colSpan)에 덮인 열 수 — 그만큼 다음 열들의 칸을 그리지 않는다.
            let coveredByColSpan = 0;
            // 줄 끌기 손잡이(1.14.0) — 처음 그리는 칸 하나에만.
            let dragHandlePlaced = !rowDragOn;
            const cells = columns.map((column, columnIndex) => {
                if (coveredByColSpan > 0) {
                    coveredByColSpan -= 1;
                    return null;
                }
                const colSpan = column.colSpan
                    ? Math.max(1, Math.min(column.colSpan(item, index), columns.length - columnIndex))
                    : 1;
                coveredByColSpan = colSpan - 1;
                const cellStart = perfDebugEnabled ? performance.now() : 0;
                const cellValue = cellContent(column, item, index);

                if (perfDebugEnabled) {
                    const cellDuration = performance.now() - cellStart;
                    perfStatsRef.current.cellRenderCalls += 1;
                    perfStatsRef.current.cellRenderMs += cellDuration;
                    perfStatsRef.current.cellRenderMaxMs = Math.max(
                        perfStatsRef.current.cellRenderMaxMs,
                        cellDuration,
                    );
                }

                const pinned = pinnedLeft.has(String(column.id));
                const customPadding = column.cellPadding !== undefined;
                // 아래로 합친 칸에 덮인 줄은 칸을 그리지 않는다.
                const span = column.rowSpan ? column.rowSpan(item, index) : 1;
                if (span <= 0) return null;
                const onCellClick = column.onCellClick;
                const withDragHandle = !dragHandlePlaced;
                dragHandlePlaced = true;
                return (
                    <TableCell
                        key={String(column.id)}
                        align={column.align || "left"}
                        rowSpan={span > 1 ? span : undefined}
                        colSpan={colSpan > 1 ? colSpan : undefined}
                        data-vdt-pad={customPadding ? "" : undefined}
                        data-vdt-drag-cell={withDragHandle && rowDragOn ? "" : undefined}
                        data-vdt-drag-lane={withDragHandle && rowDragOn && dragLaneId === String(column.id) ? "" : undefined}
                        data-vdt-pinned={pinned ? "" : undefined}
                        data-vdt-cell-click={onCellClick ? "" : undefined}
                        onClick={
                            onCellClick
                                ? (e: React.MouseEvent) => {
                                      // 끌어서 민 뒤의 클릭은 칸 누름으로 치지 않는다(줄 클릭과 같은 기준).
                                      const dx = e.clientX - mouseDownPositionRef.current.x;
                                      const dy = e.clientY - mouseDownPositionRef.current.y;
                                      e.stopPropagation();
                                      if (Math.sqrt(dx * dx + dy * dy) > ROW_CLICK_DRAG_THRESHOLD_PX) return;
                                      onCellClick(item, index, e);
                                  }
                                : undefined
                        }
                        style={{
                            // 합친 칸은 폭을 박지 않는다 — 열 폭은 머리 줄이 정하고, 박으면 합친 폭이 한 열 폭으로 줄어든다.
                            ...(colSpan > 1 ? {} : colWidthStyle(column, columnIndex, column.width ?? column.minWidth)),
                            ...(column.primary ? { fontSize: 15 } : {}),
                            // 날짜 칸은 꺾지 않는다(1.15.0 — "26. 11. 13 16:05" 가 날짜와 시각 사이에서 두 줄이 됐다).
                            ...(column.format ? { whiteSpace: "nowrap" as const } : {}),
                            // 칸을 넘는 내용은 자른다(1.19.1 — 꺾지 않는 긴 글이 옆 칸 위로 겹쳐 그려졌다, 2026-11-17 문자 내역). 글이면 줄임표.
                            // 일부러 칸 밖으로 그릴 열은 column.style 의 overflow 로 덮는다(아래에서 이긴다).
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            ...column.style,
                            ...(column.cellStyle ? column.cellStyle(item, index) : {}),
                            // 줄 끌기 손잡이(⋮⋮)가 첫 칸 왼쪽에 떠 있다 — 내용이 그 밑에 깔리지 않게 왼쪽 여백을 손잡이 자리만큼(1.15.0, 날짜가 첫 칸인 상담 목록).
                            padding: customPadding ? column.cellPadding : withDragHandle && rowDragOn ? "8px 16px 8px 24px" : "8px 16px",
                            ...pinnedStyle(column, false),
                            // 손잡이가 칸 안에 absolute 로 서게(고정 칸은 sticky 라 이미 기준이 된다).
                            ...(withDragHandle && !pinned ? { position: "relative" as const } : {}),
                        }}
                    >
                        {withDragHandle && rowDragRef.current?.canDrag?.(item, index) !== false ? (
                            <span
                                className="vdt-row-drag"
                                role="button"
                                aria-label={rowDragLabel}
                                title={rowDragLabel}
                                draggable
                                onDragStart={(e) => {
                                    const cfg = rowDragRef.current;
                                    if (!cfg) return;
                                    // 고른 줄 하나를 끌면 고른 줄을 모두 싣는다(1.16.0) — 보이는 차례대로 getData 값을 ","로 잇는다.
                                    const pickedIds = pickedRef.current;
                                    const idOf = (row: T, i: number) => String(getRowIdRef.current ? getRowIdRef.current(row, i) : i);
                                    if (pickedIds.length > 1 && pickedIds.includes(idOf(item, index))) {
                                        const rows = dataRef.current;
                                        const carried = rows.flatMap((row, i) => (pickedIds.includes(idOf(row, i)) ? [{ row, i }] : []));
                                        e.dataTransfer.setData(cfg.type, carried.map(({ row, i }) => cfg.getData(row, i)).join(","));
                                        cfg.onStart?.(carried.map(({ row }) => row));
                                    } else {
                                        e.dataTransfer.setData(cfg.type, cfg.getData(item, index));
                                        cfg.onStart?.([item]);
                                    }
                                    e.dataTransfer.effectAllowed = "move";
                                }}
                                onDragEnd={() => rowDragRef.current?.onEnd?.()}
                                // 줄 누름 · 끌어서 굴리기로 번지지 않게
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                }}
                            >
                                {HANDLE_ICON}
                            </span>
                        ) : null}
                        {cellValue}
                    </TableCell>
                );
            });

            if (perfDebugEnabled) {
                perfStatsRef.current.rowContentCalls += 1;
                const rowDuration = performance.now() - rowStart;
                perfStatsRef.current.rowContentMs += rowDuration;
                perfStatsRef.current.rowContentMaxMs = Math.max(
                    perfStatsRef.current.rowContentMaxMs,
                    rowDuration,
                );
            }

            return <>{cells}</>;
        },
        [columns, perfDebugEnabled, renderFullWidthRow, fullWidthRowSx, notion, pinnedLeft, pinnedStyle, mobileList, renderMobileRow, colWidthStyle, reorder.on, reorder.renderHandle, rowDragOn, rowDragLabel],
    );

    /**
     * 머리 내용 = 머리 줄 + (있으면) 고정 줄 영역. 고정 줄은 머리(thead)와 함께 위에 붙어 본문 스크롤과 무관하게 보인다.
     * 머리 안에 본문 칸을 그리려면 한 칸(colSpan 전체) 안에 같은 열 구성의 표를 하나 더 둔다 — 열 폭은 colgroup 으로 바깥 표와 맞추고
     * (첫 줄이 묶음 띠 줄이면 그 줄로는 열 폭을 못 정한다), 가로로 밀면 바깥 표와 함께 움직인다.
     * 안쪽 tbody 를 MUI TableBody 로 감싸야 칸이 머리 칸(th)이 아니라 본문 칸(td)으로 그려진다.
     */
    const fixedHeaderContent = useCallback(() => {
        const headerRows = headerRowsContent();
        if (!pinnedRows || pinnedRows.length === 0) return headerRows;
        const RowComponent = rowComponentRef.current;
        return (
            <>
                {headerRows}
                <tr data-vdt-pinned-area="">
                    <td colSpan={columns.length} style={{ padding: 0, border: 0 }}>
                        <Box
                            data-vdt-inner-scroll=""
                            sx={[
                                {
                                    maxHeight: pinnedRowsMaxHeight,
                                    overflowY: pinnedRowsMaxHeight ? "auto" : "visible",
                                    overflowX: "hidden",
                                    scrollbarWidth: "thin",
                                    borderBottom: `1px solid ${notion ? notionTokens.borderStrong : "rgba(224, 224, 224, 1)"}`,
                                    // 영역 아랫선이 경계를 맡는다 — 마지막 줄 아래선까지 그으면 이중선이다.
                                    "& tbody tr:last-of-type > td": { borderBottom: "none" },
                                },
                                ...(Array.isArray(pinnedRowsSx) ? pinnedRowsSx : pinnedRowsSx ? [pinnedRowsSx] : []),
                            ]}
                        >
                            <table
                                style={{
                                    width: "100%",
                                    tableLayout,
                                    borderCollapse: "separate",
                                    borderSpacing: 0,
                                }}
                            >
                                <colgroup>
                                    {columns.map((col, colIndex) => (
                                        <col key={String(col.id)} style={colWidthStyle(col, colIndex, col.width ?? col.minWidth)} />
                                    ))}
                                </colgroup>
                                <MuiTableBody>
                                    {pinnedRows.map((item, index) =>
                                        RowComponent ? (
                                            <RowComponent
                                                key={getRowId ? String(getRowId(item, index)) : `p${index}`}
                                                item={item}
                                                data-index={index}
                                                data-vdt-pinned-row=""
                                            >
                                                {rowContent(index, item)}
                                            </RowComponent>
                                        ) : null,
                                    )}
                                </MuiTableBody>
                            </table>
                        </Box>
                    </td>
                </tr>
            </>
        );
    }, [headerRowsContent, pinnedRows, pinnedRowsMaxHeight, pinnedRowsSx, columns, rowContent, tableLayout, getRowId, notion, notionTokens, colWidthStyle]);

    // 컬럼에 footer 렌더러가 하나라도 있거나 showFooter 가 명시되면 하단 합계 행을 표시한다.
    const hasFooter =
        showFooter ?? columns.some((col) => typeof col.footer === "function");

    /**
     * 테이블 하단 고정 합계 행(tfoot) 컨텐츠 정의
     * 각 컬럼의 footer(data) 결과를 셀로 렌더링한다. (footer 없는 컬럼은 빈 셀)
     * tableLayout: fixed 라 헤더/바디와 동일한 컬럼 너비로 자동 정렬된다.
     */
    const fixedFooterContent = useCallback(() => {
        if (!hasFooter) {
            return null;
        }

        // footerColSpan 으로 셀을 병합한다. 앞 컬럼이 colSpan 으로 덮은 컬럼은 셀을 생략한다.
        const cells: React.ReactNode[] = [];
        for (let i = 0; i < columns.length; i += 1) {
            const col = columns[i];
            const colSpan =
                col.footerColSpan && col.footerColSpan > 1
                    ? Math.min(col.footerColSpan, columns.length - i)
                    : 1;

            cells.push(
                <TableCell
                    key={String(col.id)}
                    align={col.align || "left"}
                    colSpan={colSpan > 1 ? colSpan : undefined}
                    style={{
                        // 병합 시 너비 고정을 풀어 colSpan 이 실제로 늘어나게 한다.
                        ...(colSpan > 1
                            ? {}
                            : colWidthStyle(col, i, col.width)),
                        ...col.style,
                        fontWeight: "bold",
                        // 노션풍은 본문 칸과 같은 좌우 여백 · 세로 0(줄 높이로 가운데) — 16px 이면 합계 줄만 높고 글자가 칸과 어긋났다.
                        padding: notion ? "0 14px" : "16px",
                    }}
                >
                    {col.footer ? col.footer(data) : null}
                </TableCell>,
            );

            // colSpan 으로 덮인 뒤 컬럼은 건너뛴다.
            i += colSpan - 1;
        }

        return <MuiTableRow>{cells}</MuiTableRow>;
    }, [hasFooter, columns, data, notion, colWidthStyle]);

    // 테이블 컴포넌트 정의 (기존 VirtualDataTable 스타일)
    const VirtuosoTableComponents: TableComponents<T> = useMemo(
        () => ({
            // 스크롤 컨테이너 (외부에서 한 번만 생성된 안정적인 컴포넌트 사용)
            // 바깥 스크롤이면 자기 스크롤 상자(OverlayScrollbar) 없이 평범한 상자 — 굴리는 것은 바깥이다
            Scroller: external ? PlainScroller : VirtuosoScroller,
            // 테이블 컴포넌트
            Table: (props) => (
                <Table
                    {...props}
                    sx={{
                        borderCollapse: "separate",
                        tableLayout,
                        // 폰 목록은 칸 하나라 열 폭 합(최소 폭)을 두지 않는다 — 두면 화면 밖으로 밀린다
                        // 끌어 바꾸기를 켜면 표 폭 · 최소 폭도 표 상자의 CSS 변수를 본다(끄는 동안 부품을 다시 만들지 않게).
                        // 열 폭 합(최소 폭)은 표 상자의 변수 --vdt-tmin-d 로 받는다(1.14.1) — 분할을 열고 닫아 보이는 열이 바뀌어도 표를 다시 만들지 않게.
                        ...(resizeOn
                            ? { width: "var(--vdt-tw, 100%)", minWidth: "var(--vdt-tmin, var(--vdt-tmin-d, 0px))" }
                            : !mobileList
                              ? { minWidth: "var(--vdt-tmin-d, 0px)" }
                              : {}),
                        // 틀 없이 그릴 때는 오른쪽 덧여백이 가로 넘침(가로 막대)을 만든다 — 표가 상자 폭에 꼭 맞게 둔다.
                        marginRight: framed ? "16px" : 0,
                        // 하단 합계 행이 있으면 데이터가 적어도 테이블이 컨테이너를 채우게 한다.
                        // (실제 바닥 정렬은 tbody 가 늘어나며 처리 — 행 높이는 그대로 유지)
                        ...(hasFooter ? { height: "100%" } : {}),
                    }}
                />
            ),
            // 테이블 헤더 (고정 위치)
            TableHead: forwardRef<HTMLTableSectionElement, any>(
                (props, ref) => (
                    <TableHead
                        {...props}
                        ref={ref}
                        sx={{
                            userSelect: "none",
                            // 바로 아래 줄(머리 줄)만 — 머리 안 고정 줄 영역(pinnedRows)의 줄까지 머리 높이 · 굵기를 받으면 안 된다.
                            "& > tr": {
                                height: columnHeight,
                                "& > th": {
                                    padding: "16px",
                                    position: "sticky",
                                    top: 0,
                                    zIndex: 2,
                                    fontWeight: "bold",
                                },
                            },
                        }}
                    />
                ),
            ),
            // 테이블 행 (클릭 이벤트 및 호버 효과 포함)
            // 테이블 행 (클릭 이벤트 및 호버 효과 포함)
            TableRow: (props: any) => {
                const {
                    item,
                    selected: _selected,
                    "aria-selected": _ariaSelected,
                    className,
                    ...rest
                } = props as any;
                // react-virtuoso는 'data-index' 속성으로 index를 전달합니다
                const rowIndex = rest["data-index"] ?? 0;
                const isOddRow = rowIndex % 2 === 1;
                const rowId =
                    item && getRowIdRef.current
                        ? getRowIdRef.current(item, rowIndex)
                        : rowIndex;
                // CSS 하이라이트 모드에서는 행 자체에서 선택을 계산하지 않는다(컨테이너 CSS 가 처리).
                // → selectedRowId 변경이 행 재렌더로 이어지지 않는다.
                const isSelected =
                    !useCssRowHighlight &&
                    selectedRowId !== null &&
                    selectedRowId !== undefined &&
                    rowId === selectedRowId;
                const resolvedSelectedRowSx =
                    isSelected && selectedRowSx
                        ? typeof selectedRowSx === "function"
                            ? selectedRowSx(item, rowIndex)
                            : selectedRowSx
                        : undefined;
                const sanitizedClassName = String(className ?? "")
                    .split(/\s+/)
                    .filter(
                        (token) =>
                            token !== "Mui-selected" &&
                            token !== "Mui-focusVisible",
                    )
                    .join(" ");

                return (
                    <MuiTableRow
                        {...rest}
                        data-row-id={rowId !== null && rowId !== undefined ? String(rowId) : undefined}
                        className={sanitizedClassName || undefined}
                        selected={isSelected}
                        onMouseDown={(e: any) => {
                            // 마우스 다운 시 드래그 플래그 초기화 및 시작 위치 저장
                            isScrollDraggingRef.current = false;
                            mouseDownPositionRef.current = {
                                x: e.clientX,
                                y: e.clientY,
                            };
                        }}
                        onContextMenu={(e: React.MouseEvent) => {
                            if (item && onRowContextMenuRef.current) {
                                onRowContextMenuRef.current(item, rowIndex, e);
                            }
                        }}
                        onClick={(e: React.MouseEvent) => {
                            // mousedown 시작 위치와 click 위치 차이로 드래그 여부 판별
                            const dx =
                                e.clientX - mouseDownPositionRef.current.x;
                            const dy =
                                e.clientY - mouseDownPositionRef.current.y;
                            const wasDrag =
                                Math.sqrt(dx * dx + dy * dy) >
                                    ROW_CLICK_DRAG_THRESHOLD_PX ||
                                isScrollDraggingRef.current;
                            if (wasDrag) {
                                e.preventDefault();
                                e.stopPropagation();
                                isScrollDraggingRef.current = false;
                                return;
                            }
                            // 여러 줄 고르기(1.16.0) — Ctrl(⌘) 넣고 빼기 · Shift 범위. 이때는 줄 누름(onRowClick)을 부르지 않는다.
                            if (item && multiSelectRef.current) {
                                const idOf = (row: T, i: number) => String(getRowIdRef.current ? getRowIdRef.current(row, i) : i);
                                const id = idOf(item, rowIndex);
                                if (e.shiftKey && pickAnchorRef.current >= 0) {
                                    e.preventDefault();
                                    const rows = dataRef.current;
                                    const from = Math.min(pickAnchorRef.current, rowIndex);
                                    const to = Math.max(pickAnchorRef.current, rowIndex);
                                    const range: string[] = [];
                                    for (let i = from; i <= to && i < rows.length; i += 1) if (rows[i]) range.push(idOf(rows[i], i));
                                    // Ctrl+Shift 는 이미 고른 것에 더한다.
                                    updatePicked(e.ctrlKey || e.metaKey ? [...new Set([...pickedRef.current, ...range])] : range);
                                    isScrollDraggingRef.current = false;
                                    return;
                                }
                                // 기준 줄 없이 Shift+클릭이면 그 줄 하나를 고른다(상세를 열지 않는다).
                                if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                    e.preventDefault();
                                    const has = pickedRef.current.includes(id);
                                    updatePicked(has ? pickedRef.current.filter((v) => v !== id) : [...pickedRef.current, id]);
                                    pickAnchorRef.current = rowIndex;
                                    isScrollDraggingRef.current = false;
                                    return;
                                }
                                pickAnchorRef.current = rowIndex;
                                if (pickedRef.current.length && !pickedControlledRef.current) updatePicked([]);
                            }
                            if (item && onRowClickRef.current) {
                                onRowClickRef.current(item, rowIndex);
                            }
                            isScrollDraggingRef.current = false;
                        }}
                        sx={[
                            {
                                userSelect: "none",
                                // 행 높이를 estimatedItemHeight(=rowHeight + divider) 로 정확히
                                // 고정한다. react-virtuoso 는 fixedItemHeight 를 줘도
                                // ResizeObserver 로 실제 행 높이를 재측정해 반영하는데, 셀
                                // 폰트/라인의 서브픽셀 때문에 측정값이 정수에서 어긋나면
                                // 하단 filler row 높이(offsetBottom)가 스크롤마다 소수점으로
                                // 흔들리고, 그 위에 sticky 로 붙은 <tfoot> 합계행이 1px 떨린다.
                                // height/maxHeight 를 정수로 박고 overflow:hidden 으로 막아
                                // 측정값이 항상 estimatedItemHeight 가 되게 한다.
                                // 줄 높이 "auto" 는 내용만큼 늘어난다 — 칸 높이(rowHeight)가 최소 높이로 동작한다.
                                ...(autoRowHeight
                                    ? { "& > td": { height: estimatedItemHeight } }
                                    : {
                                          height: estimatedItemHeight,
                                          maxHeight: estimatedItemHeight,
                                      }),
                                boxSizing: "border-box",
                                backgroundColor:
                                    isOddRow && stripedRowColor
                                        ? stripedRowColor
                                        : "transparent",
                                // 여백을 따로 받은 칸(cellPadding · 한 칸 줄)은 기본 여백에서 뺀다.
                                "& td:not([data-vdt-pad])": {
                                    padding: "8px 16px",
                                },
                                "& td": {
                                    boxSizing: "border-box",
                                    borderBottom: rowDivider
                                        ? "1px solid rgba(224, 224, 224, 1)"
                                        : "none",
                                },
                                "& th": {
                                    padding: "8px 16px",
                                    borderBottom: "none",
                                },
                                "&:hover":
                                    hasRowClick && !isSelected
                                        ? {
                                              backgroundColor: (theme) => {
                                                  const isDark =
                                                      theme.palette.mode ===
                                                      "dark";
                                                  const defaultColor =
                                                      "#000000";
                                                  const color =
                                                      rowHoverColor ??
                                                      defaultColor;
                                                  const opacity =
                                                      rowHoverOpacity ?? 0.06;

                                                  if (!rowHoverColor) {
                                                      return isDark
                                                          ? `rgba(255, 255, 255, ${opacity})`
                                                          : `rgba(0, 0, 0, ${opacity})`;
                                                  }

                                                  const hex = color
                                                      .replace("#", "")
                                                      .trim();
                                                  if (hex.length !== 6) {
                                                      return color;
                                                  }

                                                  const r = parseInt(
                                                      hex.substring(0, 2),
                                                      16,
                                                  );
                                                  const g = parseInt(
                                                      hex.substring(2, 4),
                                                      16,
                                                  );
                                                  const b = parseInt(
                                                      hex.substring(4, 6),
                                                      16,
                                                  );

                                                  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
                                              },
                                          }
                                        : undefined,
                                cursor: hasRowClick ? "pointer" : undefined,
                            },
                            resolvedSelectedRowSx,
                        ]}
                    />
                );
            },
            // 테이블 바디 — 하단 합계 행이 있으면 row-group 을 늘려 빈 공간이 마지막 행 '아래'로 가게 한다.
            // (개별 행 높이는 그대로 유지되고, tfoot 은 그 아래 바닥에 붙는다)
            TableBody: forwardRef<HTMLTableSectionElement>((props, ref) => {
                const { children, ...rest } =
                    props as React.HTMLAttributes<HTMLTableSectionElement>;
                return (
                    <MuiTableBody
                        {...rest}
                        ref={ref}
                        sx={hasFooter ? { height: "100%" } : undefined}
                    >
                        {children}
                        {/* fill 모드(hasFooter)에서 table/tbody 의 height:100% 때문에 남는 높이가
                            데이터 <tr> 에 분배되어 행이 rowHeight 보다 커지는 문제를 막는 spacer.
                            유연한 빈 행이 남는 공간을 흡수 → 데이터 행은 rowHeight 로 고정되고,
                            sticky footer 는 그 아래 바닥에 붙는다. 스크롤이 생기면 0 으로 접힌다. */}
                        {hasFooter && (
                            <tr aria-hidden style={{ height: "100%" }}>
                                <td
                                    colSpan={columnCountRef.current}
                                    style={{ padding: 0, border: 0 }}
                                />
                            </tr>
                        )}
                    </MuiTableBody>
                );
            }),
            // 테이블 하단 합계 행(tfoot) — 바닥에 고정
            TableFoot: forwardRef<HTMLTableSectionElement, any>(
                (props, ref) => (
                    <MuiTableFooter
                        {...props}
                        ref={ref}
                        sx={[
                            {
                                // 떨림의 근본 원인(데이터 행 측정 높이의 서브픽셀)은 TableRow
                                // 에서 height/maxHeight 정수 고정으로 잡는다. 여기서는 합계행
                                // 셀 스타일만 둔다(virtuoso 가 <tfoot> 에 직접 sticky 를 건다).
                                // 합계행 높이를 footerHeight(미지정 시 rowHeight) 로 정확히
                                // 고정한다. 그래야 로딩 오버레이의 하단 컷오프(bottom:
                                // footerHeight ?? rowHeight)와 실제 footer 높이가 일치해
                                // 오버레이가 footer 위까지만 내려오고 footer 를 덮지 않는다.
                                "& tr": {
                                    height: footerHeight ?? rowHeight,
                                    maxHeight: footerHeight ?? rowHeight,
                                    boxSizing: "border-box",
                                },
                                "& td": {
                                    height: footerHeight ?? rowHeight,
                                    boxSizing: "border-box",
                                    backgroundColor: (theme) =>
                                        theme.palette.mode === "dark"
                                            ? "#1e1e1e"
                                            : "#ffffff",
                                    // 세로 padding 을 0 으로 두고 행 높이로 정렬을 맡긴다.
                                    // (가로 16px 유지) — 16px 세로 padding 이면 실제 footer 가
                                    // footerHeight 보다 커져 오버레이 컷오프와 어긋난다.
                                    padding: "0 16px",
                                    color: "inherit",
                                    fontSize: "0.875rem",
                                    // 구분선은 실제 border 대신 inset box-shadow 로 그린다.
                                    // collapsed-border 픽셀 경계 공유로 인한 깜빡임을 피한다.
                                    border: "none",
                                    // 노션풍은 머리 아래 선과 같은 진한 회색 선 — 검은 선은 옅은 표에서 혼자 튀었다.
                                    boxShadow: `inset 0 1px 0 0 ${notion ? notionTokens.borderStrong : "#000000"}`,
                                },
                            },
                            ...(Array.isArray(footerSx)
                                ? footerSx
                                : footerSx
                                  ? [footerSx]
                                  : []),
                        ]}
                    />
                ),
            ),
        }),
        [
            // onRowClick/getRowId 는 ref 로 처리하므로 deps 에서 제외(인라인 콜백이어도 행 리마운트 안 됨).
            hasRowClick,
            // CSS 하이라이트 모드에서는 selectedRowId 가 components 를 재생성하지 않게 한다(행 재렌더 방지).
            // 함수형 selectedRowSx(per-row) 일 때만 selectedRowId 변경으로 components 를 갱신한다.
            useCssRowHighlight ? null : selectedRowId,
            selectedRowSx,
            rowHeight,
            stripedRowColor,
            rowDivider,
            columnHeight,
            rowHoverColor,
            rowHoverOpacity,
            VirtuosoScroller,
            footerHeight,
            footerSx,
            hasFooter,
            notion,
            notionTokens,
            // 열(spacer 행의 colSpan) · 열 폭 합(표 최소 폭)은 걸지 않는다(1.14.1) — ref · 표 상자 변수로 읽는다. 걸면 렌더마다 열 배열을 새로 만들거나
            // 분할을 열어 보이는 열이 바뀌는 화면에서 표(<table>)가 통째로 갈려 들어가 깜빡였다(고객 목록 분할 상세 — 사용자 지적).
            tableLayout,
            framed,
            autoRowHeight,
            mobileList,
            external,
            resizeOn,
        ],
    );
    rowComponentRef.current = (VirtuosoTableComponents as Record<string, unknown>).TableRow as React.ComponentType<any>;

    const resolvedVirtuosoComponents = VirtuosoTableComponents;
    // autoHeight 는 같은 표 부품(머리 · 줄 · 합계)을 가상화 없이 그대로 쓴다 — 칸 모양이 가상 표와 같다.
    const autoParts = VirtuosoTableComponents as Record<string, unknown>;
    const AutoTable = autoParts.Table as React.ComponentType<any>;
    const AutoTableHead = autoParts.TableHead as React.ComponentType<any>;
    const AutoTableBody = autoParts.TableBody as React.ComponentType<any>;
    const AutoTableRow = autoParts.TableRow as React.ComponentType<any>;
    const AutoTableFoot = autoParts.TableFoot as React.ComponentType<any>;

    // 머리 우클릭 메뉴 — 열은 매 렌더 columns 에서 다시 찾는다(고른 값 · 정렬 표시가 바로 따라오게). 열이 사라졌으면 그리지 않는다.
    const menuColumn = headerMenu ? columns.find((col) => String(col.id) === headerMenu.colId) : undefined;
    const closeHeaderMenu = () => setHeaderMenu(null);
    let headerMenuNode: React.ReactNode = null;
    if (headerMenu && menuColumn) {
        const colId = String(menuColumn.id);
        const canSort = Boolean((menuColumn.sortMenu ?? menuColumn.sortable) && onSort);
        const canFilter = hasColumnFilter(menuColumn);
        const activeSort = sortBy === colId ? sortDirection : undefined;
        // 메뉴 모양은 공용 HeaderMenu 한 벌이다(1.5.0) — 화면이 직접 띄우는 머리 메뉴와 같은 크기 · 체크 모양.
        headerMenuNode = (
            <HeaderMenu
                open
                anchorPosition={{ left: headerMenu.x, top: headerMenu.y }}
                onClose={closeHeaderMenu}
                sort={
                    canSort
                        ? {
                              active: activeSort ?? null,
                              clearable: Boolean(onSortClear),
                              onChange: (direction) => {
                                  if (direction) onSort?.(colId, direction);
                                  else onSortClear?.();
                              },
                          }
                        : undefined
                }
                filter={
                    canFilter
                        ? {
                              options: menuColumn.filterOptions ?? [],
                              value: menuColumn.filterValues ?? [],
                              onChange: (values) => menuColumn.onFilterChange?.(values),
                              multiple: menuColumn.filterMultiple !== false,
                              emptyLabel: menuColumn.filterEmptyLabel,
                              searchable: menuColumn.filterSearchable,
                          }
                        : undefined
                }
            />
        );
    }

    // 공통 테이블 내용
    const tableContent = (
        <Box
            ref={(el: HTMLDivElement | null) => {
                tableBoxRef.current = el;
                reorderBoxRef.current = el;
                colReorderBoxRef.current = el;
            }}
            // 바꾼 열 폭(1.8.0) — 칸 · 표 폭이 이 변수를 본다
            style={{ ...(resizeVars ?? {}), ...(absorbIndex >= 0 ? { "--vdt-fs": String(flexScale) } : {}), "--vdt-tmin-d": `${mobileList ? 0 : (tableMinWidth ?? 0)}px` } as React.CSSProperties}
            sx={
                {
                    position: "relative",
                    height: sizeAuto ? "auto" : "100%",
                    width: "100%",
                    // 머리 줄 그림자(1.25.0) — 내려가 있을 때만. 머리 안 고정 줄(pinnedRows)이 있으면 그 맨 아래 줄 밑에.
                    ...(headShadowValue
                        ? {
                              "& .MuiTableHead-root > tr > th": { transition: "box-shadow 0.15s" },
                              "&[data-vdt-head-lifted] .MuiTableHead-root > tr:last-of-type > th, &[data-vdt-head-lifted] .MuiTableHead-root > tr:last-of-type > td": { boxShadow: headShadowValue },
                          }
                        : {}),
                    // 줄 끌기 손잡이(1.14.0) — 첫 칸 왼쪽 끝에 떠 있고 줄에 마우스를 올릴 때만 보인다(자리를 차지하지 않는다).
                    ...(rowDragOn
                        ? {
                              "& .vdt-row-drag": {
                                  position: "absolute",
                                  // 칸 경계에 붙지 않게 4px 띄운다(1.14.2).
                                  left: 4,
                                  top: "50%",
                                  transform: "translateY(-50%)",
                                  zIndex: 1,
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: 16,
                                  height: 28,
                                  borderRadius: "4px",
                                  color: notion ? notionTokens.headerColor : muiTheme.palette.text.secondary,
                                  cursor: "grab",
                                  opacity: 0,
                                  transition: "opacity .1s",
                                  "& svg": { width: 16, height: 16 },
                                  "&:hover": { color: muiTheme.palette.text.primary, backgroundColor: notion ? notionTokens.hoverBg : "rgba(0,0,0,.06)" },
                              },
                              "& tbody tr:hover .vdt-row-drag, & .vdt-row-drag:focus-visible": { opacity: 1 },
                              // 손잡이 자리(1.20.0) — 노션풍 칸 여백(0 14px !important)이 인라인 24 를 덮어 내용이 손잡이 밑에 깔렸다. 여기서 다시 준다.
                              "& tbody tr td[data-vdt-drag-cell]:not([data-vdt-pad])": { paddingLeft: `${ROW_DRAG_LANE}px !important` },
                              // 넓힌 가운데 첫 칸은 머리 · 본문 모두 왼쪽 24 · 오른쪽 4 — 내용이 손잡이 오른쪽 자리의 가운데에 선다.
                              // 머리 칸도 :not([data-vdt-pad]) 를 붙인다(1.21.1) — 노션풍 머리 여백 규칙(th:not([data-vdt-pad]))과 우선순위가 같아 뒤에 적힌 그쪽이 이겨
                              // 머리 체크 상자가 줄 체크 상자보다 11px 왼쪽에 섰다(2026-11-18 사용자 지적 "체크 위치 밀리는 거").
                              "& thead tr th[data-vdt-drag-lane]:not([data-vdt-pad]), & tbody tr td[data-vdt-drag-lane]:not([data-vdt-pad])": {
                                  paddingLeft: `${ROW_DRAG_LANE}px !important`,
                                  paddingRight: "4px !important",
                              },
                          }
                        : {}),
                    // 줄 끌어 옮기기(1.9.0) — 손잡이 · 끌던 줄 흐리게 · 놓을 자리 선. 줄 DOM 은 속성만 바뀌고 React 는 다시 그리지 않는다
                    ...(reorder.on
                        ? {
                              "& .vdt-reorder-handle": {
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: 28,
                                  height: 28,
                                  padding: 0,
                                  border: 0,
                                  borderRadius: "4px",
                                  background: "none",
                                  color: notion ? notionTokens.headerColor : muiTheme.palette.text.secondary,
                                  cursor: "grab",
                                  touchAction: "none",
                                  "&:hover": { color: muiTheme.palette.text.primary, backgroundColor: notion ? notionTokens.hoverBg : "rgba(0,0,0,.06)" },
                                  "&:disabled": { opacity: 0.35, cursor: "not-allowed" },
                                  "&[aria-pressed=\"true\"]": { color: notion ? notionTokens.selectedBar : muiTheme.palette.primary.main, backgroundColor: notion ? notionTokens.selectedBg : "rgba(0,0,0,.06)" },
                              },
                              // 머리 안 고정 줄(pinnedRows)은 옮길 수 없다 — 손잡이를 감춘다
                              "& thead tr[data-vdt-pinned-row] .vdt-reorder-handle": { visibility: "hidden" },
                              "& tbody tr[data-vdt-dragging] > td": { opacity: 0.45 },
                              "& [data-vdt-drop-indicator]": { backgroundColor: notion ? notionTokens.selectedBar : muiTheme.palette.primary.main },
                          }
                        : {}),
                    // 열 순서 바꾸기(1.12.0) — 든 머리 칸 흐리게 · 놓을 자리 세로선 · 끄는 동안 손 모양. 터치 길게 누르기의 글자 말풍선은 막는다
                    ...(colReorder.on
                        ? {
                              "& thead th[data-vdt-colkey]": { WebkitTouchCallout: "none" },
                              "& thead th[data-vdt-col-dragging]": { opacity: 0.45 },
                              "& [data-vdt-col-drop-indicator]": { backgroundColor: notion ? notionTokens.selectedBar : muiTheme.palette.primary.main },
                              "&[data-vdt-col-reordering], &[data-vdt-col-reordering] *": { cursor: "grabbing !important" },
                          }
                        : {}),
                    "& .MuiTableHead-root": {
                        backgroundColor: (theme: Theme) =>
                            notion
                                ? `${notionTokens.bg} !important`
                                : theme.palette.mode === "dark"
                                  ? "#1e1e1e !important"
                                  : "#ffffff !important",
                    },
                    // 선택 행 CSS 하이라이트 (selectedRowId 변경 시 이 컨테이너만 갱신, 행 재렌더 없음).
                    ...(selectedRowCssSx ?? {}),
                    ...(pickedCssSx ?? {}),
                    // 열 폭 손잡이(1.8.0) — 머리 칸(sticky 라 자리 기준이 된다) 오른쪽 끝 7px. 선은 호버 · 끄는 동안만 보인다(평소에 그으면 칸 사이 세로선이 두 겹이다).
                    ...(resizeOn
                        ? {
                              "& thead th [data-vdt-resize]": {
                                  position: "absolute",
                                  top: 0,
                                  right: 0,
                                  bottom: 0,
                                  width: "7px",
                                  cursor: "col-resize",
                                  zIndex: 1,
                                  "&::after": {
                                      content: '""',
                                      position: "absolute",
                                      top: 0,
                                      bottom: 0,
                                      right: 0,
                                      width: "2px",
                                      backgroundColor: notion ? notionTokens.selectedBar : muiTheme.palette.primary.main,
                                      opacity: 0,
                                      transition: "opacity 0.12s ease",
                                  },
                                  "&:hover::after, &[data-active]::after": { opacity: 1 },
                              },
                          }
                        : {}),
                    // 고정 열 칸은 뒤로 지나가는 칸을 가려야 해 바탕을 칠한다. 줄 호버 색은 줄(tr)에 칠해지므로 고정 칸에도 같은 색을 준다.
                    "& tbody td[data-vdt-pinned]": {
                        backgroundColor: notion
                            ? notionTokens.bg
                            : muiTheme.palette.background.paper,
                    },
                    // 칸 단위로 누르는 칸 — 칸에만 호버 바탕.
                    "& tbody td[data-vdt-cell-click]": { cursor: "pointer" },
                    "& tbody td[data-vdt-cell-click]:hover": {
                        backgroundColor: notion
                            ? notionTokens.hoverBg
                            : muiTheme.palette.mode === "dark"
                              ? "rgba(255, 255, 255, 0.06)"
                              : "rgba(0, 0, 0, 0.04)",
                    },
                    ...(notion && hasRowClick
                        ? {
                              "& tbody tr:hover td[data-vdt-pinned]": {
                                  backgroundColor: notionTokens.hoverBg,
                              },
                          }
                        : {}),
                    // 끝 칸 스크롤바 자리(scrollbarGutter) — 아래 노션풍 칸 여백(!important)보다 뒤에 와야 하므로 객체 끝에서 다시 준다(gutterSx).
                    // 노션풍 — 머리·칸의 인라인 style(padding·fontWeight)을 덮어야 해서 !important 다.
                    // 셀렉터를 컨테이너에서 내리는 것은 행 컴포넌트를 건드리지 않기 위해서다(행 재렌더 비용).
                    ...(notion
                        ? {
                              // 바깥 테두리 — 업무함 표(border 1px + radius 4px)와 같다. 가상화라 내용 높이에 맞춰 줄이지 못하고
                              // 종이 안쪽 여백 안에서 세로를 꽉 채운다. 머리의 윗선·좌우선은 이 테두리가 대신한다.
                              ...(framed
                                  ? {
                                        border: `1px solid ${notionTokens.borderStrong}`,
                                        borderRadius: "4px",
                                    }
                                  : {
                                        // 틀 없이 — 바깥 상자 바탕이 비치지 않게 표를 종이 색으로 칠한다.
                                        "& table": { backgroundColor: notionTokens.bg },
                                    }),
                              overflow: "hidden",
                              // 머리 칸 안의 인라인 상자(아이콘 + 글자를 묶은 inline-flex 머리 · 머리글 필터 단추)는 기준선에 서서 아래에
                              // 글자 내림 자리가 남아 글자가 1~3px 위로 떠 보였다(1.4.3) — 칸 가운데에 세운다.
                              "& thead tr th > *": { verticalAlign: "middle" },
                              // 머리 칸은 한 줄(1.5.0) — 칸 폭보다 긴 머리글 · 아이콘이 두 줄로 꺾여 머리 줄이 높아졌다(조직 칸이 많은 계약 목록).
                              // 넘치면 말줄임, 전체 이름은 title(글자 머리) 툴팁으로 본다. 높이는 columnHeight 그대로다.
                              "& thead > tr > th": { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
                              "& thead > tr > th > *": { maxWidth: "100%" },
                              // 정렬 화살표 자리는 sortPlacement(칸 맞춤)가 정한다(1.10.4 — 표 꼴과 상관없이)
                              "& thead tr th:not([data-vdt-pad])": { padding: "0 14px !important" },
                              "& thead tr th": {
                                  height: columnHeight,
                                  boxSizing: "border-box",
                                  fontSize: 13,
                                  fontWeight: "500 !important",
                                  color: notionTokens.headerColor,
                                  backgroundColor: `${notionTokens.bg} !important`,
                                  // 틀 없는 표를 도구 줄과 한 상자에 넣으면 머리 위 경계가 없다 — 그때만 윗선(headerTopBorder).
                                  borderTop: !framed && headerTopBorder ? `1px solid ${notionTokens.borderStrong}` : "none",
                                  borderBottom: `1px solid ${notionTokens.borderStrong}`,
                                  // 칸 사이 세로선 — 마지막 칸 뒤에는 긋지 않는다(바깥 테두리와 겹쳐 두 줄로 보인다).
                                  borderRight: `1px solid ${notionTokens.border}`,
                                  "&:last-of-type": { borderRight: "none" },
                              },
                              "& tbody tr td:not([data-vdt-pad])": {
                                  padding: "0 14px !important",
                              },
                              "& tbody tr td": {
                                  fontSize: 14,
                                  borderBottom: `1px solid ${notionTokens.border}`,
                              },
                              // 마지막 줄 아래선 — 틀 바닥(또는 합계 줄의 윗선)과 맞닿으면 긋지 않는다. 두 선이 겹쳐 굵은 이중선으로 보였다(2026-10-17).
                              // 맞닿는 경우: 내용 높이만큼 서는 표(autoHeight), 줄이 영역보다 길어 끝까지 내리면 바닥에 닿는 표, 합계 줄이 있는 표.
                              // 줄이 적어 아래가 비는 표는 그대로 긋는다 — 줄이 어디서 끝나는지 보여야 한다.
                              // autoHeight 라도 틀이 없으면(framed=false) 맞닿는 바닥선이 없다 — 마지막 줄 아래선을 남긴다(1.9.3, 업무함 구성원 목록 "마지막 줄 아래 구분선이 없다").
                              // 합계 줄(footer)은 가상 표에서 틀 바닥에 붙는다 — 줄이 적으면 마지막 줄과 합계 줄 사이가 비므로 선을 남긴다(1.22.2, 업무함 매출 목록
                              // "세로 스크롤이 없으면 마지막 줄 아래선이 있어야"). 맞닿는 것은 내용 높이 표(sizeAuto)이거나 줄이 넘쳐 끝까지 내린 때뿐이다.
                              ...(data.length > 0 && ((sizeAuto && framed) || listOverflows || (hasFooter && sizeAuto))
                                  ? { [`& tbody tr[data-index="${data.length - 1}"]:not([data-vdt-pinned-row]) td`]: { borderBottom: "none" } }
                                  : {}),
                          }
                        : {}),
                    ...gutterSx,
                } as SxProps<Theme>
            }
        >
            {reorder.indicator}
            {colReorder.indicator}
            {/* 테이블 — autoHeight 면 가상화 없이 모든 줄을 그리고 높이는 내용을 따른다(페이지가 굴린다). */}
            {autoHeight ? (
                // 표의 오른쪽 덧여백(framed 16px)은 가상 스크롤러용이다 — 여기서는 상자 폭을 16px 넘겨 늘 가로 막대가 섰다(1.9.2, 업무 기여도 상세 창).
                <Box sx={{ overflowX: "auto", width: "100%", "& > .MuiTable-root": { marginRight: 0 } }}>
                    <AutoTable>
                        {mobileList ? null : <AutoTableHead>{fixedHeaderContent()}</AutoTableHead>}
                        <AutoTableBody>
                            {data.map((item, index) => (
                                <AutoTableRow
                                    key={getRowId ? String(getRowId(item, index)) : index}
                                    item={item}
                                    data-index={index}
                                >
                                    {rowContent(index, item)}
                                </AutoTableRow>
                            ))}
                        </AutoTableBody>
                        {hasFooter && !mobileList ? <AutoTableFoot>{fixedFooterContent()}</AutoTableFoot> : null}
                    </AutoTable>
                </Box>
            ) : scrollParent === null ? null : ( // 바깥 스크롤 요소를 아직 못 얻었으면 기다린다
                <TableVirtuoso
                    key={tableKey}
                    ref={virtuosoRef}
                    data={data}
                    totalCount={onLoadMore ? data.length + 1 : data.length}
                    defaultItemHeight={estimatedItemHeight}
                    fixedItemHeight={autoRowHeight ? undefined : estimatedItemHeight}
                    // 폰 목록은 머리 줄 · 합계 줄 없이 카드만
                    fixedHeaderContent={mobileList ? undefined : fixedHeaderContent}
                    fixedFooterContent={hasFooter && !mobileList ? fixedFooterContent : undefined}
                    itemContent={rowContent}
                    // 키 함수는 쓸 때만 넘긴다 — computeItemKey={undefined} 를 그대로 넘기면 react-virtuoso 의 기본 키 함수가 undefined 로 덮여
                    // "n is not a function" 으로 표 전체가 그려지지 않았다(1.3.0, 2026-10-18).
                    {...(rowKeyFromId && getRowId
                        ? { computeItemKey: (index: number, item: T) => (item ? getRowId(item, index) : `vdt-${index}`) }
                        : {})}
                    endReached={handleEndReached}
                    scrollerRef={(el) => {
                        scrollerElRef.current = el instanceof HTMLElement ? el : null;
                        checkListOverflow();
                    }}
                    totalListHeightChanged={checkListOverflow}
                    style={external ? undefined : { height: "100%" }}
                    // 바깥 스크롤(1.7.0) — 앱 셸처럼 페이지가 굴리는 화면(머리 접기 · 맨 위로 · 당겨서 새로고침은 바깥 것이 그대로 한다)
                    {...(external ? { customScrollParent: scrollParent as HTMLElement } : {})}
                    increaseViewportBy={{
                        top: viewportBufferTop,
                        bottom: viewportBufferBottom,
                    }}
                    overscan={virtuosoOverscan}
                    // 첫 그림부터 앞쪽 줄을 그린다(1.7.3 — 다시 연 화면이 잠깐 비지 않게). 줄 수보다 많으면 virtuoso 가 경고하므로 줄인다
                    {...(initialItemCount && data.length > 0 ? { initialItemCount: Math.min(initialItemCount, data.length) } : {})}
                    followOutput={false}
                    components={resolvedVirtuosoComponents}
                />
            )}

            {/* 빈 데이터 표시 — 노션풍은 머리 아래에 옅은 글 한 줄(업무함 목록 표의 빈 목록과 같은 모양). */}
            {data.length === 0 && !loading && !hasPinnedRows && notion && typeof emptyMessage === "string" && (
                <Box
                    sx={{
                        position: sizeAuto ? "static" : "absolute",
                        top: mobileList ? 0 : columnHeight,
                        left: 0,
                        right: 0,
                        py: 6,
                        // 좌우 16px — 틀 없는 표(framed=false · 폰 목록)는 안쪽 여백이 없어 긴 안내 글이 화면 끝까지 닿았다(1.6.1)
                        px: 2,
                        textAlign: "center",
                        fontSize: 14,
                        color: notionTokens.emptyColor,
                        // 글 한 줄뿐이라 누를 것이 없다 — 머리 칸 클릭 · 우클릭을 가로채지 않게.
                        pointerEvents: "none",
                    }}
                >
                    {emptyMessage}
                </Box>
            )}
            {data.length === 0 && !loading && !hasPinnedRows && !(notion && typeof emptyMessage === "string") && (
                <Box
                    sx={{
                        // 높이를 내용에 맞추는 표(autoHeight · scrollParent — 폰 셸 목록)는 표 높이가 0 이라 덮는 상자에 안내가 보이지 않았다(1.20.1,
                        // 2026-11-17 업무함 문자 주소록 — 빈 카드 한 줄만 보임). 그때는 제자리에 그린다 — 여백은 안내 요소가 정한다(글자 안내는 위아래 48).
                        ...(sizeAuto ? { position: "static", py: typeof emptyMessage === "string" ? 6 : 0 } : { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }),
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 2,
                        px: 2, // 틀 없는 표에서도 안내 글이 화면 끝에 닿지 않게(1.6.1)
                        textAlign: "center",
                        // 표 전체(머리 포함)를 덮는 상자라 빈 목록에서 머리 칸 정렬 · 우클릭 메뉴가 먹지 않았다(1.4.2) —
                        // 상자는 통과시키고 가운데 내용(안내 · 단추)만 눌리게 한다.
                        pointerEvents: "none",
                        "& > *": { pointerEvents: "auto" },
                    }}
                >
                    {typeof emptyMessage === "string" ? (
                        <>
                            <Box
                                sx={{
                                    width: 48,
                                    height: 48,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    borderRadius: "50%",
                                    backgroundColor: "#f5f5f5",
                                    color: "#999",
                                }}
                            >
                                📄
                            </Box>
                            <Typography
                                variant="body1"
                                sx={{ color: "text.secondary" }}
                            >
                                {emptyMessage}
                            </Typography>
                        </>
                    ) : (
                        emptyMessage
                    )}
                </Box>
            )}

            {headerMenuNode}

            {/* 로딩 스피너 */}
            {shouldShowLoading && (
                <>
                    {LoadingComponent ? (
                        <LoadingComponent
                            visible={loading}
                            onComplete={handleLoadingComplete}
                        />
                    ) : loadingGate ? (
                        // 앱 전역 로딩 관문(1.11.0) — 앱이 기본 로딩 표시를 대신 그릴지 정한다(예: 앱 시작 화면을 붙잡고 아무것도 안 그림).
                        // 관문이 기본 표시를 쓰겠다면 fallback 을 그대로 그린다.
                        React.createElement(loadingGate, {
                            visible: Boolean(loading),
                            onComplete: handleLoadingComplete,
                            fallback: (
                                <LoadingProgress
                                    visible={loading}
                                    onComplete={handleLoadingComplete}
                                    size={40}
                                    indicator={<CssSpinner />}
                                    sx={{
                                        top: `${columns.some((col) => col.group) ? columnHeight * 2 : columnHeight}px`,
                                        bottom: `${hasFooter ? footerHeight ?? rowHeight : 0}px`,
                                    }}
                                    background={{ show: data.length === 0, opacity: 0.8 }}
                                />
                            ),
                        })
                    ) : (
                        <LoadingProgress
                            visible={loading}
                            onComplete={handleLoadingComplete}
                            size={40}
                            indicator={<CssSpinner />}
                            sx={{
                                top: `${
                                    columns.some((col) => col.group)
                                        ? columnHeight * 2
                                        : columnHeight
                                }px`,
                                // 푸터(합계 행)가 있으면 그 높이만큼 아래를 잘라, 헤더~푸터 사이 내용 영역 중앙에 스피너를 둔다.
                                bottom: `${hasFooter ? footerHeight ?? rowHeight : 0}px`,
                            }}
                            background={{
                                show: data.length === 0, // 최초 로딩에만 배경 표시
                                opacity: 0.8,
                            }}
                        />
                    )}
                </>
            )}
        </Box>
    );

    // 노션풍은 사방 여백 — 업무함처럼 표가 종이 가장자리에 붙지 않는다(좌우 paddingX, 상하 NOTION_PADDING_Y).
    const notionFramePadding = notion && framed
        ? { paddingRight: paddingX, paddingTop: NOTION_PADDING_Y, paddingBottom: NOTION_PADDING_Y }
        : {};

    return showPaper ? (
        <Paper
            className="grow"
            elevation={1}
            sx={{
                padding: 0,
                paddingLeft: paddingX,
                ...notionFramePadding,
                boxSizing: "border-box",
                height: sizeAuto ? "auto" : "100%",
                minHeight: 0,
                flex: sizeAuto ? "none" : 1,
                display: "flex",
                flexDirection: "column",
            }}
        >
            {tableContent}
        </Paper>
    ) : (
        <Box
            className="grow"
            style={{
                padding: 0,
                paddingLeft: paddingX,
                ...notionFramePadding,
                boxSizing: "border-box",
                height: sizeAuto ? "auto" : "100%",
                minHeight: 0,
                flex: sizeAuto ? "none" : 1,
                display: "flex",
                flexDirection: "column",
            }}
        >
            {tableContent}
        </Box>
    );
}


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
let loadingGate: React.ComponentType<VirtualDataTableLoadingGateProps> | null = null;
export function setVirtualDataTableLoadingGate(gate: React.ComponentType<VirtualDataTableLoadingGateProps> | null): void {
    loadingGate = gate;
}

export const VirtualDataTable = memo(VirtualDataTableComponent) as <T>(
    props: VirtualDataTableProps<T>,
) => React.JSX.Element;
