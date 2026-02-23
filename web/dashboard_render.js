"use strict";

function renderTopProfileBar() {
  dom.studentIdInput.value = text(state.user_profile.student_id);
  dom.degreeTrackInput.value = text(state.user_profile.degree_track, "MS");
}

function renderManagementToolbar() {
  dom.searchInput.value = text(state.ui_state.search_query);
}

function computeSummaryRowSizes(count) {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [1];
  }
  if (count === 4) {
    return [2, 2];
  }

  var sizes = [];
  var remaining = count;
  while (remaining > 0) {
    if (remaining % 3 === 0) {
      sizes.push(3);
      remaining -= 3;
    } else if (remaining % 3 === 2) {
      if (remaining > 3) {
        sizes.push(3);
        remaining -= 3;
      } else {
        sizes.push(2);
        remaining -= 2;
      }
    } else {
      if (remaining === 4) {
        sizes.push(2, 2);
        remaining = 0;
      } else {
        sizes.push(3);
        remaining -= 3;
      }
    }
  }
  return sizes;
}

function createMajorSummaryCard(major) {
  var memoText = major.memo === null || major.memo === undefined ? "" : String(major.memo);
  var isMemoEditing = runtime.memoEditingMajorIds.has(major.program_id);
  var memoSection = "";
  if (isMemoEditing) {
    memoSection =
      "<div class=\"major-memo-editor\">" +
      "<textarea class=\"major-memo-input\" data-major-id=\"" +
      escapeHtml(major.program_id) +
      "\" rows=\"2\" placeholder=\"전공별로 알아둘 내용을 메모하세요.\">" +
      escapeHtml(memoText) +
      "</textarea>" +
      "<button type=\"button\" class=\"mini-btn major-memo-save-btn\" data-action=\"save-major-memo\" data-major-id=\"" +
      escapeHtml(major.program_id) +
      "\">저장</button>" +
      "</div>";
  } else {
    memoSection =
      "<div class=\"major-memo-view\">" +
      "<p class=\"major-memo-text\">" +
      (memoText
        ? escapeHtml(memoText)
        : "<span class=\"major-memo-empty\">메모 없음</span>") +
      "</p>" +
      "<button type=\"button\" class=\"mini-btn major-memo-edit-btn\" data-action=\"edit-major-memo\" data-major-id=\"" +
      escapeHtml(major.program_id) +
      "\">수정</button>" +
      "</div>";
  }

  var card = document.createElement("article");
  card.className = "major-summary-card";
  if (isMajorAchieved(major.program_id)) {
    card.classList.add("achieved");
  }
  card.innerHTML =
    "<div class=\"major-summary-inline\">" +
    "<strong class=\"major-title\">" +
    escapeHtml(formatMajorTitle(major)) +
    "</strong>" +
    "</div>" +
    memoSection;
  return card;
}

function renderMajorSummaryCards() {
  dom.majorSummaryCards.innerHTML = "";

  var liveMajorIds = new Set(
    state.majors.map(function (major) {
      return major.program_id;
    })
  );
  runtime.memoEditingMajorIds.forEach(function (majorId) {
    if (!liveMajorIds.has(majorId)) {
      runtime.memoEditingMajorIds.delete(majorId);
    }
  });

  if (state.majors.length === 0) {
    var empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "전공이 아직 없습니다. '전공 관리' 버튼으로 시작하세요.";
    dom.majorSummaryCards.appendChild(empty);
    return;
  }

  var rowSizes = computeSummaryRowSizes(state.majors.length);
  var cursor = 0;
  rowSizes.forEach(function (size) {
    var row = document.createElement("div");
    row.className = "major-summary-row cols-" + size;
    state.majors.slice(cursor, cursor + size).forEach(function (major) {
      row.appendChild(createMajorSummaryCard(major));
    });
    dom.majorSummaryCards.appendChild(row);
    cursor += size;
  });
}

