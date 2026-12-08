(function () {
  "use strict";

  const BidRules = window.BidRules;

  const AMOUNT_AND_COUNT_FIELDS = new Set([
    "배정예산",
    "추정가격",
    "관급금액",
    "기초금액",
    "예정가격",
    "낙찰자투찰금액",
    "투찰금액",
    "금차계약금액",
    "총계약금액",
    "입찰자수",
    "개찰순위"
  ]);

  const PERCENT_FIELDS = new Set([
    "낙찰자투찰율",
    "투찰율",
    "낙찰하한율",
    "지역의무공동도급비율"
  ]);

  const PAGE_SIZE = 100;

  const state = {
    noticeFile: null,
    bidFile: null,
    bidAllFile: null,
    noticeData: null,
    bidData: null,
    bidAllData: null,
    pipeline: null,
    evaluation: null,
    selectedTagFilter: "ALL",
    searchQuery: "",
    currentPage: 1,
    showAllRows: false
  };

  // DOM references
  const tabButtons = Array.from(document.querySelectorAll('[role="tab"]'));
  const tabPanels = Array.from(document.querySelectorAll('[role="tabpanel"]'));

  const inputNoticeCsv = document.getElementById("input-notice-csv");
  const inputBidCsv = document.getElementById("input-bid-csv");
  const inputBidAllCsv = document.getElementById("input-bid-all-csv");
  const noticeFileNameEl = document.getElementById("notice-file-name");
  const bidFileNameEl = document.getElementById("bid-file-name");
  const bidAllFileNameEl = document.getElementById("bid-all-file-name");
  const cardFileNotice = document.getElementById("card-file-notice");
  const cardFileBid = document.getElementById("card-file-bid");
  const cardFileBidAll = document.getElementById("card-file-bid-all");
  const overallStatusEl = document.getElementById("loader-overall-status");
  const pipelineSummaryEl = document.getElementById("pipeline-summary");
  const summaryNoticeCountsEl = document.getElementById("summary-notice-counts");
  const summaryBidCountsEl = document.getElementById("summary-bid-counts");
  const summaryJoinCountsEl = document.getElementById("summary-join-counts");
  const loaderErrorEl = document.getElementById("loader-error");

  const dashboardEmptyStateEl = document.getElementById("dashboard-empty-state");
  const dashboardContentEl = document.getElementById("dashboard-content");

  const kpiTotalRecordsEl = document.getElementById("kpi-total-records");
  const kpiPrivateExcludedEl = document.getElementById("kpi-private-excluded");
  const kpiExceptionRecordsEl = document.getElementById("kpi-exception-records");
  const kpiExceptionRateEl = document.getElementById("kpi-exception-rate");
  const kpiTotalTagsEl = document.getElementById("kpi-total-tags");
  const kpiCleanRecordsEl = document.getElementById("kpi-clean-records");
  const kpiR1UndeterminedEl = document.getElementById("kpi-r1-undetermined");

  const axesGridEl = document.getElementById("axes-grid");
  const tagFilterBarEl = document.getElementById("tag-filter-bar");
  const exceptionSearchInput = document.getElementById("exception-search-input");
  const tableFilteredCountEl = document.getElementById("table-filtered-count");
  const exceptionTableBodyEl = document.getElementById("exception-table-body");

  const paginationEl = document.getElementById("table-pagination");
  const paginationInfoEl = document.getElementById("pagination-info");
  const btnPrevPage = document.getElementById("btn-prev-page");
  const btnNextPage = document.getElementById("btn-next-page");
  const btnToggleAll = document.getElementById("btn-toggle-all");

  function initTabs() {
    if (tabButtons.length === 0 || tabPanels.length === 0) {
      return;
    }

    function activateTab(targetTabId, shouldFocus) {
      tabButtons.forEach((button) => {
        const isTarget = button.dataset.tab === targetTabId;
        button.classList.toggle("is-active", isTarget);
        button.setAttribute("aria-selected", String(isTarget));
        button.setAttribute("tabindex", isTarget ? "0" : "-1");

        if (isTarget && shouldFocus) {
          button.focus();
        }
      });

      tabPanels.forEach((panel) => {
        const isTarget = panel.dataset.panel === targetTabId;
        panel.classList.toggle("is-active", isTarget);
        panel.hidden = !isTarget;
      });
    }

    tabButtons.forEach((button, index) => {
      button.addEventListener("click", () => {
        activateTab(button.dataset.tab, false);
      });

      button.addEventListener("keydown", (event) => {
        let nextIndex = null;

        if (event.key === "ArrowRight") {
          nextIndex = (index + 1) % tabButtons.length;
        } else if (event.key === "ArrowLeft") {
          nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
        } else if (event.key === "Home") {
          nextIndex = 0;
        } else if (event.key === "End") {
          nextIndex = tabButtons.length - 1;
        }

        if (nextIndex !== null) {
          event.preventDefault();
          activateTab(tabButtons[nextIndex].dataset.tab, true);
        }
      });
    });

    activateTab(tabButtons[0].dataset.tab, false);
    window.RadarTabs = { activate: (id) => activateTab(id, false) };
  }

  function parseNumericField(rawValue) {
    if (rawValue === null || rawValue === undefined) {
      return null;
    }
    const cleaned = String(rawValue).replace(/,/g, "").replace(/%/g, "").trim();
    if (!cleaned) {
      return null;
    }
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function findHeaderLineOffset(text) {
    let pos = 0;
    while (pos < text.length) {
      let lineEnd = text.indexOf("\n", pos);
      if (lineEnd === -1) {
        lineEnd = text.length;
      }
      const rawLine = text.slice(pos, lineEnd).replace(/\r$/, "").replace(/^\uFEFF/, "");
      if (rawLine.startsWith('"조달방식"')) {
        return pos;
      }
      pos = lineEnd + 1;
    }
    return -1;
  }

  function parseCsvMatrix(csvText) {
    const rows = [];
    let currentRow = [];
    let currentField = "";
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i += 1) {
      const ch = csvText[i];

      if (inQuotes) {
        if (ch === '"') {
          if (csvText[i + 1] === '"') {
            currentField += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          currentField += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        currentRow.push(currentField);
        currentField = "";
      } else if (ch === "\r") {
        if (csvText[i + 1] === "\n") {
          i += 1;
        }
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
      } else if (ch === "\n") {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
      } else {
        currentField += ch;
      }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      rows.push(currentRow);
    }

    return rows.filter((row) => !(row.length === 1 && row[0] === ""));
  }

  function normalizeRow(headers, values) {
    const record = {};
    for (let i = 0; i < headers.length; i += 1) {
      const key = headers[i];
      const raw = values[i] !== undefined ? values[i] : "";
      if (AMOUNT_AND_COUNT_FIELDS.has(key) || PERCENT_FIELDS.has(key)) {
        record[key] = parseNumericField(raw);
      } else {
        record[key] = raw.trim();
      }
    }
    return record;
  }

  function parseProcurementCsvText(decodedText, expectedKind) {
    const cleanText = decodedText.replace(/^\uFEFF/, "");
    const headerOffset = findHeaderLineOffset(cleanText);
    if (headerOffset === -1) {
      throw new Error('"조달방식"으로 시작하는 헤더 줄을 찾지 못했습니다. 조달데이터허브 CSV 파일인지 확인해 주세요.');
    }

    const matrix = parseCsvMatrix(cleanText.slice(headerOffset));
    if (matrix.length < 2) {
      throw new Error("CSV 헤더 아래에 데이터 행이 존재하지 않습니다.");
    }

    const headers = matrix[0].map((h) => h.replace(/^\uFEFF/, "").trim());
    const headerSet = new Set(headers);

    if (expectedKind === "notice" && !headerSet.has("입찰진행상태값")) {
      throw new Error("선택한 파일에 '입찰진행상태값' 컬럼이 없습니다. [입찰공고 내역(010R)] 파일이 맞는지 확인해 주세요.");
    }
    if ((expectedKind === "bid" || expectedKind === "bidAll") && !headerSet.has("낙찰자선정여부")) {
      throw new Error("선택한 파일에 '낙찰자선정여부' 컬럼이 없습니다. [기업별 투찰 및 계약내역(011R)] 파일이 맞는지 확인해 주세요.");
    }

    const records = [];
    for (let i = 1; i < matrix.length; i += 1) {
      records.push(normalizeRow(headers, matrix[i]));
    }

    return { headers, records };
  }

  async function readUtf16LeCsvFile(file, expectedKind) {
    const buffer = await file.arrayBuffer();
    const decoder = new TextDecoder("utf-16le");
    const decodedText = decoder.decode(buffer);
    return parseProcurementCsvText(decodedText, expectedKind);
  }

  function filterCleaningNotices(records) {
    return records.filter((row) => {
      const title = String(row.공고명 || "");
      return title.includes("청소") && !title.includes("청소년");
    });
  }

  function mergeBidRow(existing, incoming) {
    const merged = Object.assign({}, existing);
    Object.keys(incoming).forEach((key) => {
      const curr = merged[key];
      const next = incoming[key];
      const currEmpty = curr === null || curr === undefined || curr === "";
      const nextEmpty = next === null || next === undefined || next === "";
      if (currEmpty && !nextEmpty) {
        merged[key] = next;
      }
    });
    return merged;
  }

  function buildBidderRowKey(bidRow) {
    const bizNo = String(bidRow.업체사업자등록번호 || "").trim();
    const company = String(bidRow.업체명 || "").trim();
    const amount = bidRow.투찰금액 !== null && bidRow.투찰금액 !== undefined ? bidRow.투찰금액 : "";
    const rank = bidRow.개찰순위 !== null && bidRow.개찰순위 !== undefined ? bidRow.개찰순위 : "";
    const winnerFlag = String(bidRow.낙찰자선정여부 || "").trim();
    return `${bizNo || company}|${amount}|${rank}|${winnerFlag}`;
  }

  function buildJoinedDataset(noticeRecords, bidSources) {
    const filteredNotices = filterCleaningNotices(noticeRecords);

    let bidTotalCount = 0;
    let bidFilteredCount = 0;
    const bidsByNoticeNo = new Map();
    const dedupMapByNoticeNo = new Map();

    bidSources.forEach((sourceRecords) => {
      if (!Array.isArray(sourceRecords)) {
        return;
      }
      bidTotalCount += sourceRecords.length;
      const filtered = filterCleaningNotices(sourceRecords);
      bidFilteredCount += filtered.length;

      filtered.forEach((bidRow) => {
        const noticeNo = String(bidRow.입찰공고번호 || "").trim();
        if (!noticeNo) {
          return;
        }
        let noticeList = bidsByNoticeNo.get(noticeNo);
        let dedupMap = dedupMapByNoticeNo.get(noticeNo);
        if (!noticeList) {
          noticeList = [];
          dedupMap = new Map();
          bidsByNoticeNo.set(noticeNo, noticeList);
          dedupMapByNoticeNo.set(noticeNo, dedupMap);
        }

        const dedupKey = buildBidderRowKey(bidRow);
        if (dedupMap.has(dedupKey)) {
          const existingIdx = dedupMap.get(dedupKey);
          noticeList[existingIdx] = mergeBidRow(noticeList[existingIdx], bidRow);
        } else {
          dedupMap.set(dedupKey, noticeList.length);
          noticeList.push(bidRow);
        }
      });
    });

    let matchedNoticeCount = 0;
    let matchedBidRowCount = 0;
    const joinedRecords = filteredNotices.map((noticeRow) => {
      const key = String(noticeRow.입찰공고번호 || "").trim();
      const matchedBids = key ? bidsByNoticeNo.get(key) || [] : [];
      if (matchedBids.length > 0) {
        matchedNoticeCount += 1;
        matchedBidRowCount += matchedBids.length;
      }
      const winnerBid =
        matchedBids.find((row) => String(row.낙찰자선정여부 || "").trim() === "Y") || null;

      return {
        notice: noticeRow,
        bid: winnerBid,
        bids: matchedBids
      };
    });

    return {
      noticeTotalCount: noticeRecords.length,
      noticeFilteredCount: filteredNotices.length,
      bidTotalCount,
      bidFilteredCount,
      bidUniqueNoticeCount: bidsByNoticeNo.size,
      joinedTotalCount: joinedRecords.length,
      matchedCount: matchedNoticeCount,
      matchedBidRowCount,
      unmatchedCount: joinedRecords.length - matchedNoticeCount,
      joinedRecords
    };
  }

  function showError(message) {
    if (!message) {
      loaderErrorEl.hidden = true;
      loaderErrorEl.textContent = "";
      return;
    }
    loaderErrorEl.textContent = message;
    loaderErrorEl.hidden = false;
  }

  function updateLoaderStatus() {
    const hasNotice = Boolean(state.noticeData);
    const hasBid = Boolean(state.bidData);
    const hasBidAll = Boolean(state.bidAllData);
    const hasAnyBid = hasBid || hasBidAll;

    if (hasNotice && hasAnyBid) {
      const bidLabel = hasBid && hasBidAll
        ? "010R + 011R(낙찰·전체투찰 병합) 로드 완료"
        : hasBidAll
          ? "010R + 011R(전체투찰자) 로드 완료"
          : "010R + 011R 로드 완료";
      overallStatusEl.textContent = bidLabel;
      overallStatusEl.classList.add("is-ready");
    } else if (hasNotice || hasAnyBid) {
      overallStatusEl.textContent = hasNotice
        ? "011R 파일(낙찰/계약 또는 전체 투찰자)을 선택해 주세요"
        : "입찰공고 내역(010R) 파일을 선택해 주세요";
      overallStatusEl.classList.remove("is-ready");
    } else {
      overallStatusEl.textContent = "파일을 선택해 주세요";
      overallStatusEl.classList.remove("is-ready");
    }
  }

  function renderPipelineSummary(pipeline) {
    if (!pipeline) {
      pipelineSummaryEl.hidden = true;
      return;
    }
    summaryNoticeCountsEl.textContent =
      `전체 ${pipeline.noticeTotalCount.toLocaleString("ko-KR")}건 → 필터 후 ${pipeline.noticeFilteredCount.toLocaleString("ko-KR")}건`;
    summaryBidCountsEl.textContent =
      `전체 ${pipeline.bidTotalCount.toLocaleString("ko-KR")}건 → 필터 후 ${pipeline.bidFilteredCount.toLocaleString("ko-KR")}건 (고유 공고 ${pipeline.bidUniqueNoticeCount.toLocaleString("ko-KR")}건)`;
    summaryJoinCountsEl.textContent =
      `총 ${pipeline.joinedTotalCount.toLocaleString("ko-KR")}건 (공고 매칭 ${pipeline.matchedCount.toLocaleString("ko-KR")}건 · 투찰행 ${pipeline.matchedBidRowCount.toLocaleString("ko-KR")}건 · 미매칭 ${pipeline.unmatchedCount.toLocaleString("ko-KR")}건)`;
    pipelineSummaryEl.hidden = false;
  }

  function renderOverviewKpis(pipeline, evaluation) {
    const total = pipeline.joinedTotalCount;
    const exceptionCount = evaluation.exceptionRecords.length;
    const cleanCount = total - exceptionCount;
    const rate = total > 0 ? ((exceptionCount / total) * 100).toFixed(1) : "0.0";
    const sev = evaluation.severityCounts || { high: 0, medium: 0, info: 0 };
    const privateCount = pipeline.joinedRecords.filter((r) => r.notice.계약방법 === "수의계약").length;

    kpiTotalRecordsEl.textContent = `${total.toLocaleString("ko-KR")}건`;
    kpiPrivateExcludedEl.textContent = `수의계약 ${privateCount.toLocaleString("ko-KR")}건은 R1·R5·R6 제외`;
    kpiExceptionRecordsEl.textContent = `${exceptionCount.toLocaleString("ko-KR")}건`;
    kpiExceptionRateEl.textContent = `분석 대상의 ${rate}%`;
    kpiTotalTagsEl.textContent = `${sev.high.toLocaleString("ko-KR")}건`;
    const kpiSevSub = document.getElementById("kpi-severity-sub");
    if (kpiSevSub) {
      kpiSevSub.textContent = `중간 ${sev.medium.toLocaleString("ko-KR")}건 · 참고 ${sev.info.toLocaleString("ko-KR")}건`;
    }
    kpiCleanRecordsEl.textContent = `${cleanCount.toLocaleString("ko-KR")}건`;
    kpiR1UndeterminedEl.textContent = `R1 판단불가 ${evaluation.r1UndeterminedCount.toLocaleString("ko-KR")}건`;
  }

  function selectTagFilter(tagId, scrollToTable) {
    state.selectedTagFilter = tagId;
    state.currentPage = 1;
    renderAxesGrid();
    renderTagFilterBar();
    renderExceptionTable();
    if (scrollToTable) {
      const section = document.querySelector(".exception-table-section");
      if (section) {
        section.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  window.RadarApp = {
    selectTagFilter,
    getState: () => state
  };

  function renderAxesGrid() {
    const evaluation = state.evaluation;
    if (!evaluation) {
      return;
    }
    axesGridEl.replaceChildren();

    evaluation.axes.forEach((axis) => {
      const axisEl = document.createElement("div");
      axisEl.className = `axis-column axis-column--${axis.id}`;

      const headerEl = document.createElement("div");
      headerEl.className = "axis-column-header";

      const titleWrap = document.createElement("div");
      const titleEl = document.createElement("h3");
      titleEl.className = "axis-title";
      titleEl.textContent = axis.name;

      const descEl = document.createElement("p");
      descEl.className = "axis-desc";
      descEl.textContent = axis.description;

      titleWrap.appendChild(titleEl);
      titleWrap.appendChild(descEl);

      const axisCount = evaluation.axisCounts[axis.id]?.recordCount || 0;
      const badgeEl = document.createElement("span");
      badgeEl.className = "axis-count-badge";
      badgeEl.textContent = `${axisCount.toLocaleString("ko-KR")}건`;

      headerEl.appendChild(titleWrap);
      headerEl.appendChild(badgeEl);
      axisEl.appendChild(headerEl);

      const listEl = document.createElement("div");
      listEl.className = "rule-card-list";

      evaluation.rules
        .filter((rule) => rule.axis === axis.id)
        .forEach((rule) => {
          const isDisabled = rule.status === "disabled";
          const count = evaluation.ruleCounts[rule.id] || 0;
          const isSelected = state.selectedTagFilter === rule.id;

          const cardBtn = document.createElement("button");
          cardBtn.type = "button";
          cardBtn.className = "rule-card";
          if (isDisabled) {
            cardBtn.classList.add("is-disabled");
            cardBtn.disabled = true;
          }
          if (isSelected) {
            cardBtn.classList.add("is-selected");
          }

          const topRow = document.createElement("div");
          topRow.className = "rule-card-top";

          const idGroup = document.createElement("div");
          idGroup.className = "rule-id-group";

          const codeEl = document.createElement("span");
          codeEl.className = "rule-code";
          codeEl.textContent = rule.id;

          const nameEl = document.createElement("span");
          nameEl.className = "rule-name";
          nameEl.textContent = rule.name;

          idGroup.appendChild(codeEl);
          idGroup.appendChild(nameEl);

          if (rule.severity) {
            const sevBadge = document.createElement("span");
            sevBadge.className = `sev-badge sev-badge--${rule.severity}`;
            sevBadge.textContent = evaluation.severity[rule.severity].label;
            idGroup.appendChild(sevBadge);
          }

          if (rule.badge) {
            const estBadge = document.createElement("span");
            estBadge.className = "mini-badge mini-badge--estimate";
            estBadge.textContent = rule.badge;
            idGroup.appendChild(estBadge);
          }

          const countEl = document.createElement("span");
          countEl.className = "rule-count";
          if (isDisabled) {
            countEl.classList.add("rule-count--zero");
            countEl.textContent = "-";
          } else {
            if (count === 0) {
              countEl.classList.add("rule-count--zero");
            }
            countEl.textContent = `${count.toLocaleString("ko-KR")}건`;
          }

          topRow.appendChild(idGroup);
          topRow.appendChild(countEl);
          cardBtn.appendChild(topRow);

          const descEl = document.createElement("div");
          descEl.className = "rule-desc";
          descEl.textContent = rule.description;
          cardBtn.appendChild(descEl);

          const subMeta = document.createElement("div");
          subMeta.className = "rule-sub-meta";

          if (isDisabled) {
            const disabledBadge = document.createElement("span");
            disabledBadge.className = "mini-badge mini-badge--disabled";
            disabledBadge.textContent = rule.statusText || "비활성";
            subMeta.appendChild(disabledBadge);
          }
          if (rule.excludesPrivateContract) {
            const excludeBadge = document.createElement("span");
            excludeBadge.className = "mini-badge mini-badge--exclude";
            excludeBadge.textContent = "수의계약 제외";
            subMeta.appendChild(excludeBadge);
          }
          if (rule.id === "R1") {
            const unkBadge = document.createElement("span");
            unkBadge.className = "mini-badge mini-badge--undetermined";
            unkBadge.textContent = `판단불가 ${evaluation.r1UndeterminedCount.toLocaleString("ko-KR")}건`;
            subMeta.appendChild(unkBadge);
          }

          if (subMeta.childElementCount > 0) {
            cardBtn.appendChild(subMeta);
          }

          if (!isDisabled) {
            cardBtn.addEventListener("click", () => {
              selectTagFilter(isSelected ? "ALL" : rule.id);
            });
          }

          listEl.appendChild(cardBtn);
        });

      axisEl.appendChild(listEl);
      axesGridEl.appendChild(axisEl);
    });
  }

  function renderTagFilterBar() {
    const evaluation = state.evaluation;
    if (!evaluation) {
      return;
    }
    tagFilterBarEl.replaceChildren();

    function createPill(id, label, countText) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-pill";
      if (state.selectedTagFilter === id) {
        btn.classList.add("is-active");
      }

      const labelSpan = document.createElement("span");
      labelSpan.textContent = label;
      btn.appendChild(labelSpan);

      if (countText !== null && countText !== undefined) {
        const countSpan = document.createElement("span");
        countSpan.className = "filter-pill-count";
        countSpan.textContent = `(${countText})`;
        btn.appendChild(countSpan);
      }

      btn.addEventListener("click", () => {
        selectTagFilter(id);
      });
      return btn;
    }

    tagFilterBarEl.appendChild(
      createPill("ALL", "전체 예외", evaluation.exceptionRecords.length.toLocaleString("ko-KR"))
    );
    ["high", "medium", "info"].forEach((sevId) => {
      tagFilterBarEl.appendChild(
        createPill(
          `SEV_${sevId}`,
          `심각도 ${evaluation.severity[sevId].label}`,
          (evaluation.severityCounts[sevId] || 0).toLocaleString("ko-KR")
        )
      );
    });

    evaluation.rules
      .filter((rule) => rule.status !== "disabled")
      .forEach((rule) => {
        const label = rule.badge ? `${rule.id} ${rule.name} · ${rule.badge}` : `${rule.id} ${rule.name}`;
        tagFilterBarEl.appendChild(
          createPill(rule.id, label, (evaluation.ruleCounts[rule.id] || 0).toLocaleString("ko-KR"))
        );
      });

    if (evaluation.r1UndeterminedCount > 0) {
      tagFilterBarEl.appendChild(
        createPill(
          "R1_UNDETERMINED",
          "R1 판단불가",
          evaluation.r1UndeterminedCount.toLocaleString("ko-KR")
        )
      );
    }
  }

  function getFilteredTableRecords() {
    const evaluation = state.evaluation;
    if (!evaluation) {
      return [];
    }

    let baseList;
    if (state.selectedTagFilter === "ALL") {
      baseList = evaluation.exceptionRecords;
    } else if (state.selectedTagFilter.startsWith("SEV_")) {
      const sevId = state.selectedTagFilter.slice(4);
      baseList = evaluation.exceptionRecords.filter((rec) => rec.severity === sevId);
    } else if (state.selectedTagFilter === "R1_UNDETERMINED") {
      baseList = evaluation.evaluatedRecords.filter((rec) => rec.r1Undetermined);
    } else {
      baseList = evaluation.exceptionRecords.filter((rec) =>
        rec.tags.some((tag) => tag.ruleId === state.selectedTagFilter)
      );
    }

    const q = state.searchQuery.trim().toLowerCase();
    if (!q) {
      return baseList;
    }

    return baseList.filter((rec) => {
      const no = String(rec.noticeNo || "").toLowerCase();
      const name = String(rec.notice.공고명 || "").toLowerCase();
      const org = String(rec.notice.수요기관 || "").toLowerCase();
      const evidence = rec.tags.map((t) => t.evidenceText).join(" ").toLowerCase();
      return no.includes(q) || name.includes(q) || org.includes(q) || evidence.includes(q);
    });
  }

  function renderExceptionTable() {
    const filtered = getFilteredTableRecords();
    tableFilteredCountEl.textContent = `${filtered.length.toLocaleString("ko-KR")}건`;
    exceptionTableBodyEl.replaceChildren();

    if (filtered.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 5;
      td.className = "empty-table-cell";
      td.textContent = "조건에 해당하는 예외 건이 없습니다.";
      tr.appendChild(td);
      exceptionTableBodyEl.appendChild(tr);
      paginationEl.hidden = true;
      return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.currentPage > totalPages) {
      state.currentPage = totalPages;
    }

    const startIdx = state.showAllRows ? 0 : (state.currentPage - 1) * PAGE_SIZE;
    const endIdx = state.showAllRows ? filtered.length : Math.min(filtered.length, startIdx + PAGE_SIZE);
    const visibleRows = filtered.slice(startIdx, endIdx);

    const fragment = document.createDocumentFragment();

    visibleRows.forEach((rec) => {
      const tr = document.createElement("tr");

      // 1. 공고번호
      const tdNo = document.createElement("td");
      tdNo.className = "col-notice-no";
      const codeEl = document.createElement("div");
      codeEl.className = "notice-no-code";
      codeEl.textContent = rec.noticeNo || "-";
      const subNoEl = document.createElement("div");
      subNoEl.className = "notice-meta-sub";
      const bidCountSuffix = rec.bids && rec.bids.length > 1 ? ` · 투찰 ${rec.bids.length.toLocaleString("ko-KR")}건` : "";
      subNoEl.textContent = `${rec.notice.계약방법 || "-"} · 차수 ${rec.notice.입찰공고차수 || "-"}${bidCountSuffix}`;
      tdNo.appendChild(codeEl);
      tdNo.appendChild(subNoEl);
      const tlBtn = document.createElement("button");
      tlBtn.type = "button";
      tlBtn.className = "link-btn";
      tlBtn.textContent = "타임라인 보기 →";
      tlBtn.addEventListener("click", () => {
        if (window.RadarFeatures) {
          window.RadarFeatures.openTimeline(rec.noticeNo);
        }
      });
      tdNo.appendChild(tlBtn);

      // 2. 공고명
      const tdName = document.createElement("td");
      tdName.className = "col-notice-name";
      const nameDiv = document.createElement("div");
      nameDiv.textContent = rec.notice.공고명 || "-";
      const dateDiv = document.createElement("div");
      dateDiv.className = "notice-meta-sub";
      dateDiv.textContent = `공고일 ${rec.notice.공고일자 || "-"} · ${rec.notice.입찰진행상태값 || "-"}`;
      tdName.appendChild(nameDiv);
      tdName.appendChild(dateDiv);

      // 3. 수요기관
      const tdOrg = document.createElement("td");
      tdOrg.className = "col-org";
      const orgDiv = document.createElement("div");
      orgDiv.textContent = rec.notice.수요기관 || "-";
      const regionDiv = document.createElement("div");
      regionDiv.className = "notice-meta-sub";
      regionDiv.textContent = rec.notice.수요기관소재시군구 || "-";
      tdOrg.appendChild(orgDiv);
      tdOrg.appendChild(regionDiv);

      // 4. 태그
      const tdTags = document.createElement("td");
      tdTags.className = "col-tags";
      const tagContainer = document.createElement("div");
      tagContainer.className = "tag-list-cell";

      const displayTags = rec.tags;

      if (rec.severity) {
        const sevBadge = document.createElement("span");
        sevBadge.className = `sev-badge sev-badge--${rec.severity}`;
        sevBadge.textContent = `심각도 ${state.evaluation.severity[rec.severity].label}`;
        tagContainer.appendChild(sevBadge);
      }

      displayTags.forEach((tag) => {
        const badge = document.createElement("span");
        badge.className = `tag-badge tag-badge--${tag.axis}`;
        badge.textContent = `${tag.ruleId} ${tag.name}`;
        if (tag.badge) {
          const est = document.createElement("span");
          est.className = "tag-badge-estimate";
          est.textContent = tag.badge;
          badge.appendChild(est);
        }
        tagContainer.appendChild(badge);
      });

      if (rec.r1Undetermined) {
        const unkBadge = document.createElement("span");
        unkBadge.className = "mini-badge mini-badge--undetermined";
        unkBadge.textContent = "R1 판단불가";
        tagContainer.appendChild(unkBadge);
      }

      tdTags.appendChild(tagContainer);

      // 5. 근거값
      const tdEvidence = document.createElement("td");
      tdEvidence.className = "col-evidence";
      const evList = document.createElement("ul");
      evList.className = "evidence-list";

      displayTags.forEach((tag) => {
        const li = document.createElement("li");
        li.className = "evidence-item";
        const prefix = document.createElement("span");
        prefix.className = "evidence-rule-prefix";
        prefix.textContent = `[${tag.ruleId}]`;
        li.appendChild(prefix);
        li.appendChild(document.createTextNode(tag.evidenceText));
        evList.appendChild(li);
      });

      rec.notes.forEach((note) => {
        const li = document.createElement("li");
        li.className = "evidence-item";
        const prefix = document.createElement("span");
        prefix.className = "evidence-rule-prefix";
        prefix.textContent = `[${note.ruleId}·${note.status}]`;
        li.appendChild(prefix);
        li.appendChild(document.createTextNode(note.evidenceText));
        evList.appendChild(li);
      });

      tdEvidence.appendChild(evList);

      tr.appendChild(tdNo);
      tr.appendChild(tdName);
      tr.appendChild(tdOrg);
      tr.appendChild(tdTags);
      tr.appendChild(tdEvidence);
      fragment.appendChild(tr);
    });

    exceptionTableBodyEl.appendChild(fragment);

    if (filtered.length > PAGE_SIZE) {
      paginationEl.hidden = false;
      if (state.showAllRows) {
        paginationInfoEl.textContent = `전체 ${filtered.length.toLocaleString("ko-KR")}건 모두 표시 중`;
        btnPrevPage.disabled = true;
        btnNextPage.disabled = true;
        btnToggleAll.textContent = `${PAGE_SIZE}건씩 보기`;
      } else {
        paginationInfoEl.textContent = `${(startIdx + 1).toLocaleString("ko-KR")}–${endIdx.toLocaleString("ko-KR")} / ${filtered.length.toLocaleString("ko-KR")}건 (${state.currentPage}/${totalPages} 페이지)`;
        btnPrevPage.disabled = state.currentPage <= 1;
        btnNextPage.disabled = state.currentPage >= totalPages;
        btnToggleAll.textContent = "전체 보기";
      }
    } else {
      paginationEl.hidden = true;
    }
  }

  function runAnalysisIfReady() {
    updateLoaderStatus();
    if (!state.noticeData || (!state.bidData && !state.bidAllData)) {
      return;
    }

    const bidSources = [];
    if (state.bidData) {
      bidSources.push(state.bidData.records);
    }
    if (state.bidAllData) {
      bidSources.push(state.bidAllData.records);
    }

    const pipeline = buildJoinedDataset(state.noticeData.records, bidSources);
    const evaluation = BidRules.evaluateDataset(pipeline.joinedRecords);

    state.pipeline = pipeline;
    state.evaluation = evaluation;
    state.selectedTagFilter = "ALL";
    state.currentPage = 1;

    renderPipelineSummary(pipeline);
    dashboardEmptyStateEl.hidden = true;
    dashboardContentEl.hidden = false;

    renderOverviewKpis(pipeline, evaluation);
    renderAxesGrid();
    renderTagFilterBar();
    renderExceptionTable();

    window.dispatchEvent(
      new CustomEvent("radar:analyzed", { detail: { pipeline, evaluation } })
    );
  }

  async function handleFileSelection(kind, file) {
    if (!file) {
      return;
    }
    showError("");
    overallStatusEl.textContent = `${file.name} 읽는 중...`;
    overallStatusEl.classList.remove("is-ready");

    try {
      const parsed = await readUtf16LeCsvFile(file, kind);
      if (kind === "notice") {
        state.noticeFile = file;
        state.noticeData = parsed;
        noticeFileNameEl.textContent = `${file.name} (${parsed.records.length.toLocaleString("ko-KR")}건)`;
        cardFileNotice.classList.add("is-loaded");
      } else if (kind === "bid") {
        state.bidFile = file;
        state.bidData = parsed;
        bidFileNameEl.textContent = `${file.name} (${parsed.records.length.toLocaleString("ko-KR")}건)`;
        cardFileBid.classList.add("is-loaded");
      } else {
        state.bidAllFile = file;
        state.bidAllData = parsed;
        bidAllFileNameEl.textContent = `${file.name} (${parsed.records.length.toLocaleString("ko-KR")}건)`;
        cardFileBidAll.classList.add("is-loaded");
      }
      runAnalysisIfReady();
    } catch (err) {
      showError(err instanceof Error ? err.message : "CSV 파일을 읽는 중 오류가 발생했습니다.");
      if (kind === "notice") {
        state.noticeData = null;
        noticeFileNameEl.textContent = "파일 읽기 실패";
        cardFileNotice.classList.remove("is-loaded");
      } else if (kind === "bid") {
        state.bidData = null;
        bidFileNameEl.textContent = "파일 읽기 실패";
        cardFileBid.classList.remove("is-loaded");
      } else {
        state.bidAllData = null;
        bidAllFileNameEl.textContent = "파일 읽기 실패";
        cardFileBidAll.classList.remove("is-loaded");
      }
      updateLoaderStatus();
    }
  }

  function initEvents() {
    inputNoticeCsv.addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      handleFileSelection("notice", file);
    });

    inputBidCsv.addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      handleFileSelection("bid", file);
    });

    inputBidAllCsv.addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      handleFileSelection("bidAll", file);
    });

    exceptionSearchInput.addEventListener("input", (event) => {
      state.searchQuery = event.target.value || "";
      state.currentPage = 1;
      renderExceptionTable();
    });

    btnPrevPage.addEventListener("click", () => {
      if (state.currentPage > 1) {
        state.currentPage -= 1;
        renderExceptionTable();
      }
    });

    btnNextPage.addEventListener("click", () => {
      state.currentPage += 1;
      renderExceptionTable();
    });

    btnToggleAll.addEventListener("click", () => {
      state.showAllRows = !state.showAllRows;
      state.currentPage = 1;
      renderExceptionTable();
    });
  }

  initTabs();
  initEvents();
})();
