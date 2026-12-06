import type { VDTDateFormat } from "./dateFormat";
/**
 * types.ts - Virtual Data Table Types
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
import type { SxProps, Theme } from "@mui/material";
import { OverlayScrollbarProps } from "@ehfuse/overlay-scrollbar";
import type { HeaderMenuOption } from "./HeaderMenu";

/**
 * 테이블 컬럼 정의 인터페이스
 */
export interface DataColumn<T> {
    id: keyof T | string; // 컬럼 식별자 (데이터 객체의 키)
    text: string | React.ReactNode; // 컬럼 헤더에 표시될 텍스트
    width?: string | number; // 컬럼 너비 (px 또는 %)
    sortable?: boolean; // 정렬 가능 여부
    align?: "left" | "center" | "right"; // 텍스트 정렬 방향
    style?: React.CSSProperties; // 추가 스타일
    render?: (item: T, index: number) => React.ReactNode; // 커스텀 렌더링 함수
    /**
     * 날짜 칸 서식(1.15.0) — "date" | "datetime" | "time" | "month". 칸 값(value 또는 item[id])이 어떤 날짜 꼴이든 앱 서식대로 그린다
     * (setVirtualDataTableDateFormats, 기본 YY-MM-DD · YY-MM-DD HH:mm · HH:mm · YYYY-MM). render 가 있으면 render 가 그린다.
     */
    format?: VDTDateFormat;
    /** 칸 값 꺼내기(1.15.0) — format 이 읽을 값. 없으면 item[id]. */
    value?: (item: T) => unknown;
    group?: string; // 그룹 헤더명
    footer?: (data: T[]) => React.ReactNode; // 하단 합계(tfoot) 셀 렌더링 함수 (전체 표시 데이터 전달)
    footerColSpan?: number; // 하단 합계 셀이 차지할 컬럼 수 (이만큼 뒤 컬럼의 footer 셀은 생략됨)
    /**
     * 가로로 밀어도 왼쪽에 붙어 있는 열. 붙는 자리는 앞쪽 고정 열들의 width 합이라 고정 열은 width 를 숫자(px)로 준다.
     * 여러 앞 열(지원사업 · 대상자 …)을 함께 세워 두는 넓은 표에서 쓴다.
     */
    pinned?: "left";
    /** 머리 칸(th)에 그대로 얹을 속성 — 끌어서 열 순서 바꾸기(draggable · onDrop …)나 title 같은 것. style 은 기본 머리 모양 위에 덮인다. */
    headerProps?: Omit<React.ThHTMLAttributes<HTMLTableCellElement>, "align">;
    /** 본문 칸의 줄마다 다른 스타일(완료 줄 흐리게 · 칸 바탕 등). column.style 위에 덮인다. */
    cellStyle?: (item: T, index: number) => React.CSSProperties;
    /**
     * 본문 칸 안쪽 여백. 주면 기본(variant 별) 여백 대신 이 값을 쓴다 — 칸 안에 단추를 꽉 채워 넣는 열(회차 칸 등)처럼
     * 여백을 따로 줘야 하는 열에 쓴다.
     */
    cellPadding?: string | number;
    /**
     * 머리 칸 안쪽 여백(1.21.0). 주면 기본(variant 별 — 노션풍은 0 14px) 여백 대신 이 값을 쓴다 — 머리에 체크박스 · 아이콘을 두는 좁은 열에서
     * cellPadding 과 함께 준다(본문만 여백을 빼면 머리 칸 내용이 넘치거나 본문과 가운데가 어긋난다).
     */
    headerPadding?: string | number;
    /** 줄의 대표 칸(이름 · 제목) — 본문 글자를 15px 로 키운다. 화면마다 첫 칸에 fontSize 15 를 적던 것을 대신한다. */
    primary?: boolean;
    /**
     * 칸 하나를 누르는 표(근태 주간 · 예약 아젠다 — 칸마다 다른 날 · 사람). 주면 그 칸에 호버 바탕이 생기고, 누르면 이 함수만 불린다
     * (줄의 onRowClick 은 불리지 않는다).
     */
    onCellClick?: (item: T, index: number, event: React.MouseEvent) => void;
    /**
     * 폰 목록(mobile)에서 이 열이 설 자리(1.6.0). 주지 않으면 첫 열은 title, 나머지는 meta 다.
     * title 제목(굵게 · 첫 줄) · thumb 왼쪽 사진 · badge 제목 오른쪽(상태 칩) · sub 제목 아래 한 줄 · meta 아래 "머리글 값" 묶음 · false 숨김.
     */
    mobile?: VDTMobileSlot | false;
    /** 폰 목록 meta 줄의 이름 — 기본은 머리글(text)이 글일 때 그 글. false 면 이름 없이 값만. */
    mobileLabel?: React.ReactNode | false;
    /**
     * 칸을 아래 줄까지 합친다 — 그 줄에서 합칠 줄 수를 돌려주고, 위 칸에 덮인 줄에서는 0 을 돌려준다(칸을 그리지 않는다).
     * 가상화로 보이는 줄만 그리면 덮은 칸이 사라질 수 있어 autoHeight 표 · 줄이 적은 표에서만 쓴다.
     */
    rowSpan?: (item: T, index: number) => number;
    /**
     * 칸을 오른쪽 열까지 합친다(1.3.0) — 그 줄에서 합칠 열 수를 돌려준다(1 = 합치지 않음). 덮인 오른쪽 열의 칸은 그리지 않는다.
     * 줄마다 칸 구성이 다른 표(일정 줄은 책임자 · 참조자 두 칸을 참석자 한 칸으로)에서 쓴다.
     */
    colSpan?: (item: T, index: number) => number;
    /**
     * width 를 비운 열(남는 폭을 나눠 갖는 열)의 최소 폭 px(1.3.0). 표의 최소 폭은 열마다 width(숫자) 또는 minWidth 의 합이 되고,
     * 틀이 그보다 좁으면 가로로 민다 — 제목처럼 남는 폭을 다 가져가되 좁은 화면에서 0 으로 접히면 안 되는 열.
     */
    minWidth?: number;
    /**
     * 머리 우클릭 메뉴의 거르기 값 목록(1.4.0). onFilterChange 와 함께 주면 머리를 우클릭했을 때 이 값들이 고르기 목록으로 뜬다.
     * 값은 글자다(빈 글자 = 비어 있음 같은 값도 그대로 쓴다). 거르는 일 자체는 소비처가 한다 — 표는 고른 값만 알린다.
     */
    filterOptions?: HeaderMenuOption[];
    /** 값 ""(비어 있음) 항목을 끝에 더한다 — 그 이름(1.5.0, 예: "지역 없음"). */
    filterEmptyLabel?: string;
    /** 맨 위 찾기 칸(1.5.0) — 기본: 값이 10개를 넘으면. */
    filterSearchable?: boolean;
    /** 지금 걸린 거르기 값(1.4.0). 하나라도 있으면 머리글이 강조색 + 거르기 아이콘으로 선다(걸린 줄 모르고 "왜 몇 줄 없지" 하지 않게). */
    filterValues?: string[];
    /** 거르기 값이 바뀔 때(1.4.0) — 다 풀면 빈 배열. */
    onFilterChange?: (values: string[]) => void;
    /** 여러 값을 함께 고르는지(기본 true). false 면 하나만 — 고르면 메뉴가 닫히고, 같은 값을 다시 고르면 풀린다. */
    filterMultiple?: boolean;
    /**
     * 머리 우클릭 메뉴에 정렬 항목을 둘지(1.4.1, 기본: sortable 과 같다). 머리를 직접 그리는 열(자기 정렬 표시 · 머리 클릭을 headerProps 로 다는 열)은
     * sortable 을 켜면 표의 정렬 표시 · 클릭이 겹치므로, sortable 없이 이것만 true 로 메뉴에 정렬을 둔다. sortable 열에서 false 면 메뉴에서 뺀다.
     */
    sortMenu?: boolean;
    /** false 면 이 열은 머리 우클릭 메뉴를 띄우지 않는다(브라우저 메뉴는 여전히 막는다, 1.4.0). */
    headerMenu?: boolean;
    /**
     * false 면 열 순서 바꾸기(columnReorder)에서 빠진다(1.12.0) — 이 열은 들 수도, 다른 열이 이 자리로 올 수도 없다.
     * 선택 칸(체크박스) · 늘 앞에 서야 하는 칸에 준다. 고정 열(pinned) · 줄 손잡이 열은 주지 않아도 빠진다.
     */
    reorderable?: boolean;
    /**
     * false 면 열 폭 끌어 바꾸기(columnResize)에서 빠진다(1.13.0) — 머리 칸 오른쪽 경계 손잡이를 그리지 않고, columnWidths 에 이 열의 폭이 있어도 쓰지 않는다
     * (늘 width). 줄 번호 · 선택 칸처럼 폭이 정해진 칸에 준다.
     */
    resizable?: boolean;
}