function createTermManagePreviewTable(list) {
  var wrap = document.createElement("div");
  wrap.className = "term-manage-preview-wrap";
  if (list.length === 0) {
    var empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "등록된 과목이 없습니다.";
    wrap.appendChild(empty);
    return wrap;
  }

  var table = document.createElement("table");
  table.className = "term-manage-preview-table";
  table.innerHTML =
    "<thead><tr><th>학수번호</th><th>교과목명</th><th>구분</th><th>학점</th><th>평가방식</th><th>성적</th><th>전공</th></tr></thead>";
  var body = document.createElement("tbody");
  list
    .slice()
    .sort(compareCourseInTerm)
    .forEach(function (course) {
    var row = document.createElement("tr");
    if (course.retake_role === "previous") {
      row.classList.add("retake-previous");
    }
    var retakeKey = text(course.retake_group_key).toUpperCase();
    var isRetake = Boolean(retakeKey && indices.retakeGroupCounts.get(retakeKey) >= 2);
    var retakeBadge = "";
    if (isRetake) {
      var badgeClass = course.retake_role === "latest" ? "accepted" : "previous";
      var badgeTitle = course.retake_role === "latest" ? "재수강 인정 시도" : "재수강 이전 시도";
      retakeBadge =
        "<span class=\"retake-badge " +
        badgeClass +
        "\" title=\"" +
        escapeHtml(badgeTitle) +
        "\">재수강</span>";
    }
    var majorNames = course.major_links.map(majorName).join(", ");
    row.innerHTML =
      "<td>" +
      escapeHtml(course.course_code) +
      "</td><td title=\"" +
      escapeHtml(course.course_name) +
      "\">" +
      "<div class=\"term-manage-name-with-badge\">" +
      "<span class=\"term-manage-name-text\">" +
      escapeHtml(course.course_name) +
      "</span>" +
      retakeBadge +
      "</div>" +
      "</td><td>" +
      escapeHtml(course.completion_type || "-") +
      "</td><td>" +
      escapeHtml(formatNumber(course.credits)) +
      "</td><td>" +
      escapeHtml(course.evaluation || "-") +
      "</td><td>" +
      escapeHtml(course.letter_grade || "-") +
      "</td><td>" +
      escapeHtml(majorNames || "-") +
      "</td>";
    body.appendChild(row);
    });
  table.appendChild(body);
  wrap.appendChild(table);
  return wrap;
}

function renderTermsBoard() {
  if (!dom.termManageBoardPanel || !dom.termsBoard) {
    return;
  }
  dom.termsBoard.innerHTML = "";
  var collapsedSet = new Set(state.ui_state.collapsed_sections || []);
  var panelKey = "panel::terms-board";
  var isPanelCollapsed = collapsedSet.has(panelKey);
  dom.termManageBoardPanel.classList.toggle("collapsed", isPanelCollapsed);

  if (isPanelCollapsed) {
    return;
  }

  var terms = sortedTerms();
  if (terms.length === 0) {
    var noTerms = document.createElement("p");
    noTerms.className = "empty";
    noTerms.textContent = "학기를 먼저 추가하면 학기 단위 과목 관리를 사용할 수 있습니다.";
    dom.termsBoard.appendChild(noTerms);
    return;
  }

  terms.forEach(function (term) {
    var list = coursesForTerm(term.term_id);
    var recognizedCredits = list.reduce(function (acc, course) {
      if (course.retake_role !== "latest") {
        return acc;
      }
      return acc + num(course.credits, 0);
    }, 0);
    var sectionKey = "term-manage::" + term.term_id;
    var details = document.createElement("details");
    details.className = "term-manage-block";
    details.open = !collapsedSet.has(sectionKey);
    details.dataset.sectionKey = sectionKey;

    details.addEventListener("toggle", function () {
      var arr = Array.isArray(state.ui_state.collapsed_sections) ? state.ui_state.collapsed_sections.slice() : [];
      var idx = arr.indexOf(sectionKey);
      if (details.open && idx >= 0) {
        arr.splice(idx, 1);
      } else if (!details.open && idx < 0) {
        arr.push(sectionKey);
      } else {
        return;
      }
      state.ui_state.collapsed_sections = arr;
      markDirty("term-manage-toggle", false);
    });

    var summary = document.createElement("summary");
    summary.innerHTML =
      "<span>" +
      escapeHtml(formatTermLabel(term.label)) +
      " (" +
      escapeHtml(String(list.length)) +
      "과목, " +
      escapeHtml(formatNumber(recognizedCredits)) +
      "학점)</span>" +
      "<span class=\"term-actions\"><button type=\"button\" class=\"mini-btn\" data-action=\"manage-courses-term\" data-term-id=\"" +
      escapeHtml(term.term_id) +
      "\">과목 관리</button></span>";

    details.appendChild(summary);
    details.appendChild(createTermManagePreviewTable(list));
    dom.termsBoard.appendChild(details);
  });
}

