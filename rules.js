(function (global) {
  "use strict";

  // ─────────────────────────────────────────────
  // 3축 정의
  // ─────────────────────────────────────────────
  const AXES = [
    {
      id: "competition",
      name: "경쟁·업체 축",
      description: "개찰 순위 역전(1순위 탈락), 계약 미연계·지연, 지역 평균 대비 과열 경쟁"
    },
    {
      id: "procedure",
      name: "절차·제도 축",
      description: "유찰·재공고, 변경공고, 예정가격 편향, 긴급공고, 자격·서류 부적격"
    },
    {
      id: "system",
      name: "전자·시스템 축",
      description: "전자입찰 취소신청(입력오류), 입찰 취소, 정정·취소 집중일(장애 의심)"
    }
  ];

  // 심각도: high(결과를 뒤집는 예외) / medium(경쟁·가격 변동) / info(절차상 변동, 참고)
  const SEVERITY = {
    high: { id: "high", label: "높음", order: 0 },
    medium: { id: "medium", label: "중간", order: 1 },
    info: { id: "info", label: "참고", order: 2 }
  };

  // 가격 영역 자동 탈락(적격심사에서 정상적으로 다수 발생) → 예외로 보지 않음
  const PRICE_ZONE_REASONS = new Set(["낙찰하한선 미달", "예가초과"]);
  // 전자적 처리 과정의 예외
  const ELECTRONIC_REASONS = new Set(["전자입찰취소신청"]);

  const RULES = [
    {
      id: "R1",
      axis: "competition",
      severity: "high",
      name: "1순위탈락",
      description: "낙찰자의 개찰순위 > 1 → 상위 순위자가 적격심사 등에서 탈락 (수의계약 제외)",
      basis: "8강 적격심사, 27강 낙찰자 결정",
      excludesPrivateContract: true,
      badge: null,
      status: "active"
    },
    {
      id: "R2",
      axis: "competition",
      severity: "high",
      name: "계약미연계",
      description: "개찰 후 30일(차년도 용역은 90일)이 지나도 계약번호 없음 (계약 포기·미체결 또는 타 시스템 계약)",
      basis: "28강 계약체결",
      excludesPrivateContract: false,
      badge: "추정",
      status: "active"
    },
    {
      id: "R2b",
      axis: "competition",
      severity: "medium",
      name: "계약지연",
      description: "계약일자 − 개찰일자 > 30일 (차년도 용역 제외)",
      basis: "28강 계약체결",
      excludesPrivateContract: false,
      badge: null,
      status: "active"
    },
    {
      id: "R5",
      axis: "competition",
      severity: "medium",
      name: "경쟁과열",
      description: "입찰자수 ≥ 같은 시도 평균 × 2 (수의계약 제외)",
      basis: "23강 입찰혼잡도",
      excludesPrivateContract: true,
      badge: null,
      status: "active"
    },
    {
      id: "R3",
      axis: "procedure",
      severity: "medium",
      name: "유찰·재공고",
      description: "입찰진행상태값 = 유찰 또는 공고상태값 = 재공고",
      basis: "8강 재입찰·유찰",
      excludesPrivateContract: false,
      badge: null,
      status: "active"
    },
    {
      id: "R9",
      axis: "procedure",
      severity: "high",
      name: "자격·서류부적격",
      description: "서류미제출·직접생산미충족·중소기업미충족·입찰보증금 미수납 등 (가격 영역 탈락 제외)",
      basis: "19·20·21강 입찰참가자격, 전자입찰특별유의서",
      excludesPrivateContract: false,
      badge: null,
      status: "active"
    },
    {
      id: "R6",
      axis: "procedure",
      severity: "medium",
      name: "예정가격이례",
      description: "복수예가 건 중 예정가격÷기초금액이 국가 ±2%, 지방 ±3% 범위의 양 끝 20% 구간 (수의계약 제외)",
      basis: "10강·27강 복수예비가격",
      excludesPrivateContract: true,
      badge: null,
      status: "active"
    },
    {
      id: "R4",
      axis: "procedure",
      severity: "info",
      name: "변경공고",
      description: "공고상태값 = 변경공고 (공고 내용 정정)",
      basis: "19강 변경공고",
      excludesPrivateContract: false,
      badge: null,
      status: "active"
    },
    {
      id: "R8",
      axis: "procedure",
      severity: "info",
      name: "긴급공고",
      description: "긴급공고여부 = Y (공고기간 단축)",
      basis: "10강 입찰공고 기간",
      excludesPrivateContract: false,
      badge: null,
      status: "active"
    },
    {
      id: "E2",
      axis: "system",
      severity: "high",
      name: "전자입찰취소신청",
      description: "입찰부적격사유 = 전자입찰취소신청 (입찰금액 등 입력오류 → 무효, 재참여 불가)",
      basis: "17강 전자조달법 시행령 제5조⑤",
      excludesPrivateContract: false,
      badge: null,
      status: "active"
    },
    {
      id: "E6",
      axis: "system",
      severity: "medium",
      name: "정정·취소집중일",
      description: "같은 날 서로 다른 기관의 변경·취소공고가 평소보다 크게 몰린 날(평균+2σ, 최소 5개 기관)",
      basis: "19강 특별유의서 제13조(시스템 오류 시 입찰 취소)",
      excludesPrivateContract: false,
      badge: "추정",
      status: "active"
    },
    {
      id: "E5",
      axis: "system",
      severity: "info",
      name: "입찰취소",
      description: "공고상태값 = 취소공고",
      basis: "19강 특별유의서 제13조",
      excludesPrivateContract: false,
      badge: null,
      status: "active"
    },
    {
      id: "E2b",
      axis: "system",
      severity: "medium",
      name: "투찰율이상",
      description: "낙찰자투찰율이 낙찰하한율 미만 또는 100% 초과",
      basis: "10강 낙찰하한율",
      excludesPrivateContract: false,
      badge: "추정",
      status: "active"
    }
  ];

  const RULE_BY_ID = Object.fromEntries(RULES.map((rule) => [rule.id, rule]));

  // ─────────────────────────────────────────────
  // 유틸
  // ─────────────────────────────────────────────
  function toNumber(value) {
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : null;
    }
    if (value === null || value === undefined) {
      return null;
    }
    const cleaned = String(value).replace(/,/g, "").replace(/%/g, "").trim();
    if (!cleaned) {
      return null;
    }
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }

  function parseYmdUtc(value) {
    const text = String(value || "").trim();
    if (!/^\d{8}$/.test(text)) {
      return null;
    }
    const year = Number(text.slice(0, 4));
    const month = Number(text.slice(4, 6));
    const day = Number(text.slice(6, 8));
    const utcMs = Date.UTC(year, month - 1, day);
    const check = new Date(utcMs);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return utcMs;
  }

  function formatYmd(value) {
    const t = String(value || "").trim();
    return /^\d{8}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}` : t || "-";
  }

  function extractSido(regionText) {
    const trimmed = String(regionText || "").trim();
    return trimmed ? trimmed.split(/\s+/)[0] : "";
  }

  function formatNumber(num, decimals) {
    if (num === null || num === undefined || !Number.isFinite(num)) {
      return "-";
    }
    if (typeof decimals === "number") {
      return num.toLocaleString("ko-KR", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      });
    }
    return num.toLocaleString("ko-KR");
  }

  // 공고명에 공고연도보다 뒤의 연도(예: 2026년 공고의 "2027년도 …")가 있으면 차년도 용역
  function isNextYearService(notice) {
    const noticeYear = Number(String(notice.공고일자 || "").slice(0, 4));
    const m = String(notice.공고명 || "").match(/20\d{2}/g);
    if (!noticeYear || !m) {
      return false;
    }
    return m.some((y) => Number(y) > noticeYear);
  }

  function isPrivate(notice) {
    return String(notice.계약방법 || "").trim() === "수의계약";
  }

  // ─────────────────────────────────────────────
  // 데이터셋 단위 사전 계산
  // ─────────────────────────────────────────────
  function computeSidoBidderStats(records) {
    const sums = Object.create(null);
    const counts = Object.create(null);
    records.forEach((record) => {
      if (isPrivate(record.notice)) {
        return;
      }
      const sido = extractSido(record.notice.수요기관소재시군구);
      const bidderCount = toNumber(record.notice.입찰자수);
      if (!sido || bidderCount === null) {
        return;
      }
      sums[sido] = (sums[sido] || 0) + bidderCount;
      counts[sido] = (counts[sido] || 0) + 1;
    });
    const stats = Object.create(null);
    Object.keys(sums).forEach((sido) => {
      stats[sido] = { avg: sums[sido] / counts[sido], count: counts[sido] };
    });
    return stats;
  }

  // 기준일: 데이터에 등장하는 가장 늦은 공고일자 (데이터 추출 시점 근사)
  function computeReferenceMs(records) {
    let maxMs = null;
    records.forEach((r) => {
      const ms = parseYmdUtc(r.notice.공고일자);
      if (ms !== null && (maxMs === null || ms > maxMs)) {
        maxMs = ms;
      }
    });
    return maxMs;
  }

  // E6: 변경·취소공고 공고일자별 서로 다른 기관 수 → 평균+2σ 이상(최소 5) 날짜
  function computeChangeCalendar(records) {
    const byDay = new Map();
    records.forEach((r) => {
      const status = String(r.notice.공고상태값 || "").trim();
      if (status !== "변경공고" && status !== "취소공고") {
        return;
      }
      const day = String(r.notice.공고일자 || "").trim();
      if (!/^\d{8}$/.test(day)) {
        return;
      }
      if (!byDay.has(day)) {
        byDay.set(day, { day, orgs: new Set(), notices: [], changeCount: 0, cancelCount: 0 });
      }
      const entry = byDay.get(day);
      entry.orgs.add(String(r.notice.수요기관 || r.notice.공고기관 || "").trim());
      entry.notices.push(r.notice);
      if (status === "변경공고") {
        entry.changeCount += 1;
      } else {
        entry.cancelCount += 1;
      }
    });

    const days = Array.from(byDay.values()).map((e) => ({
      day: e.day,
      orgCount: e.orgs.size,
      changeCount: e.changeCount,
      cancelCount: e.cancelCount,
      notices: e.notices
    }));

    const vals = days.map((d) => d.orgCount);
    const mean = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
    const variance = vals.length
      ? vals.reduce((s, v) => s + (v - mean) * (v - mean), 0) / vals.length
      : 0;
    const sd = Math.sqrt(variance);
    const threshold = Math.max(5, Math.ceil(mean + 2 * sd));

    days.forEach((d) => {
      d.suspect = d.orgCount >= threshold;
    });

    const suspectDays = new Set(days.filter((d) => d.suspect).map((d) => d.day));
    return { days, mean, sd, threshold, suspectDays };
  }

  function createTag(ruleId, evidenceText, columns) {
    const rule = RULE_BY_ID[ruleId];
    return {
      ruleId,
      axis: rule.axis,
      severity: rule.severity,
      name: rule.name,
      badge: rule.badge || null,
      evidenceText,
      columns: columns || {}
    };
  }

  // ─────────────────────────────────────────────
  // 공고 1건 평가
  // ─────────────────────────────────────────────
  function evaluateRecord(record, context) {
    const n = record.notice;
    const b = record.bid; // 낙찰자 행
    const bids = Array.isArray(record.bids) ? record.bids : b ? [b] : [];
    const privateContract = isPrivate(n);
    const tags = [];
    const notes = [];

    // R1 1순위탈락
    if (!privateContract && b) {
      const rankNum = toNumber(b.개찰순위);
      if (rankNum === null) {
        notes.push({ ruleId: "R1", status: "판단불가", evidenceText: "낙찰자 개찰순위 빈값 → 판단불가" });
      } else if (rankNum > 1) {
        const higher = bids
          .filter((row) => {
            const r = toNumber(row.개찰순위);
            return r !== null && r < rankNum;
          })
          .sort((x, y) => toNumber(x.개찰순위) - toNumber(y.개찰순위));
        const first = higher.find((row) => toNumber(row.개찰순위) === 1);
        const firstInfo = first
          ? `, 1순위=${first.업체명 || "-"}(투찰율 ${formatNumber(toNumber(first.투찰율), 3)}%)`
          : "";
        tags.push(
          createTag(
            "R1",
            `낙찰자 개찰순위=${rankNum}순위 → 상위 ${rankNum - 1}개사 탈락 (낙찰=${b.업체명 || n.낙찰업체 || "-"}${firstInfo})`,
            { 개찰순위: rankNum, 탈락상위업체수: rankNum - 1, 일순위업체: first ? first.업체명 : "" }
          )
        );
      }
    }

    // R2 계약미연계 (개찰 후 30일 경과분만)
    if (b && String(b.낙찰자선정여부 || "").trim() === "Y" && !String(b.계약번호 || "").trim()) {
      const openMs = parseYmdUtc(b.개찰일자 || n.개찰일자);
      const elapsed =
        openMs !== null && context.referenceMs !== null
          ? Math.round((context.referenceMs - openMs) / 86400000)
          : null;
      const nextYear = isNextYearService(n);
      const limitDays = nextYear ? 90 : 30;
      if (elapsed !== null && elapsed > limitDays) {
        tags.push(
          createTag(
            "R2",
            `낙찰자=${b.업체명 || "-"}, 개찰 후 ${elapsed}일 경과, 계약번호 없음${nextYear ? " (차년도 용역 기준 90일 적용)" : ""}`,
            { 업체명: b.업체명 || "", 경과일수: elapsed }
          )
        );
      } else {
        notes.push({
          ruleId: "R2",
          status: "진행중",
          evidenceText: nextYear
            ? "차년도 용역으로 개찰 후 90일 이내 → 연말·연초 계약 예정으로 판단"
            : "개찰 후 30일 이내 → 계약 진행 중으로 판단"
        });
      }
    }

    // R2b 계약지연
    const contractRow = b || bids.find((row) => String(row.계약일자 || "").trim() !== "");
    if (contractRow) {
      const cRaw = String(contractRow.계약일자 || "").trim();
      const oRaw = String(contractRow.개찰일자 || n.개찰일자 || "").trim();
      const cMs = parseYmdUtc(cRaw);
      const oMs = parseYmdUtc(oRaw);
      if (cMs !== null && oMs !== null) {
        const diffDays = Math.round((cMs - oMs) / 86400000);
        // 차년도 용역은 1월 계약이 정상이므로 제외
        if (diffDays > 30 && !isNextYearService(n)) {
          tags.push(
            createTag("R2b", `개찰 ${formatYmd(oRaw)} → 계약 ${formatYmd(cRaw)} = ${diffDays}일`, {
              지연일수: diffDays
            })
          );
        }
      }
    }

    // R5 경쟁과열
    if (!privateContract) {
      const bidderCount = toNumber(n.입찰자수);
      const sido = extractSido(n.수요기관소재시군구);
      const stat = sido ? context.sidoStats[sido] : null;
      if (bidderCount !== null && stat && bidderCount >= stat.avg * 2) {
        tags.push(
          createTag(
            "R5",
            `입찰자수 ${formatNumber(bidderCount)}명 (${sido} 평균 ${stat.avg.toFixed(1)}명의 ${(bidderCount / stat.avg).toFixed(1)}배)`,
            { 입찰자수: bidderCount, 시도: sido }
          )
        );
      }
    }

    // R3 유찰·재공고
    const progress = String(n.입찰진행상태값 || "").trim();
    const status = String(n.공고상태값 || "").trim();
    if (progress === "유찰" || status === "재공고") {
      tags.push(
        createTag("R3", `입찰진행상태값=${progress || "-"}, 공고상태값=${status || "-"}`, {
          입찰진행상태값: progress,
          공고상태값: status
        })
      );
    }

    // R9 자격·서류 부적격 / E2 전자입찰 취소신청 (전체투찰자 데이터 기반)
    const substantive = Object.create(null);
    const electronic = [];
    bids.forEach((row) => {
      const reason = String(row.입찰부적격사유 || "").trim();
      if (!reason || PRICE_ZONE_REASONS.has(reason)) {
        return;
      }
      if (ELECTRONIC_REASONS.has(reason)) {
        electronic.push(row);
        return;
      }
      substantive[reason] = (substantive[reason] || 0) + 1;
    });
    const subEntries = Object.entries(substantive).sort((x, y) => y[1] - x[1]);
    if (subEntries.length > 0) {
      const total = subEntries.reduce((s, e) => s + e[1], 0);
      tags.push(
        createTag(
          "R9",
          `자격·서류 부적격 ${total}개사 (${subEntries.map(([r, c]) => `${r} ${c}`).join(", ")})`,
          { 부적격사유집계: substantive }
        )
      );
    }
    if (electronic.length > 0) {
      const names = electronic.slice(0, 3).map((r) => r.업체명 || "-").join(", ");
      tags.push(
        createTag(
          "E2",
          `전자입찰취소신청 ${electronic.length}개사 (${names}${electronic.length > 3 ? " 외" : ""}) → 입력오류로 무효 처리`,
          { 건수: electronic.length }
        )
      );
    }

    // R6 예정가격이례 (복수예가)
    if (!privateContract && String(n.예정가격결정방식 || "").trim() === "복수예가") {
      const est = toNumber(n.예정가격);
      const base = toNumber(n.기초금액);
      const law = String(n.적용계약법 || "").trim();
      const limitPct = law === "국가계약법" ? 2 : law === "지방계약법" ? 3 : null;
      if (limitPct !== null && est !== null && base !== null && base > 0) {
        const diffPct = (est / base - 1) * 100;
        const absDiff = Math.abs(diffPct);
        if (absDiff >= limitPct * 0.8 - 1e-9 && absDiff <= limitPct + 1e-6) {
          tags.push(
            createTag(
              "R6",
              `${law} 사정률 ${(100 + diffPct).toFixed(3)}% (편차 ${diffPct >= 0 ? "+" : ""}${diffPct.toFixed(3)}%, 한계 ±${limitPct}%)`,
              { 편차퍼센트: Number(diffPct.toFixed(4)) }
            )
          );
        }
      }
    }

    // R4 변경공고
    if (status === "변경공고") {
      tags.push(createTag("R4", `공고상태값=변경공고, 차수 ${n.입찰공고차수 || "-"}`, {}));
    }

    // R8 긴급공고
    if (String(n.긴급공고여부 || "").trim() === "Y") {
      tags.push(createTag("R8", "긴급공고여부=Y", {}));
    }

    // E5 입찰취소
    if (status === "취소공고") {
      tags.push(createTag("E5", `공고상태값=취소공고, 차수 ${n.입찰공고차수 || "-"}`, {}));
    }

    // E6 정정·취소 집중일
    const day = String(n.공고일자 || "").trim();
    if ((status === "변경공고" || status === "취소공고") && context.calendar.suspectDays.has(day)) {
      const dayInfo = context.calendar.days.find((d) => d.day === day);
      tags.push(
        createTag(
          "E6",
          `${formatYmd(day)} 하루 ${dayInfo ? dayInfo.orgCount : "-"}개 기관 변경·취소 집중 (기준 ${context.calendar.threshold}개 이상)`,
          { 일자: day }
        )
      );
    }

    // E2b 투찰율이상
    const bidRate = toNumber(n.낙찰자투찰율);
    const floorRate = toNumber(n.낙찰하한율);
    if (bidRate !== null && !privateContract) {
      const below = floorRate !== null && floorRate > 0 && bidRate < floorRate;
      const above = bidRate > 100;
      if (below || above) {
        tags.push(
          createTag(
            "E2b",
            below
              ? `낙찰자투찰율 ${bidRate}% < 낙찰하한율 ${floorRate}%`
              : `낙찰자투찰율 ${bidRate}% > 100%`,
            {}
          )
        );
      }
    }

    return { tags, notes };
  }

  function topSeverity(tags) {
    let best = null;
    tags.forEach((t) => {
      if (best === null || SEVERITY[t.severity].order < SEVERITY[best].order) {
        best = t.severity;
      }
    });
    return best;
  }

  // ─────────────────────────────────────────────
  // 데이터셋 평가
  // ─────────────────────────────────────────────
  function evaluateDataset(joinedRecords) {
    const context = {
      sidoStats: computeSidoBidderStats(joinedRecords),
      referenceMs: computeReferenceMs(joinedRecords),
      calendar: computeChangeCalendar(joinedRecords)
    };

    const ruleCounts = Object.fromEntries(RULES.map((r) => [r.id, 0]));
    const severityCounts = { high: 0, medium: 0, info: 0 };
    const evaluatedRecords = [];
    const exceptionRecords = [];
    let r1UndeterminedCount = 0;

    joinedRecords.forEach((record) => {
      const result = evaluateRecord(record, context);
      result.tags.forEach((tag) => {
        ruleCounts[tag.ruleId] += 1;
      });
      const r1Undetermined = result.notes.some((nt) => nt.ruleId === "R1");
      if (r1Undetermined) {
        r1UndeterminedCount += 1;
      }
      const severity = topSeverity(result.tags);
      if (severity) {
        severityCounts[severity] += 1;
      }
      const evaluated = {
        noticeNo: record.notice.입찰공고번호,
        notice: record.notice,
        bid: record.bid,
        bids: record.bids || [],
        tags: result.tags,
        notes: result.notes,
        severity,
        r1Undetermined
      };
      evaluatedRecords.push(evaluated);
      if (result.tags.length > 0) {
        exceptionRecords.push(evaluated);
      }
    });

    // 심각도 높은 순 → 태그 많은 순
    exceptionRecords.sort((x, y) => {
      const s = SEVERITY[x.severity].order - SEVERITY[y.severity].order;
      return s !== 0 ? s : y.tags.length - x.tags.length;
    });

    const axisCounts = Object.fromEntries(
      AXES.map((axis) => [
        axis.id,
        {
          recordCount: exceptionRecords.filter((rec) => rec.tags.some((t) => t.axis === axis.id)).length
        }
      ])
    );

    return {
      axes: AXES,
      rules: RULES,
      ruleById: RULE_BY_ID,
      severity: SEVERITY,
      sidoStats: context.sidoStats,
      calendar: context.calendar,
      referenceMs: context.referenceMs,
      ruleCounts,
      severityCounts,
      axisCounts,
      r1UndeterminedCount,
      evaluatedRecords,
      exceptionRecords
    };
  }

  global.BidRules = {
    AXES,
    RULES,
    RULE_BY_ID,
    SEVERITY,
    PRICE_ZONE_REASONS,
    toNumber,
    parseYmdUtc,
    formatYmd,
    formatNumber,
    extractSido,
    evaluateDataset
  };
})(window);