/** 정렬 방향 타입 */
export type SortDirection = "asc" | "desc";

export interface SortableFilter {
    sortBy?: string;
    sortDirection?: SortDirection;
}

/**
 * OverlayScrollbarProps에서 children을 제외한 타입
 */
export type VDTOverlayScrollbarProps = Omit<OverlayScrollbarProps, "children">;

/** 뷰포트 바깥 미리 렌더링 버퍼 범위 타입이다. */
export interface ViewportBuffer {
    top?: number;
    bottom?: number;
}

/** 가상화 렌더링 overscan 범위 타입이다. */
export interface VDTOverscan {
    main?: number;
    reverse?: number;
}

/**
 * 데이터 기반 가상화 테이블 컴포넌트 Props
 */
/** 폰 목록에서 열이 설 자리(1.6.0) */
export type VDTMobileSlot = "title" | "thumb" | "badge" | "sub" | "meta";

/** 폰 목록 설정(1.6.0) */
export interface VDTMobileConfig<T> {
    /** 폰 목록으로 바꿀 미디어쿼리 — 기본 "(max-width:599.95px)"(MUI sm 미만) */
    query?: string;
    /** 줄 하나를 통째로 그린다 — 주면 열의 mobile 자리 대신 이것을 쓴다. 줄 누름 · 선택 표시는 표가 그대로 한다. */
    renderRow?: (item: T, index: number) => React.ReactNode;
}