function renderCourseRow(course) {
  var row = document.createElement("tr");
  row.className = "course-row";
  if (course.retake_role === "previous") {
    row.classList.add("retake-previous");
  }

  row.dataset.courseUid = course.course_uid;

  var retakeKey = text(course.retake_group_key).toUpperCase();
  var isRetake = Boolean(retakeKey && indices.retakeGroupCounts.get(retakeKey) >= 2);
  var retakeBadge = "";
  if (isRetake) {
    var badgeClass = course.retake_role === "latest" ? "accepted" : "previous";
    var badgeTitle = course.retake_role === "latest" ? "재수강 인정 시도" : "재수강 이전 시도";
    retakeBadge =
      "<span class=\"retake-badge " +
      badgeClass +
      "\" title=\"" +
      escapeHtml(badgeTitle) +
      "\">재수강</span>";
  }

  row.innerHTML =
    "<td class=\"course-col-code\" title=\"학수번호\">" +
    escapeHtml(course.course_code) +
    "</td>" +
    "<td class=\"course-col-name\" title=\"" +
    escapeHtml(course.course_name) +
    "\">" +
    "<div class=\"course-name-with-badge\">" +
    "<span class=\"course-name-text\">" +
    escapeHtml(course.course_name) +
    "</span>" +
    retakeBadge +
    "</div>" +
    "</td>" +
    "<td class=\"course-col-type\" title=\"이수구분\">" +
    escapeHtml(course.completion_type || "-") +
    "</td>" +
    "<td class=\"course-col-credits\" title=\"학점\">" +
    escapeHtml(formatNumber(course.credits)) +
    "</td>" +
    "<td class=\"course-col-evaluation\" title=\"평가방식\">" +
    escapeHtml(course.evaluation || "-") +
    "</td>" +
    "<td class=\"course-col-grade\" title=\"성적\">" +
    escapeHtml(course.letter_grade || "-") +
    "</td>";

  return row;
}

function createTermTable(list, majorId, termId) {
  var wrap = document.createElement("div");
  wrap.className = "course-table-wrap";

  var table = document.createElement("table");
  table.className = "course-term-table";
  table.innerHTML =
    "<thead>" +
    "<tr>" +
    "<th class=\"col-code\">학수번호</th>" +
    "<th class=\"col-name\">교과목명</th>" +
    "<th class=\"col-type\">구분</th>" +
    "<th class=\"col-credits\">학점</th>" +
    "<th class=\"col-evaluation\">평가방식</th>" +
    "<th class=\"col-grade\">성적</th>" +
    "</tr>" +
    "</thead>";

  var tbody = document.createElement("tbody");
  tbody.className = "course-table-body";
  tbody.dataset.majorId = majorId;
  tbody.dataset.termId = termId;

  list
    .slice()
    .sort(compareCourseInTerm)
    .forEach(function (course) {
    tbody.appendChild(renderCourseRow(course));
    });

  table.appendChild(tbody);
  wrap.appendChild(table);
  return wrap;
}

function renderMajorsBoard() {
  dom.majorsBoard.innerHTML = "";

  if (state.majors.length === 0) {
    var empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "전공을 먼저 추가하면 전공별 학기 섹션이 생성됩니다.";
    dom.majorsBoard.appendChild(empty);
    return;
  }

  var terms = sortedTerms();
  var collapsedSet = new Set(state.ui_state.collapsed_sections || []);

  state.majors.forEach(function (major) {
    var majorSectionKey = "major::" + major.program_id;
    var isMajorCollapsed = collapsedSet.has(majorSectionKey);
    var column = document.createElement("section");
    column.className = "major-column";
    if (isMajorAchieved(major.program_id)) {
      column.classList.add("achieved");
    }
    if (isMajorCollapsed) {
      column.classList.add("collapsed");
    }
    column.innerHTML =
      "<header class=\"major-header\" data-action=\"toggle-major\" data-major-id=\"" +
      escapeHtml(major.program_id) +
      "\"><h3>" +
      escapeHtml(formatMajorTitle(major)) +
      "</h3></header>";

    var content = document.createElement("div");
    content.className = "major-content";

    if (terms.length === 0) {
      var noTerms = document.createElement("p");
      noTerms.className = "empty";
      noTerms.textContent = "학기를 먼저 추가하면 이수내역을 입력할 수 있습니다.";
      content.appendChild(noTerms);
      column.appendChild(content);
      dom.majorsBoard.appendChild(column);
      return;
    }

    terms.forEach(function (term) {
      var sectionKey = major.program_id + "|" + term.term_id;
      var list = coursesForMajorAndTerm(major.program_id, term.term_id);
      var recognizedCredits = list.reduce(function (acc, course) {
        if (course.retake_role !== "latest") {
          return acc;
        }
        return acc + num(course.credits, 0);
      }, 0);
      var headerHtml =
        "<span>" +
        escapeHtml(formatTermLabel(term.label)) +
        " (" +
        escapeHtml(String(list.length)) +
        "과목, " +
        escapeHtml(formatNumber(recognizedCredits)) +
        "학점)</span>";

      if (list.length === 0) {
        return;
      }

      var details = document.createElement("details");
      details.className = "term-block";
      details.dataset.sectionKey = sectionKey;
      details.open = !collapsedSet.has(sectionKey);

      details.addEventListener("toggle", function () {
        var arr = Array.isArray(state.ui_state.collapsed_sections) ? state.ui_state.collapsed_sections.slice() : [];
        var found = arr.indexOf(sectionKey);
        if (details.open && found >= 0) {
          arr.splice(found, 1);
        } else if (!details.open && found < 0) {
          arr.push(sectionKey);
        } else {
          return;
        }
        state.ui_state.collapsed_sections = arr;
        markDirty("section-toggle", false);
      });

      var summary = document.createElement("summary");
      summary.innerHTML = headerHtml;

      details.appendChild(summary);
      details.appendChild(createTermTable(list, major.program_id, term.term_id));
      content.appendChild(details);
    });

    column.appendChild(content);
    dom.majorsBoard.appendChild(column);
  });
}

