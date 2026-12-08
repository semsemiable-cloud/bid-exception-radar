(function () {
  "use strict";

  const R = window.BidRules;
  const fmt = (n, d) => R.formatNumber(n, d);
  const ymd = (v) => R.formatYmd(v);

  let current = null; // { pipeline, evaluation }

  // ─────────────── 공통 헬퍼 ───────────────
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = text;
    }
    return node;
  }

  function sevBadge(sevId) {
    if (!sevId) {
      return el("span", "sev-badge sev-badge--none", "정상");
    }
    return el("span", `sev-badge sev-badge--${sevId}`, R.SEVERITY[sevId].label);
  }

  function tagBadge(tag) {
    const b = el("span", `tag-badge tag-badge--${tag.axis}`, `${tag.ruleId} ${tag.name}`);
    if (tag.badge) {
      b.appendChild(el("span", "tag-badge-estimate", tag.badge));
    }
    return b;
  }

  function pct(part, whole) {
    return whole > 0 ? (part / whole) * 100 : 0;
  }

  function storageGet(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* 저장 불가 환경이면 무시 */
    }
  }

  function parseAmount(text) {
    const cleaned = String(text || "").replace(/[,\s원%]/g, "");
    if (!cleaned) {
      return null;
    }
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  // ─────────────── 1) 규칙별 탐지 건수 표 ───────────────
  function renderRuleSummary() {
    const body = document.getElementById("rule-summary-body");
    if (!body || !current) {
      return;
    }
    const { evaluation, pipeline } = current;
    const total = pipeline.joinedTotalCount;
    body.replaceChildren();

    const rows = evaluation.rules
      .map((rule) => ({ rule, count: evaluation.ruleCounts[rule.id] || 0 }))
      .sort((a, b) => b.count - a.count);
    const maxCount = Math.max(1, ...rows.map((r) => r.count));

    rows.forEach(({ rule, count }) => {
      const tr = el("tr", "rule-summary-row");

      const tdCode = el("td");
      const codeWrap = el("span", "rule-code-cell");
      codeWrap.appendChild(el("span", "rule-expand-icon", "▶"));
      codeWrap.appendChild(el("span", "rule-code", rule.id));
      tdCode.appendChild(codeWrap);

      const tdName = el("td");
      tdName.appendChild(document.createTextNode(rule.name + " "));
      if (rule.badge) {
        tdName.appendChild(el("span", "mini-badge mini-badge--estimate", rule.badge));
      }
      tdName.appendChild(el("div", "notice-meta-sub", rule.description));

      const tdAxis = el("td");
      const axis = evaluation.axes.find((a) => a.id === rule.axis);
      tdAxis.appendChild(el("span", `axis-pill axis-pill--${rule.axis}`, axis ? axis.name : rule.axis));

      const tdSev = el("td");
      tdSev.appendChild(sevBadge(rule.severity));

      const tdBasis = el("td", "basis-cell", rule.basis || "-");

      const tdCount = el("td", "col-num", `${fmt(count)}건`);

      const tdRatio = el("td", "col-num");
      const ratioWrap = el("span", "ratio-bar-wrap");
      const track = el("span", "ratio-bar-track");
      const fill = el("span", "ratio-bar-fill");
      fill.style.width = `${(count / maxCount) * 100}%`;
      fill.style.display = "block";
      track.appendChild(fill);
      ratioWrap.appendChild(track);
      ratioWrap.appendChild(el("span", null, `${pct(count, total).toFixed(1)}%`));
      tdRatio.appendChild(ratioWrap);

      [tdCode, tdName, tdAxis, tdSev, tdBasis, tdCount, tdRatio].forEach((td) => tr.appendChild(td));

      const sampleTr = el("tr", "rule-sample-row");
      sampleTr.hidden = true;
      const sampleTd = el("td");
      sampleTd.colSpan = 7;
      sampleTr.appendChild(sampleTd);

      tr.addEventListener("click", () => {
        const open = !sampleTr.hidden;
        sampleTr.hidden = open;
        tr.classList.toggle("is-expanded", !open);
        if (!open && !sampleTd.hasChildNodes()) {
          sampleTd.appendChild(buildRuleSamples(rule));
        }
      });

      body.appendChild(tr);
      body.appendChild(sampleTr);
    });
  }

  function buildRuleSamples(rule) {
    const box = el("div", "rule-sample-box");
    const head = el("div", "rule-sample-header");
    head.appendChild(el("span", "rule-sample-title", `${rule.id} ${rule.name} 샘플 (최대 5건)`));
    const btn = el("button", "sample-filter-btn", "예외 목록에서 전체 보기 ↓");
    btn.type = "button";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      window.RadarApp.selectTagFilter(rule.id, true);
    });
    head.appendChild(btn);
    box.appendChild(head);

    const samples = current.evaluation.exceptionRecords
      .filter((rec) => rec.tags.some((t) => t.ruleId === rule.id))
      .slice(0, 5);
    if (samples.length === 0) {
      box.appendChild(el("p", "sample-empty-msg", "탐지된 건이 없습니다."));
      return box;
    }
    const table = el("table", "sample-mini-table");
    const thead = el("thead");
    const hr = el("tr");
    ["공고번호", "공고명", "수요기관", "근거값", ""].forEach((h) => hr.appendChild(el("th", null, h)));
    thead.appendChild(hr);
    table.appendChild(thead);
    const tb = el("tbody");
    samples.forEach((rec) => {
      const tr = el("tr");
      tr.appendChild(el("td", "notice-no-code", rec.noticeNo));
      tr.appendChild(el("td", null, rec.notice.공고명 || "-"));
      tr.appendChild(el("td", null, rec.notice.수요기관 || "-"));
      const tag = rec.tags.find((t) => t.ruleId === rule.id);
      tr.appendChild(el("td", null, tag ? tag.evidenceText : "-"));
      const tdBtn = el("td");
      const tl = el("button", "link-btn", "타임라인 →");
      tl.type = "button";
      tl.addEventListener("click", (e) => {
        e.stopPropagation();
        openTimeline(rec.noticeNo);
      });
      tdBtn.appendChild(tl);
      tr.appendChild(tdBtn);
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    box.appendChild(table);
    return box;
  }

  // ─────────────── 2) 공고 리스크 조회 ───────────────
  function orgOf(rec) {
    return String(rec.notice.수요기관 || "").trim();
  }

  function initLookup() {
    const input = document.getElementById("lookup-input");
    const btn = document.getElementById("lookup-btn");
    if (!input || !btn) {
      return;
    }
    btn.addEventListener("click", runLookup);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        runLookup();
      }
    });
  }

  function fillLookupOptions() {
    const list = document.getElementById("lookup-org-list");
    if (!list || !current) {
      return;
    }
    const counts = new Map();
    current.evaluation.evaluatedRecords.forEach((rec) => {
      const o = orgOf(rec);
      if (o) {
        counts.set(o, (counts.get(o) || 0) + 1);
      }
    });
    list.replaceChildren();
    Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 300)
      .forEach(([org, c]) => {
        const opt = el("option");
        opt.value = org;
        opt.label = `${c}건`;
        list.appendChild(opt);
      });
    const result = document.getElementById("lookup-result");
    if (result) {
      result.replaceChildren(
        el("p", "feature-empty", "기관명 일부(예: 화성시, 교육청)나 공고번호를 입력하고 [조회]를 누르세요.")
      );
    }
  }

  function ruleRates(records) {
    const rates = {};
    const total = records.length;
    R.RULES.forEach((rule) => {
      const c = records.filter((r) => r.tags.some((t) => t.ruleId === rule.id)).length;
      rates[rule.id] = { count: c, rate: pct(c, total) };
    });
    return rates;
  }

  function runLookup() {
    const result = document.getElementById("lookup-result");
    const q = String(document.getElementById("lookup-input").value || "").trim();
    if (!result) {
      return;
    }
    if (!current) {
      result.replaceChildren(el("p", "feature-empty", "먼저 상단에서 CSV 파일을 불러와 주세요."));
      return;
    }
    if (!q) {
      result.replaceChildren(el("p", "feature-empty", "기관명이나 공고번호를 입력해 주세요."));
      return;
    }
    const all = current.evaluation.evaluatedRecords;
    result.replaceChildren();

    // 공고번호 검색
    const byNo = all.find((r) => String(r.noticeNo).toUpperCase() === q.toUpperCase());
    let orgName = null;
    if (byNo) {
      result.appendChild(buildNoticeCard(byNo));
      orgName = orgOf(byNo);
    } else {
      const matchedOrgs = Array.from(new Set(all.map(orgOf).filter((o) => o.includes(q))));
      if (matchedOrgs.length === 0) {
        result.appendChild(el("p", "feature-empty", `"${q}"에 해당하는 기관이나 공고번호가 없습니다.`));
        return;
      }
      if (matchedOrgs.length > 1 && !matchedOrgs.includes(q)) {
        result.appendChild(buildOrgCard(q, all.filter((r) => orgOf(r).includes(q)), `"${q}" 포함 기관 ${matchedOrgs.length}곳 합계`));
        const pick = el("div", "org-pick");
        pick.appendChild(el("span", "feature-desc", "개별 기관 선택: "));
        matchedOrgs.slice(0, 20).forEach((o) => {
          const b = el("button", "filter-pill", o);
          b.type = "button";
          b.addEventListener("click", () => {
            document.getElementById("lookup-input").value = o;
            runLookup();
          });
          pick.appendChild(b);
        });
        result.appendChild(pick);
        return;
      }
      orgName = matchedOrgs.includes(q) ? q : matchedOrgs[0];
    }
    if (orgName) {
      result.appendChild(buildOrgCard(orgName, all.filter((r) => orgOf(r) === orgName), null));
    }
  }

  function buildNoticeCard(rec, inTimeline) {
    const card = el("div", "risk-card");
    const head = el("div", "risk-card-head");
    head.appendChild(el("h3", "risk-card-title", rec.notice.공고명 || rec.noticeNo));
    head.appendChild(sevBadge(rec.severity));
    card.appendChild(head);
    card.appendChild(
      el(
        "p",
        "notice-meta-sub",
        `${rec.noticeNo} · ${rec.notice.수요기관 || "-"} · ${rec.notice.계약방법 || "-"} · 공고 ${ymd(rec.notice.공고일자)} · 개찰 ${ymd(rec.notice.개찰일자)} · ${rec.notice.입찰진행상태값 || "-"}`
      )
    );
    if (rec.tags.length === 0) {
      card.appendChild(el("p", "risk-ok", "이 공고에서는 탐지된 예외가 없습니다."));
    } else {
      const ul = el("ul", "evidence-list risk-evidence");
      rec.tags.forEach((t) => {
        const li = el("li", "evidence-item");
        li.appendChild(tagBadge(t));
        li.appendChild(document.createTextNode(" " + t.evidenceText));
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
    if (!inTimeline) {
      const tl = el("button", "sample-filter-btn", "사례 타임라인으로 보기 →");
      tl.type = "button";
      tl.addEventListener("click", () => openTimeline(rec.noticeNo));
      card.appendChild(tl);
    }
    return card;
  }

  function buildOrgCard(orgName, records, titleOverride) {
    const card = el("div", "risk-card");
    const head = el("div", "risk-card-head");
    head.appendChild(el("h3", "risk-card-title", titleOverride || orgName));
    const exc = records.filter((r) => r.tags.length > 0).length;
    head.appendChild(el("span", "table-count-badge", `공고 ${fmt(records.length)}건 · 예외 ${fmt(exc)}건`));
    card.appendChild(head);

    const mine = ruleRates(records);
    const base = ruleRates(current.evaluation.evaluatedRecords);

    // 주의 신호: 기관 발생률이 전체 평균의 1.5배 이상이고 2건 이상
    const signals = R.RULES.filter(
      (rule) => mine[rule.id].count >= 2 && mine[rule.id].rate >= base[rule.id].rate * 1.5
    ).sort((a, b) => R.SEVERITY[a.severity].order - R.SEVERITY[b.severity].order);

    const sigBox = el("div", "signal-list");
    if (signals.length === 0) {
      sigBox.appendChild(el("p", "risk-ok", "전체 평균보다 두드러지게 높은 예외 유형은 없습니다."));
    } else {
      signals.forEach((rule) => {
        const s = el("div", `signal-item signal-item--${rule.severity}`);
        s.appendChild(el("strong", null, `⚠ ${rule.name}`));
        s.appendChild(
          el(
            "span",
            null,
            ` 이 기관 ${mine[rule.id].rate.toFixed(1)}% (${mine[rule.id].count}건) vs 전체 평균 ${base[rule.id].rate.toFixed(1)}% → ${(mine[rule.id].rate / Math.max(base[rule.id].rate, 0.01)).toFixed(1)}배`
          )
        );
        sigBox.appendChild(s);
      });
    }
    card.appendChild(sigBox);

    // 규칙별 비교 막대
    const cmp = el("div", "compare-grid");
    R.RULES.forEach((rule) => {
      if (mine[rule.id].count === 0 && base[rule.id].count === 0) {
        return;
      }
      const row = el("div", "compare-row");
      row.appendChild(el("span", "compare-label", `${rule.id} ${rule.name}`));
      const bars = el("div", "compare-bars");
      const maxRate = Math.max(mine[rule.id].rate, base[rule.id].rate, 1);
      const b1 = el("div", "compare-bar compare-bar--mine");
      b1.style.width = `${(mine[rule.id].rate / maxRate) * 100}%`;
      const b2 = el("div", "compare-bar compare-bar--base");
      b2.style.width = `${(base[rule.id].rate / maxRate) * 100}%`;
      bars.appendChild(b1);
      bars.appendChild(b2);
      row.appendChild(bars);
      row.appendChild(el("span", "compare-val", `${mine[rule.id].rate.toFixed(1)}% / ${base[rule.id].rate.toFixed(1)}%`));
      cmp.appendChild(row);
    });
    const legend = el("div", "compare-legend");
    legend.appendChild(el("span", "legend-dot legend-dot--mine"));
    legend.appendChild(document.createTextNode(" 이 기관   "));
    legend.appendChild(el("span", "legend-dot legend-dot--base"));
    legend.appendChild(document.createTextNode(" 전체 평균"));
    card.appendChild(legend);
    card.appendChild(cmp);

    // 이 기관 예외 공고 목록 (상위 8)
    const list = records.filter((r) => r.tags.length > 0).slice(0, 8);
    if (list.length > 0) {
      card.appendChild(el("h4", "risk-sub-title", "이 기관의 예외 공고"));
      const ul = el("ul", "org-notice-list");
      list.forEach((rec) => {
        const li = el("li");
        const b = el("button", "link-btn", `${rec.noticeNo}`);
        b.type = "button";
        b.addEventListener("click", () => openTimeline(rec.noticeNo));
        li.appendChild(b);
        li.appendChild(document.createTextNode(` ${rec.notice.공고명 || ""} `));
        rec.tags.forEach((t) => li.appendChild(tagBadge(t)));
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
    return card;
  }

  // ─────────────── 3) 사례 타임라인 ───────────────
  function fillTimelineSelect() {
    const sel = document.getElementById("timeline-select");
    if (!sel || !current) {
      return;
    }
    sel.replaceChildren();
    const ph = el("option", null, "예외 공고를 선택하세요 (심각도 높은 순)");
    ph.value = "";
    sel.appendChild(ph);
    // 전체투찰자 정보가 있는 R1 사례를 맨 앞에
    const recs = current.evaluation.exceptionRecords.slice().sort((a, b) => {
      const score = (r) =>
        (r.tags.some((t) => t.ruleId === "R1") ? 0 : 10) + (r.bids.length > 1 ? 0 : 5) + R.SEVERITY[r.severity].order;
      return score(a) - score(b);
    });
    recs.slice(0, 400).forEach((rec) => {
      const opt = el(
        "option",
        null,
        `[${R.SEVERITY[rec.severity].label}] ${rec.tags.map((t) => t.ruleId).join("·")} | ${rec.noticeNo} ${rec.notice.공고명 || ""}${rec.bids.length > 1 ? ` (투찰 ${rec.bids.length}개사)` : ""}`
      );
      opt.value = rec.noticeNo;
      sel.appendChild(opt);
    });
    sel.onchange = () => {
      if (sel.value) {
        renderTimeline(sel.value);
      }
    };
    const box = document.getElementById("timeline-result");
    if (box) {
      box.replaceChildren(el("p", "feature-empty", "위 목록에서 예외 공고를 고르거나, 예외 목록 표의 [타임라인 보기]를 누르세요."));
    }
  }

  function openTimeline(noticeNo) {
    if (window.RadarTabs) {
      window.RadarTabs.activate("timeline");
    }
    const sel = document.getElementById("timeline-select");
    if (sel) {
      if (!Array.from(sel.options).some((o) => o.value === noticeNo)) {
        const opt = el("option", null, noticeNo);
        opt.value = noticeNo;
        sel.appendChild(opt);
      }
      sel.value = noticeNo;
    }
    renderTimeline(noticeNo);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderTimeline(noticeNo) {
    const box = document.getElementById("timeline-result");
    if (!box || !current) {
      return;
    }
    const rec = current.evaluation.evaluatedRecords.find((r) => r.noticeNo === noticeNo);
    box.replaceChildren();
    if (!rec) {
      box.appendChild(el("p", "feature-empty", "해당 공고를 찾을 수 없습니다."));
      return;
    }
    const n = rec.notice;
    const b = rec.bid;
    const has = (id) => rec.tags.some((t) => t.ruleId === id);
    const status = String(n.공고상태값 || "");

    box.appendChild(buildNoticeCard(rec, true));

    const stages = [
      {
        title: "공고",
        date: ymd(n.공고일자),
        lines: [`${n.계약방법 || "-"} / ${n.낙찰방법 || "-"}`, `기초금액 ${fmt(R.toNumber(n.기초금액))}원`],
        bad: has("R8"),
        badText: has("R8") ? "긴급공고" : ""
      },
      {
        title: "변경·취소",
        date: status === "등록공고" ? "-" : `차수 ${n.입찰공고차수 || "-"}`,
        lines: [status || "-"],
        bad: has("R4") || has("E5") || has("E6") || has("R3"),
        badText: has("E5") ? "취소" : has("R3") ? "재공고/유찰" : has("R4") ? "변경" : ""
      },
      {
        title: "개찰",
        date: ymd(n.개찰일자),
        lines: [
          `입찰자 ${fmt(R.toNumber(n.입찰자수))}명`,
          `예정가격 ${fmt(R.toNumber(n.예정가격))}원`
        ],
        bad: has("R5") || has("R6") || has("R9") || has("E2"),
        badText: has("E2") ? "전자취소신청" : has("R9") ? "자격 부적격" : has("R5") ? "경쟁과열" : has("R6") ? "예가 편향" : ""
      },
      {
        title: "낙찰",
        date: n.입찰진행상태값 || "-",
        lines: b
          ? [`${b.업체명 || n.낙찰업체 || "-"}`, `개찰순위 ${b.개찰순위 ?? "-"} · 투찰율 ${fmt(R.toNumber(b.투찰율), 3)}%`]
          : [n.낙찰업체 || "낙찰자 정보 없음"],
        bad: has("R1") || has("R3") || has("E2b"),
        badText: has("R1") ? "1순위 탈락" : has("R3") ? "유찰" : has("E2b") ? "투찰율 이상" : ""
      },
      {
        title: "계약",
        date: b && b.계약일자 ? ymd(b.계약일자) : "-",
        lines: b
          ? b.계약번호
            ? [`${b.계약번호}`, `총 ${fmt(R.toNumber(b.총계약금액))}원`]
            : ["계약번호 없음"]
          : ["-"],
        bad: has("R2") || has("R2b"),
        badText: has("R2") ? "계약 미연계" : has("R2b") ? "계약 지연" : ""
      }
    ];

    const line = el("div", "timeline");
    stages.forEach((s, i) => {
      const node = el("div", `tl-node${s.bad ? " tl-node--bad" : ""}`);
      node.appendChild(el("div", "tl-dot", String(i + 1)));
      node.appendChild(el("div", "tl-title", s.title));
      node.appendChild(el("div", "tl-date", s.date));
      s.lines.forEach((l) => node.appendChild(el("div", "tl-line", l)));
      if (s.bad) {
        node.appendChild(el("div", "tl-flag", `⚠ ${s.badText}`));
      }
      line.appendChild(node);
    });
    box.appendChild(line);

    // 투찰 업체 분석 (전체투찰자 데이터가 있을 때)
    if (rec.bids.length > 1) {
      box.appendChild(buildBidderPanel(rec));
    } else {
      box.appendChild(
        el(
          "p",
          "feature-desc",
          "이 공고는 낙찰자 1개사 정보만 있습니다. 전체 투찰자 파일(인천·경기, 2026-05~10)에 포함된 공고를 고르면 상위 순위 업체와 부적격 사유가 표시됩니다."
        )
      );
    }
  }

  function buildBidderPanel(rec) {
    const wrap = el("div", "bidder-panel");
    const bids = rec.bids;
    const ranked = bids
      .filter((r) => R.toNumber(r.개찰순위) !== null)
      .sort((a, b) => R.toNumber(a.개찰순위) - R.toNumber(b.개찰순위));
    const unranked = bids.filter((r) => R.toNumber(r.개찰순위) === null);

    const reasonCounts = {};
    unranked.forEach((r) => {
      const k = String(r.입찰부적격사유 || "").trim() || "(사유 미기재)";
      reasonCounts[k] = (reasonCounts[k] || 0) + 1;
    });

    wrap.appendChild(el("h4", "risk-sub-title", `투찰 ${fmt(bids.length)}개사 분석`));
    const funnel = el("div", "funnel");
    const addStep = (label, val, cls) => {
      const s = el("div", `funnel-step ${cls || ""}`);
      s.appendChild(el("strong", null, `${fmt(val)}개사`));
      s.appendChild(el("span", null, label));
      funnel.appendChild(s);
    };
    addStep("전체 투찰", bids.length);
    Object.entries(reasonCounts)
      .sort((a, b) => b[1] - a[1])
      .forEach(([reason, c]) => {
        const cls = R.PRICE_ZONE_REASONS.has(reason)
          ? "funnel-step--price"
          : reason === "전자입찰취소신청"
            ? "funnel-step--system"
            : "funnel-step--bad";
        addStep(`제외: ${reason}`, c, cls);
      });
    addStep("순위 부여(적격심사 대상)", ranked.length, "funnel-step--ok");
    wrap.appendChild(funnel);

    const winnerRank = rec.bid ? R.toNumber(rec.bid.개찰순위) : null;
    let top = ranked.slice(0, 10);
    const winnerRow = ranked.find((r) => String(r.낙찰자선정여부 || "").trim() === "Y");
    let gapNote = null;
    if (winnerRow && !top.includes(winnerRow)) {
      gapNote = `… ${R.toNumber(top[top.length - 1].개찰순위) + 1}~${R.toNumber(winnerRow.개찰순위) - 1}순위 ${R.toNumber(winnerRow.개찰순위) - R.toNumber(top[top.length - 1].개찰순위) - 1}개사도 탈락 …`;
      top = top.concat([winnerRow]);
    }
    const table = el("table", "sample-mini-table");
    const hr = el("tr");
    ["순위", "업체명", "투찰율", "투찰금액", "결과"].forEach((h) => hr.appendChild(el("th", null, h)));
    const thead = el("thead");
    thead.appendChild(hr);
    table.appendChild(thead);
    const tb = el("tbody");
    top.forEach((r) => {
      const rk = R.toNumber(r.개찰순위);
      if (gapNote && r === top[top.length - 1]) {
        const gapTr = el("tr", "row-gap");
        const gapTd = el("td", null, gapNote);
        gapTd.colSpan = 5;
        gapTr.appendChild(gapTd);
        tb.appendChild(gapTr);
      }
      const isWinner = String(r.낙찰자선정여부 || "").trim() === "Y";
      const tr = el("tr", isWinner ? "row-winner" : winnerRank && rk < winnerRank ? "row-dropped" : "");
      tr.appendChild(el("td", null, String(rk)));
      tr.appendChild(el("td", null, r.업체명 || "-"));
      tr.appendChild(el("td", null, `${fmt(R.toNumber(r.투찰율), 3)}%`));
      tr.appendChild(el("td", null, `${fmt(R.toNumber(r.투찰금액))}원`));
      tr.appendChild(
        el(
          "td",
          null,
          isWinner ? "★ 낙찰" : winnerRank && rk < winnerRank ? "탈락 (적격심사 등, 사유 비공개)" : "-"
        )
      );
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    wrap.appendChild(table);

    const notable = unranked.filter((r) => {
      const k = String(r.입찰부적격사유 || "").trim();
      return k && !R.PRICE_ZONE_REASONS.has(k);
    });
    if (notable.length > 0) {
      wrap.appendChild(el("h4", "risk-sub-title", "가격 외 사유로 제외된 업체"));
      const ul = el("ul", "evidence-list");
      notable.slice(0, 10).forEach((r) => {
        ul.appendChild(el("li", "evidence-item", `${r.업체명 || "-"} — ${r.입찰부적격사유} (투찰율 ${fmt(R.toNumber(r.투찰율), 3)}%)`));
      });
      wrap.appendChild(ul);
    }
    return wrap;
  }

  // ─────────────── 4) 정정·취소 집중일 캘린더 ───────────────
  function renderCalendar() {
    const grid = document.getElementById("calendar-grid");
    const summary = document.getElementById("calendar-summary");
    const detail = document.getElementById("calendar-day-detail");
    if (!grid || !current) {
      return;
    }
    const cal = current.evaluation.calendar;
    grid.replaceChildren();
    document.querySelectorAll(".calendar-note").forEach((nd) => nd.remove());
    detail.hidden = true;

    const suspect = cal.days.filter((d) => d.suspect).sort((a, b) => b.orgCount - a.orgCount);
    summary.replaceChildren();
    [
      ["변경·취소가 있었던 날", `${fmt(cal.days.length)}일`],
      ["하루 평균 기관 수", `${cal.mean.toFixed(1)}곳 (σ ${cal.sd.toFixed(1)})`],
      ["의심일 기준", `${cal.threshold}개 기관 이상`],
      ["장애 의심일", `${fmt(suspect.length)}일`]
    ].forEach(([k, v]) => {
      const c = el("div", "summary-chip");
      c.appendChild(el("span", "summary-chip-label", k));
      c.appendChild(el("strong", "summary-chip-value", v));
      summary.appendChild(c);
    });

    const seasonal = suspect.filter((d) => ["11", "12", "01"].includes(d.day.slice(4, 6))).length;
    if (suspect.length > 0 && seasonal / suspect.length >= 0.5) {
      const note = el(
        "p",
        "calendar-note",
        `해석 주의: 의심일 ${suspect.length}일 중 ${seasonal}일이 11~1월입니다. 이 시기는 차년도 용역 발주·정정이 몰리는 시즌이라 시스템 장애보다 예산 일정의 영향일 가능성도 큽니다. API의 변경항목명(개찰일시만 변경 여부)과 변경사유 텍스트를 붙이면 장애 여부를 더 정확히 가를 수 있습니다.`
      );
      summary.after(note);
    }

    if (cal.days.length === 0) {
      grid.appendChild(el("p", "feature-empty", "변경·취소 공고가 없습니다."));
      return;
    }

    const byDay = new Map(cal.days.map((d) => [d.day, d]));
    const months = Array.from(new Set(cal.days.map((d) => d.day.slice(0, 6)))).sort();
    const maxOrg = Math.max(...cal.days.map((d) => d.orgCount));

    months.forEach((ym) => {
      const y = Number(ym.slice(0, 4));
      const m = Number(ym.slice(4, 6));
      const box = el("div", "cal-month");
      box.appendChild(el("div", "cal-month-title", `${y}년 ${m}월`));
      const g = el("div", "cal-grid");
      ["일", "월", "화", "수", "목", "금", "토"].forEach((w) => g.appendChild(el("div", "cal-dow", w)));
      const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
      const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
      for (let i = 0; i < first; i += 1) {
        g.appendChild(el("div", "cal-cell cal-cell--blank"));
      }
      for (let d = 1; d <= daysIn; d += 1) {
        const key = `${ym}${String(d).padStart(2, "0")}`;
        const info = byDay.get(key);
        const cell = el("button", "cal-cell");
        cell.type = "button";
        cell.appendChild(el("span", "cal-day", String(d)));
        if (info) {
          const level = Math.min(4, Math.ceil((info.orgCount / maxOrg) * 4));
          cell.classList.add(`cal-cell--l${level}`);
          if (info.suspect) {
            cell.classList.add("cal-cell--suspect");
          }
          cell.appendChild(el("span", "cal-count", `${info.orgCount}`));
          cell.title = `${ymd(key)}: 기관 ${info.orgCount}곳 (변경 ${info.changeCount}, 취소 ${info.cancelCount})`;
          cell.addEventListener("click", () => showDay(info));
        } else {
          cell.disabled = true;
        }
        g.appendChild(cell);
      }
      box.appendChild(g);
      grid.appendChild(box);
    });
  }

  function showDay(info) {
    const detail = document.getElementById("calendar-day-detail");
    detail.replaceChildren();
    detail.hidden = false;
    const head = el("div", "risk-card-head");
    head.appendChild(
      el("h3", "risk-card-title", `${ymd(info.day)} — 기관 ${info.orgCount}곳 (변경 ${info.changeCount}건 · 취소 ${info.cancelCount}건)`)
    );
    if (info.suspect) {
      head.appendChild(el("span", "sev-badge sev-badge--medium", "장애 의심일(추정)"));
    }
    detail.appendChild(head);
    const ul = el("ul", "org-notice-list");
    info.notices.forEach((n) => {
      const li = el("li");
      const b = el("button", "link-btn", n.입찰공고번호);
      b.type = "button";
      b.addEventListener("click", () => openTimeline(n.입찰공고번호));
      li.appendChild(b);
      li.appendChild(document.createTextNode(` [${n.공고상태값}] ${n.수요기관 || "-"} · ${n.공고명 || ""}`));
      ul.appendChild(li);
    });
    detail.appendChild(ul);
    detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // ─────────────── 5) 전자 리스크 점검 ───────────────
  const CHECK_ITEMS = [
    { id: "ip", code: "E1", text: "같은 입찰 건에 같은 IP(공유오피스·입찰대행사 포함)로 2통 이상 제출하지 않는다", basis: "전자입찰특별유의서 제7조①(1IP-1입찰서)" },
    { id: "pc", code: "E1", text: "다른 업체와 같은 PC로 투찰하지 않는다", basis: "17강 동일 PC 제약" },
    { id: "deadline", code: "E3", text: "마감 1시간 전까지 제출한다 (제출 시각 = 서버 접수 시각)", basis: "전자조달법 제11조" },
    { id: "amount", code: "E2", text: "투찰금액 자릿수·단위를 검증기로 한 번 더 확인했다", basis: "전자조달법 시행령 제5조⑤" },
    { id: "cert", code: "E4", text: "사업자 공동인증서·대리인 인증수단이 유효하고, 투찰 PC에서 로그인 테스트를 마쳤다", basis: "6강 사용자 인증" },
    { id: "reg", code: "E8", text: "회사명·대표자·소재지 변경 사항을 입찰참가자격 등록정보에 반영했다", basis: "20·21강 등록정보 미변경 시 무효" },
    { id: "docs", code: "R9", text: "적격심사·직접생산·중소기업확인 서류를 미리 준비했다", basis: "데이터상 주요 부적격 사유" },
    { id: "jv", code: "-", text: "공동수급이면 협정서를 마감 전일까지 제출했다", basis: "전자조달법 공동수급 규정" }
  ];

  function initCheck() {
    // 투찰금액 검증기
    ["chk-base", "chk-law", "chk-floor", "chk-bid"].forEach((id) => {
      const node = document.getElementById(id);
      if (node) {
        node.addEventListener("input", runChecker);
        node.addEventListener("change", runChecker);
      }
    });
    ["chk-base", "chk-bid"].forEach((id) => {
      const node = document.getElementById(id);
      if (node) {
        node.addEventListener("blur", () => {
          const v = parseAmount(node.value);
          if (v !== null) {
            node.value = v.toLocaleString("ko-KR");
          }
        });
      }
    });
    runChecker();

    // 인증서
    const saved = storageGet("radar-cert", {});
    ["cert-biz", "cert-agent"].forEach((id) => {
      const node = document.getElementById(id);
      if (!node) {
        return;
      }
      if (saved[id]) {
        node.value = saved[id];
      }
      node.addEventListener("change", () => {
        const cur = storageGet("radar-cert", {});
        cur[id] = node.value;
        storageSet("radar-cert", cur);
        renderCert();
      });
    });
    renderCert();

    // 체크리스트
    const list = document.getElementById("checklist");
    if (list) {
      const state = storageGet("radar-checklist", {});
      CHECK_ITEMS.forEach((item) => {
        const li = el("li", "check-item");
        const label = el("label");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = Boolean(state[item.id]);
        cb.addEventListener("change", () => {
          const cur = storageGet("radar-checklist", {});
          cur[item.id] = cb.checked;
          storageSet("radar-checklist", cur);
          li.classList.toggle("is-done", cb.checked);
          renderChecklistProgress();
        });
        li.classList.toggle("is-done", cb.checked);
        label.appendChild(cb);
        label.appendChild(el("span", "rule-code", item.code));
        const textWrap = el("span", "check-text");
        textWrap.appendChild(el("span", null, item.text));
        textWrap.appendChild(el("small", "check-basis", item.basis));
        label.appendChild(textWrap);
        li.appendChild(label);
        list.appendChild(li);
      });
      renderChecklistProgress();
    }
  }

  function renderChecklistProgress() {
    const box = document.getElementById("checklist-progress");
    const list = document.getElementById("checklist");
    if (!box || !list) {
      return;
    }
    const all = list.querySelectorAll("input[type=checkbox]").length;
    const done = list.querySelectorAll("input[type=checkbox]:checked").length;
    box.textContent = done === all ? `✅ ${done}/${all} 완료 — 투찰 준비 끝` : `${done}/${all} 완료 — 남은 항목 ${all - done}개`;
    box.classList.toggle("is-complete", done === all);
  }

  function renderCert() {
    const box = document.getElementById("cert-result");
    if (!box) {
      return;
    }
    box.replaceChildren();
    const today = new Date();
    const todayMs = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    [
      ["cert-biz", "사업자 공동인증서"],
      ["cert-agent", "입찰대리인 인증수단"]
    ].forEach(([id, label]) => {
      const v = document.getElementById(id).value;
      if (!v) {
        box.appendChild(el("div", "chk-line chk-line--muted", `${label}: 만료일 미입력`));
        return;
      }
      const [y, m, d] = v.split("-").map(Number);
      const diff = Math.round((Date.UTC(y, m - 1, d) - todayMs) / 86400000);
      const cls = diff < 0 ? "chk-line--bad" : diff <= 30 ? "chk-line--warn" : "chk-line--ok";
      const msg =
        diff < 0
          ? `${label}: 만료됨 (${-diff}일 지남) — 투찰 불가, 즉시 갱신`
          : diff <= 30
            ? `${label}: D-${diff} — 30일 이내 만료, 갱신 권장`
            : `${label}: D-${diff} — 정상`;
      box.appendChild(el("div", `chk-line ${cls}`, msg));
    });
  }

  function runChecker() {
    const box = document.getElementById("chk-result");
    if (!box) {
      return;
    }
    const base = parseAmount(document.getElementById("chk-base").value);
    const limit = Number(document.getElementById("chk-law").value);
    const floor = parseAmount(document.getElementById("chk-floor").value);
    const bid = parseAmount(document.getElementById("chk-bid").value);
    box.replaceChildren();

    if (base === null || base <= 0) {
      box.appendChild(el("div", "chk-line chk-line--muted", "기초금액을 입력하면 예정가격 추정 범위가 계산됩니다."));
      return;
    }
    const estLo = base * (1 - limit / 100);
    const estHi = base * (1 + limit / 100);
    box.appendChild(
      el("div", "chk-line", `예정가격 추정 범위: ${fmt(Math.round(estLo))} ~ ${fmt(Math.round(estHi))}원 (기초금액 ±${limit}%)`)
    );
    let floorLo = null;
    let floorHi = null;
    if (floor !== null && floor > 0 && floor < 100) {
      floorLo = estLo * (floor / 100);
      floorHi = estHi * (floor / 100);
      box.appendChild(
        el("div", "chk-line", `낙찰하한가 범위: ${fmt(Math.ceil(floorLo))} ~ ${fmt(Math.ceil(floorHi))}원 (하한율 ${floor}%)`)
      );
    }
    if (bid === null) {
      return;
    }
    const ratio = (bid / base) * 100;
    box.appendChild(el("div", "chk-line", `내 투찰금액 = 기초금액의 ${ratio.toFixed(3)}%`));

    const warns = [];
    if (ratio < 50 || ratio > 150) {
      const guess = ratio < 50 ? bid * 10 : bid / 10;
      warns.push(
        `자릿수 오류 의심: 기초금액 대비 ${ratio.toFixed(1)}%입니다. 혹시 ${fmt(Math.round(guess))}원을 입력하려던 것 아닌가요?`
      );
    } else {
      if (bid > estHi) {
        warns.push("예정가격 최대치보다 높습니다 → '예가초과'로 제외될 수 있습니다.");
      }
      if (floorHi !== null && bid < floorLo) {
        warns.push("낙찰하한가 최저치보다 낮습니다 → '낙찰하한선 미달'로 제외됩니다.");
      } else if (floorHi !== null && bid < floorHi) {
        warns.push("예정가격에 따라 낙찰하한선 미달이 될 수 있는 구간입니다(정상 투찰 전략 범위일 수 있음).");
      }
    }
    if (warns.length === 0) {
      box.appendChild(el("div", "chk-line chk-line--ok", "✔ 자릿수·범위 이상 없음"));
    } else {
      warns.forEach((w) => box.appendChild(el("div", "chk-line chk-line--bad", `⚠ ${w}`)));
    }
  }

  function renderCheckDataNote() {
    const box = document.getElementById("chk-data-note");
    if (!box || !current) {
      return;
    }
    let total = 0;
    let eCancel = 0;
    let priceOut = 0;
    current.evaluation.evaluatedRecords.forEach((rec) => {
      rec.bids.forEach((r) => {
        total += 1;
        const k = String(r.입찰부적격사유 || "").trim();
        if (k === "전자입찰취소신청") {
          eCancel += 1;
        } else if (R.PRICE_ZONE_REASONS.has(k)) {
          priceOut += 1;
        }
      });
    });
    box.replaceChildren();
    if (total > 0) {
      box.appendChild(
        el(
          "p",
          "feature-desc",
          `불러온 데이터에서는 투찰 ${fmt(total)}건 중 전자입찰취소신청 ${fmt(eCancel)}건, 가격 범위 이탈(낙찰하한선 미달·예가초과) ${fmt(priceOut)}건이 확인됩니다.`
        )
      );
    }
  }

  // ─────────────── 연결 ───────────────
  window.addEventListener("radar:analyzed", (e) => {
    current = e.detail;
    renderRuleSummary();
    fillLookupOptions();
    fillTimelineSelect();
    renderCalendar();
    renderCheckDataNote();
  });

  initLookup();
  initCheck();

  window.RadarFeatures = { openTimeline };
})();