/** 열 폭 끌어 바꾸기 설정(1.8.0) */
export interface VDTColumnResizeConfig {
    /** 열에 minWidth 가 없을 때 줄일 수 있는 최소 폭 px — 기본 48 */
    minWidth?: number;
}

/** 열 순서 바꾸기 설정(1.12.0) */
export interface VDTColumnReorderConfig {
    /** 머리 칸을 이만큼 누르고 있어야 열을 든다 ms — 기본 400. 그 전에 움직이면 클릭 · 고르기 · 굴리기로 본다 */
    holdMs?: number;
}

/** 열 키(String(column.id)) → 바꾼 폭 px(1.8.0). 없는 열은 column.width 그대로다. */
export type VDTColumnWidths = Record<string, number>;

export interface VirtualDataTableProps<T> {
    data: T[]; // 표시할 데이터 배열
    totalCount: number; // 총 데이터 개수
    loading?: boolean; // 로딩 상태
    columns: DataColumn<T>[]; // 테이블 컬럼 정의
    onRowClick?: (item: T, index: number) => void; // 행 클릭 이벤트 핸들러
    getRowId?: (item: T, index: number) => string | number; // 행 식별자 반환 함수
    selectedRowId?: string | number | null; // 강조 표시할 선택 행 식별자
    selectedRowSx?:
        | SxProps<Theme>
        | ((item: T, index: number) => SxProps<Theme>); // 선택 행 스타일 (기본값: 없음)
    rowHeight?: number; // 행 높이 (px)
    columnHeight?: number; // 컬럼 헤더 높이 (px, 기본값: 56)
    striped?: string | boolean; // Zebra striping (true: 기본 회색, string: 지정 색상, false: 없음)
    rowDivider?: boolean; // 행 구분선 표시 여부 (기본값: true)
    onSort?: (columnId: string, direction: SortDirection) => void; // 정렬 이벤트 핸들러
    /**
     * 정렬 풀기(1.4.0) — 주면 머리 우클릭 메뉴에 "정렬 풀기" 가 서고(그 열로 정렬 중일 때), 같은 방향을 다시 고르면 이것을 부른다.
     * 기본 정렬로 되돌릴 수 있는 목록만 준다.
     */
    onSortClear?: () => void;
    /**
     * 머리 칸 우클릭(1.4.0). 브라우저 메뉴는 늘 막는다. true 를 돌려주거나 event.preventDefault() 를 부르면 "처리했다" 로 보고
     * 기본 머리 메뉴(정렬 · 거르기)를 띄우지 않는다 — 화면이 이미 가진 머리 메뉴를 우클릭에도 열 때 쓴다.
     * 묶음 머리(group) 칸에서는 부르지 않는다.
     */
    onHeaderContextMenu?: (column: DataColumn<T>, event: React.MouseEvent<HTMLTableCellElement>) => boolean | void;
    onLoadMore?: (offset: number, limit: number) => void; // 더 많은 데이터 로드 요청 핸들러
    sortBy?: string; // 현재 정렬 필드
    sortDirection?: SortDirection; // 현재 정렬 방향
    showPaper?: boolean; // Paper 컴포넌트 표시 여부
    paddingX?: string | number; // 테이블 좌우 패딩 (기본값: "1rem")
    paddingTop?: string | number; // 테이블 상단 패딩 (기본값: 0)
    paddingBottom?: string | number; // 테이블 하단 패딩 (기본값: 0)
    rowHoverColor?: string; // 행 hover 시 배경색 (기본값: "#000000", 다크 모드에서 밝기만 자동 반전)
    rowHoverOpacity?: number; // 행 hover 시 배경 투명도 0-1 (기본값: 0.06)
    viewportBuffer?: number | ViewportBuffer; // 뷰포트 위/아래 미리 렌더링 버퍼 px (기본값: rowHeight 기반 자동 계산)
    overscan?: number | VDTOverscan; // 가상화 overscan 범위 px (기본값: rowHeight 기반 자동 계산)
    initialItemCount?: number; // 첫 그림에 바로 그릴 줄 수(1.7.3) — 가상 목록은 줄 높이를 먼저 재느라 처음 몇 프레임 줄을 그리지 않아, 화면을 다시 열면 목록이 잠깐 비었다
    scrollbars?: VDTOverlayScrollbarProps; // 스크롤바 커스터마이징 옵션
    emptyMessage?: string | React.ReactNode; // 데이터가 없을 때 표시할 메시지 (기본값: "NO DATA")
    LoadingComponent?: React.ComponentType<{
        visible?: boolean;
        onComplete?: () => void;
    }>; // 외부 Loading 컴포넌트
    showFooter?: boolean; // 하단 합계 행(tfoot) 표시 여부 (기본값: 컬럼에 footer 가 하나라도 있으면 자동 표시)
    footerHeight?: number; // 하단 합계 행 높이 (px, 기본값: rowHeight)
    footerSx?: SxProps<Theme>; // 하단 합계 행(tfoot) 스타일
    /**
     * 표 생김새. "notion" 은 @ehfuse/taskbox 목록표와 같은 노션풍이다 — 낮은 머리(40px)·13px 회색 머리글·칸 사이 세로선·
     * 옅은 가로선·단색 호버. 업무함 표와 나란히 쓰이는 목록(전자결재·게시판)이 다른 제품처럼 보이지 않게 둔 값이다.
     * 기본값 "default" 는 종전 모양 그대로다. columnHeight·paddingX·rowHoverColor 를 따로 주면 그 값이 이긴다.
     */
    variant?: "default" | "notion";
    /**
     * 노션풍 선 색(1.11.3) — 바깥 틀 · 머리줄 아래 · 칸 사이 선을 모두 이 색으로 칠한다. 안 주면 기본 NOTION_LINE_COLOR(밝은 화면 #cccccc(1.24.0, 예전 #d9d8d5) — 모든 선이 한 색).
     * 표를 놓는 화면의 다른 선(카드 테두리 등)과 맞출 때 준다. 노션풍이 아니면 쓰지 않는다.
     */
    borderColor?: string;
    /**
     * 노션풍 바깥 틀(1px 테두리 · 4px 모서리 · 종이 사방 여백)을 그린다(기본 true). 이미 테두리를 두른 상자 안에 표를 꽉 채워 넣을 때 false —
     * 테두리 · 여백 없이 표만 그리고 표 바탕을 종이 색으로 칠한다.
     */
    framed?: boolean;
    /**
     * 머리 줄 윗선(노션풍 · framed={false} 일 때). 틀 없는 표를 머리 줄(도구 줄)과 한 상자에 넣으면 표 머리 위가 경계 없이 붙는다 —
     * 이 선이 그 경계를 긋는다. 틀이 있는 표는 바깥 테두리가 윗선이라 쓰지 않는다. 기본 false.
     */
    headerTopBorder?: boolean;
    /**
     * 오른쪽 끝 칸에 스크롤바 자리를 비운다(1.11.1, 기본 false — 켜지 않으면 예전 그대로). 표 스크롤바(OverlayScrollbar)는 내용 위에 겹쳐 떠서,
     * 끝 칸이 오른쪽 맞춤(날짜 · 금액)이면 스크롤바가 나올 때 글자를 가렸다. true 면 스크롤바 막대 폭(scrollbars.thumb.width, 기본 8) + 8px(막대 둘레 여백, 1.11.2 — 기본 16px),
     * 숫자면 그 px 만큼 끝 칸(머리 · 본문)의 오른쪽 안쪽 여백에 더한다.
     */
    scrollbarGutter?: boolean | number;
    /**
     * 줄 높이 방식. "fixed"(기본)는 모든 줄을 rowHeight 로 박는다(합계 줄 떨림 방지). "auto" 는 rowHeight 를 최소 높이로 두고
     * 내용(여러 줄 글 · 칸 안 단추 두 줄)만큼 늘어난다.
     */
    rowHeightMode?: "fixed" | "auto";
    /**
     * 열 폭 방식. "fixed"(기본)는 column.width 대로, "auto" 는 내용에 맞춰 열 폭이 정해지고 표가 틀보다 넓어지면 가로로 민다.
     * 열 수가 데이터마다 달라지는 표(피벗 · 월별 표)에서 쓴다. 가상화로 보이는 줄만 그리므로 줄이 아주 많은 표에는 맞지 않는다.
     */
    tableLayout?: "fixed" | "auto";
    /**
     * 이 줄을 칸 나눔 없이 한 칸(모든 열 병합)으로 그린다 — 묶음 머리 줄(업체 이름 · 소계)처럼. null/undefined 를 돌려주면 보통 줄이다.
     * 누르면 onRowClick 이 같은 item 으로 불린다(접기 · 펴기는 소비처가).
     */
    renderFullWidthRow?: (item: T, index: number) => React.ReactNode | null | undefined;
    /** renderFullWidthRow 줄의 칸(td) 스타일 — 바탕색 · 여백. */
    fullWidthRowSx?: SxProps<Theme>;
    /**
     * 표 자체 스크롤 없이 내용 높이만큼 그린다(가상화 없음) — 페이지에 얹어 페이지가 굴리는 표(근태 표 등).
     * 머리 줄은 페이지 기준으로 붙지 않는다(가로로 넘치면 표 상자가 옆으로 민다). onLoadMore 는 쓰지 않는다.
     */
    autoHeight?: boolean;
    /** 줄 우클릭 — 끌어서 민 뒤가 아니면 부른다. */
    onRowContextMenu?: (item: T, index: number, event: React.MouseEvent) => void;
    /**
     * 머리 줄 바로 아래 붙어 스크롤과 무관하게 늘 보이는 줄들(1.3.0) — "미확인 · 검수 대기" 처럼 놓치면 안 되는 줄을 목록 위에 세운다.
     * 본문(data)과 같은 열 · 칸 렌더 · 묶음 띠 줄(renderFullWidthRow) · 클릭 · 우클릭 · 선택 줄 모양을 쓴다(onRowClick 의 index 는 이 배열 안의 순번).
     * 같은 줄을 data 에도 넣으면 두 번 보이니 소비처가 뺀다.
     */
    pinnedRows?: T[];
    /** pinnedRows 영역의 최대 높이 px — 넘치면 그 영역만 따로 굴린다(기본: 제한 없음). */
    pinnedRowsMaxHeight?: number;
    /** pinnedRows 영역(본문과의 경계선 등) 스타일. 기본은 노션풍 진한 회색 아랫선 1px. */
    pinnedRowsSx?: SxProps<Theme>;
    /**
     * data 가 "바뀌면"(길이가 줄거나 첫 줄이 달라지면) 맨 위로 되돌릴지(기본 true). 묶음 접기 · 완료 숨기기처럼 줄이 빠져도
     * 보던 자리를 지켜야 하는 목록은 false 로 두고, 조건이 바뀔 때 맨 위로 보내려면 표에 key 를 바꿔 다시 그린다(1.3.0).
     */
    resetScrollOnDataChange?: boolean;
    /**
     * 줄의 React key 를 getRowId 값으로 둔다(기본 false = 순번). 줄 안에 입력 중인 칸(인라인 편집)이 있는 목록은 켠다 —
     * 순번 key 면 위에 줄이 끼어들 때 입력 상태가 다른 줄로 옮겨 간다(1.3.0). getRowId 가 줄마다 달라야 한다.
     */
    rowKeyFromId?: boolean;
    /** 목록 끝에 닿을 때마다 부른다(1.3.0) — onLoadMore 와 달리 최소 개수 · 같은 길이 재요청 막기 없이 그대로 알린다(소비처가 중복을 거른다). */
    onEndReached?: () => void;
    /**
     * 노션풍 색 모드(1.3.0). 기본은 MUI 테마의 palette.mode 를 따른다 — 앱 테마는 밝은데 이 화면만 어둡게 그리는 경우(업무함 다크 스위치) 준다.
     */
    colorMode?: "light" | "dark";
    /**
     * 폰 목록(1.6.0) — 화면이 좁으면(query) 머리 줄 없이 줄마다 카드 한 칸(사진 · 제목 · 칩 · 아래 정보 줄)으로 그린다.
     * 가상화 · 더 불러오기 · 줄 누름 · 선택 줄 표시는 표와 같다. 칸 자리는 열의 mobile 로 정하고, 통째로 바꾸려면 renderRow.
     * 머리(정렬 · 거르기) · 합계 줄 · 고정 줄은 폰 목록에서 그리지 않는다. true 면 기본 설정.
     */
    mobile?: boolean | VDTMobileConfig<T>;
    /**
     * 바깥 스크롤 상자(1.7.0) — 주면 표는 자기 스크롤 없이 내용 높이로 서고, 이 요소의 스크롤에 맞춰 보이는 줄만 그린다
     * (react-virtuoso customScrollParent). 페이지 전체가 굴러가는 화면(앱 셸 · 머리 접기 · 맨 위로 FAB)에 목록을 얹을 때 쓴다.
     * null 이면(아직 요소를 못 얻음) 그리지 않고 기다린다.
     */
    scrollParent?: HTMLElement | null;
    /**
     * 머리 줄 그림자(1.25.0) — 목록을 내려 머리 줄 밑으로 줄이 지나갈 때만 머리 줄 아래에 그림자를 깐다(맨 위면 없다).
     * 기본 켬. false 면 끈다, 글이면 그 box-shadow 값을 쓴다. 자기 스크롤 표와 바깥 스크롤(scrollParent) 표 모두 — 스크롤이 없는 autoHeight 표와 폰 목록은 없다.
     */
    headerShadow?: boolean | string;
    /**
     * 머리 칸 오른쪽 경계를 끌어 열 폭을 바꾼다(1.8.0). 경계를 두 번 누르면 그 열을 처음 폭(column.width)으로 되돌린다.
     * 폰 목록(mobile)으로 그릴 때는 손잡이도 바꾼 폭도 쓰지 않는다. 끄면(기본) 종전과 같다.
     */
    columnResize?: boolean | VDTColumnResizeConfig;
    /**
     * 바꾼 열 폭(1.8.0) — 표는 저장소를 모른다. 소비처가 계정 · 브라우저 어디에 둘지 정해 넘긴다.
     * 주지 않으면 표 안에서만 기억한다(다시 그리면 사라진다). columnResize 가 켜졌을 때만 쓴다.
     */
    columnWidths?: VDTColumnWidths;
    /** 열 폭이 바뀌었을 때 — 끌기를 놓을 때 한 번(끄는 동안은 부르지 않는다), 두 번 눌러 되돌리면 그 열 키를 뺀 값으로(1.8.0). */
    onColumnWidthsChange?: (widths: VDTColumnWidths) => void;
    /**
     * 줄 끌어 옮기기(1.9.0) — 주면 첫 칸에 손잡이(⋮⋮)가 서고, 끌어 놓으면 onReorder(from, to) 를 부른다. 표는 data 를 바꾸지 않는다 —
     * 소비처가 바꿔 넘기면 그대로 다시 그린다. 정렬 · 거르기가 걸려 보이는 순서가 저장 순서와 다를 때는 disabledReason 으로 막는다.
     * 폰 목록(mobile)에서는 카드 왼쪽에 손잡이가 선다. 키보드: 손잡이에 초점 → Space → ↑ ↓ → Space.
     */
    rowReorder?: VDTRowReorderConfig<T>;
    /**
     * 줄을 끌어 다른 곳(사이드바 폴더 등)에 놓기(1.14.0). 마우스를 올리면 첫 칸 왼쪽 끝에 손잡이(⋮⋮)가 떠오르고(absolute — 칸 폭 · 줄 높이를 바꾸지 않는다),
     * **그 손잡이만** 끌린다 — 줄의 나머지 자리는 그대로 끌어서 가로로 민다(overlay-scrollbar). 놓는 쪽은 dataTransfer 의 type 으로 받는다.
     * getData 가 돌려준 글이 실린다(여러 줄을 함께 옮기려면 부르는 쪽이 고른 줄들을 묶어 돌려준다).
     */
    /** canDrag(1.18.0) — false 인 줄은 손잡이를 그리지 않는다(드라이브의 폴더 줄처럼 옮길 수 없는 줄). */
    /** onStart · onEnd(1.19.0) — 끌기 시작(실린 줄들 — 고른 줄을 끌면 고른 줄 모두) · 끝(놓았든 그만뒀든). 끄는 동안 놓을 곳이 받을지 판단할 상태를 들 때. */
    rowDrag?: { type: string; getData: (item: T, index: number) => string; label?: string; canDrag?: (item: T, index: number) => boolean; onStart?: (items: T[]) => void; onEnd?: () => void };
    /**
     * 체크 칸 없이 여러 줄 고르기(1.16.0) — Ctrl(⌘)+클릭은 그 줄을 넣고 빼며 onRowClick 을 부르지 않는다(상세가 열리지 않는다).
     * Shift+클릭은 마지막으로 누른 줄부터 그 줄까지. 그냥 클릭 · Esc 는 고른 것을 비운다. 고른 줄은 옅은 바탕으로 칠한다.
     * rowDrag 와 함께 쓰면 고른 줄 하나를 끌 때 고른 줄이 모두 실린다(getData 값을 ","로 잇는다).
     * onChange — 고른 줄 id(getRowId) 가 바뀔 때. selected 를 주면 고른 것을 소비처가 쥔다(체크 칸 목록 — Ctrl · Shift 클릭이 체크를 바꾼다).
     * 1.17.0 부터 onRowClick 이 있는 표는 기본으로 켜진다(폰 목록 제외) — 끄려면 false.
     */
    multiSelect?: boolean | { selected?: (string | number)[]; onChange?: (ids: string[]) => void };
    /**
     * ↑ · ↓ 로 연 줄 옮기기(1.23.0) — 마지막으로 누른 표(표 밖을 누르면 풀린다)에 연 줄(selectedRowId)이 있으면
     * 위 · 아래 줄의 onRowClick 을 부르고 그 줄이 보이게 굴린다. 분할 · 드로어 상세처럼 "연 줄" 이 있는 목록에서 줄을 넘겨 보는 데 쓴다.
     * onRowClick 과 selectedRowId 가 있는 표는 기본으로 켜진다(폰 목록 제외) — 끄려면 false.
     * 입력 칸 · 메뉴 안의 키, Alt · Ctrl · ⌘ · Shift 를 함께 누른 키는 건드리지 않는다.
     */
    rowKeyNav?: boolean;
    /**
     * 열 순서 바꾸기(1.12.0) — 머리 칸을 길게(holdMs, 기본 400ms) 누르면 열을 들고, 좌우로 끌어 놓으면 그 자리로 옮긴다.
     * 길게 누르기 전에 움직이면 예전 그대로(정렬 클릭 · 글자 고르기 · 굴리기). 끄는 동안 Esc 로 그만둔다.
     * 줄 손잡이 열 · 고정 열(pinned) · reorderable: false 열은 옮기지 않고, 묶음 머리(group)가 있으면 같은 묶음 안에서만 옮긴다.
     * 폰 목록(mobile)으로 그릴 때는 끌기도 바꾼 순서도 쓰지 않는다. 끄면(기본) 종전과 같다.
     */
    columnReorder?: boolean | VDTColumnReorderConfig;
    /**
     * 바꾼 열 순서(1.12.0) — 열 키(String(column.id)) 배열. 표는 저장소를 모른다 — 소비처가 둘 곳을 정해 넘긴다.
     * 주지 않으면 표 안에서만 기억한다(다시 그리면 사라진다). 배열에 없는 열은 원래 자리 순서를 지키고, 모르는 키는 버린다.
     * columnReorder 가 켜졌을 때만 쓴다.
     */
    columnOrder?: string[];
    /** 열 순서가 바뀌었을 때 — 놓을 때 한 번, 모든 열 키를 새 순서로(1.12.0). */
    onColumnOrderChange?: (order: string[]) => void;
}

/** 줄 끌어 옮기기 설정(1.9.0) */
export interface VDTRowReorderConfig<T> {
    /** 놓았을 때 — from · to 는 data 안 순번이고 to 는 옮긴 뒤 그 줄이 설 자리(arrayMove(data, from, to) 와 같다). 같은 자리면 부르지 않는다 */
    onReorder: (from: number, to: number, item: T) => void;
    /** 이 줄을 끌 수 있나(기본 모두). 끌 수 없는 줄은 손잡이를 그리지 않는다 */
    canDrag?: (item: T, index: number) => boolean;
    /** 끌기를 막는 이유(정렬 · 거르기 중 등) — 주면 손잡이를 흐리게 그리고 누를 수 없다. 손잡이 title 로 보인다 */
    disabledReason?: string;
    /** 손잡이 열 폭 px(기본 36) */
    handleWidth?: number;
    /** 손잡이 aria-label(기본 "순서 옮기기") */
    handleLabel?: string;
}