function renderTimeline() {
  dom.timelineTableBody.innerHTML = "";

  var list = state.ui_state.search_query ? indices.timelineCourses.filter(matchesSearch) : indices.timelineCourses;
  var recognizedCredits = 0;

  list.forEach(function (course) {
    if (course.retake_role === "latest") {
      recognizedCredits += num(course.credits, 0);
    }
    var row = document.createElement("tr");
    if (course.retake_role === "previous") {
      row.className = "previous";
    }

    var term = indices.termMap.has(course.term_id) ? indices.termMap.get(course.term_id) : null;
    var majorNames = course.major_links.map(majorName).join(", ");
    var retakeKey = text(course.retake_group_key).toUpperCase();
    var isRetake = Boolean(retakeKey && indices.retakeGroupCounts.get(retakeKey) >= 2);
    var retakeBadge = "";
    if (isRetake) {
      var badgeClass = course.retake_role === "latest" ? "accepted" : "previous";
      var badgeTitle = course.retake_role === "latest" ? "재수강 인정 시도" : "재수강 이전 시도";
      retakeBadge =
        "<span class=\"retake-badge " +
        badgeClass +
        "\" title=\"" +
        escapeHtml(badgeTitle) +
        "\">재수강</span>";
    }
    row.innerHTML =
      "<td>" +
      escapeHtml(term ? term.label : course.term_id) +
      "</td>" +
      "<td>" +
      escapeHtml(course.course_code) +
      "</td>" +
      "<td><div class=\"timeline-course-name-with-badge\">" +
      "<span class=\"timeline-course-name-text\">" +
      escapeHtml(course.course_name) +
      "</span>" +
      retakeBadge +
      "</div>" +
      "</td>" +
      "<td>" +
      escapeHtml(course.completion_type || "-") +
      "</td>" +
      "<td>" +
      escapeHtml(formatNumber(course.credits)) +
      "</td>" +
      "<td>" +
      escapeHtml(course.letter_grade || "-") +
      "</td>" +
      "<td>" +
      escapeHtml(majorNames || "-") +
      "</td>";
    dom.timelineTableBody.appendChild(row);
  });

  dom.timelineSummary.textContent =
    "총 " + list.length + "개 과목, " + formatNumber(recognizedCredits) + "학점" + (state.ui_state.search_query ? " (검색 필터 적용)" : "");

  if (list.length === 0) {
    var emptyRow = document.createElement("tr");
    emptyRow.innerHTML = "<td colspan=\"7\" class=\"empty\">표시할 과목이 없습니다.</td>";
    dom.timelineTableBody.appendChild(emptyRow);
  }
}

function renderFull() {
  renderTopProfileBar();
  renderManagementToolbar();
  renderMajorSummaryCards();
  renderTermsBoard();
  renderMajorsBoard();
  renderTimeline();
}

function renderFilterOnly() {
  renderTermsBoard();
  renderMajorsBoard();
  renderTimeline();
}

function renderSummaryOnly() {
  renderMajorSummaryCards();
}

function renderPriority(level) {
  if (level === "full") {
    return 3;
  }
  if (level === "filter") {
    return 2;
  }
  return 1;
}

function requestRender(level) {
  var next = level || "full";
  if (!runtime.pendingRender || renderPriority(next) > renderPriority(runtime.pendingRender)) {
    runtime.pendingRender = next;
  }

  if (runtime.renderTimer) {
    return;
  }

  runtime.renderTimer = window.setTimeout(function () {
    runtime.renderTimer = null;
    var pending = runtime.pendingRender || "full";
    runtime.pendingRender = null;
    if (pending === "full") {
      renderFull();
    } else if (pending === "filter") {
      renderFilterOnly();
    } else {
      renderSummaryOnly();
    }
  }, RENDER_COALESCE_MS);
}

