"use strict";

function onTopProfileInput() {
  state.user_profile.student_id = text(dom.studentIdInput.value);

  var degree = text(dom.degreeTrackInput.value, "MS");
  state.user_profile.degree_track = DEGREE_TRACKS.indexOf(degree) >= 0 ? degree : "MS";
  requestRender("summary");
  markDirty("profile-core", false);
}

function onSearchInput() {
  state.ui_state.search_query = text(dom.searchInput.value);
  requestRender("filter");
  markDirty("search", false);
}

function onMajorSummaryClick(event) {
  var target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  var action = text(target.dataset.action);
  var majorId = text(target.dataset.majorId);
  if (!action || !majorId) {
    return;
  }
  var major = majorById(majorId);
  if (!major) {
    return;
  }

  if (action === "edit-major-memo") {
    runtime.memoEditingMajorIds.add(majorId);
    requestRender("summary");
    return;
  }
  if (action === "save-major-memo") {
    var card = target.closest(".major-summary-card");
    if (!card) {
      return;
    }
    var textarea = card.querySelector(".major-memo-input");
    var nextMemo = textarea instanceof HTMLTextAreaElement ? String(textarea.value || "") : "";
    major.memo = nextMemo;
    runtime.memoEditingMajorIds.delete(majorId);
    requestRender("summary");
    markDirty("major-memo", false);
  }
}

function onCreateMajorClick() {
  addMajor(dom.majorNameInput.value, dom.majorMinCreditInput.value);
  dom.majorNameInput.value = "";
  dom.majorMinCreditInput.value = "0";
  renderMajorManageList();
}

function onCreateTermClick() {
  addTerm(dom.termYearSelect.value, dom.termSemesterSelect.value);
  renderTermManageList();
}

function onMajorFormSubmit(event) {
  event.preventDefault();
}

function onTermFormSubmit(event) {
  event.preventDefault();
}

function onMajorManageClick(event) {
  var target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  var action = target.dataset.action;
  var majorId = text(target.dataset.majorId);
  if (!action || !majorId) {
    return;
  }

  if (action === "save-major-row") {
    var row = target.closest(".manage-row");
    if (!row) {
      return;
    }
    var nameInput = row.querySelector(".major-name");
    var minInput = row.querySelector(".major-min");
    updateMajor(
      majorId,
      nameInput instanceof HTMLInputElement ? nameInput.value : "",
      minInput instanceof HTMLInputElement ? minInput.value : "0"
    );
    renderMajorManageList();
    return;
  }

  if (action === "delete-major-row") {
    removeMajor(majorId);
    renderMajorManageList();
  }
}

function onTermManageClick(event) {
  var target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  var action = target.dataset.action;
  var termId = text(target.dataset.termId);
  if (!action || !termId) {
    return;
  }
  if (action === "delete-term-row") {
    removeTerm(termId);
    renderTermManageList();
  }
}

function onCourseManageRowsChange(event) {
  var target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  if (target.classList.contains("field-error")) {
    target.classList.remove("field-error");
  }
  if (target instanceof HTMLSelectElement && target.classList.contains("cm-evaluation")) {
    var row = target.closest(".course-manage-row");
    if (row) {
      refillRowLetterGradeOptions(row, "");
    }
    return;
  }
  if (target instanceof HTMLInputElement && target.classList.contains("cm-major-link")) {
    var majorRow = target.closest(".course-manage-row");
    if (!majorRow) {
      return;
    }
    refreshMajorPickerSummary(majorRow);
    updateMajorPickerSelectionStyles(majorRow);
    setMajorPickerError(majorRow, false);
  }
}

function onCourseManageRowsClick(event) {
  var target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  if (target.dataset.action !== "remove-course-row") {
    return;
  }
  var row = target.closest(".course-manage-row");
  if (!row) {
    return;
  }
  row.remove();
  if (!dom.courseManageRows.querySelector(".course-manage-row")) {
    addCourseManageRow(null);
  }
}

function onAddCourseRowClick() {
  addCourseManageRow(null);
}

function onCourseFormSubmit(event) {
  event.preventDefault();
  try {
    saveCourseManageRows();
    closeDialog(dom.courseDialog);
  } catch (err) {
    window.alert(String(err.message || err));
  }
}

function toggleMajorCollapsed(majorId) {
  if (!majorById(majorId)) {
    return;
  }
  var key = "major::" + majorId;
  var arr = Array.isArray(state.ui_state.collapsed_sections) ? state.ui_state.collapsed_sections.slice() : [];
  var idx = arr.indexOf(key);
  if (idx >= 0) {
    arr.splice(idx, 1);
  } else {
    arr.push(key);
  }
  state.ui_state.collapsed_sections = arr;
  requestRender("full");
  markDirty("major-toggle", false);
}

function toggleTermsBoardCollapsed() {
  var key = "panel::terms-board";
  var arr = Array.isArray(state.ui_state.collapsed_sections) ? state.ui_state.collapsed_sections.slice() : [];
  var idx = arr.indexOf(key);
  if (idx >= 0) {
    arr.splice(idx, 1);
  } else {
    arr.push(key);
  }
  state.ui_state.collapsed_sections = arr;
  requestRender("full");
  markDirty("terms-board-toggle", false);
}

function onBodyClick(event) {
  var rawTarget = event.target;
  if (!(rawTarget instanceof HTMLElement)) {
    return;
  }
  var target = rawTarget.closest("[data-action]");
  if (!(target instanceof HTMLElement)) {
    return;
  }

  var action = target.dataset.action;
  if (!action) {
    return;
  }

  if (action === "manage-courses-term") {
    event.preventDefault();
    event.stopPropagation();
    openCourseManageDialog(text(target.dataset.termId));
    return;
  }
  if (action === "toggle-major") {
    toggleMajorCollapsed(text(target.dataset.majorId));
    return;
  }
  if (action === "toggle-terms-board") {
    toggleTermsBoardCollapsed();
  }
}

function bindEvents() {
  dom.studentIdInput.addEventListener("input", onTopProfileInput);
  dom.degreeTrackInput.addEventListener("change", onTopProfileInput);

  dom.searchInput.addEventListener("input", onSearchInput);
  dom.majorSummaryCards.addEventListener("click", onMajorSummaryClick);

  dom.addMajorBtn.addEventListener("click", openMajorDialog);
  dom.addTermBtn.addEventListener("click", openTermDialog);
  dom.addCourseRowBtn.addEventListener("click", onAddCourseRowClick);
  dom.createMajorBtn.addEventListener("click", onCreateMajorClick);
  dom.createTermBtn.addEventListener("click", onCreateTermClick);

  dom.cancelMajorBtn.addEventListener("click", function () {
    closeDialog(dom.majorDialog);
  });
  dom.cancelTermBtn.addEventListener("click", function () {
    closeDialog(dom.termDialog);
  });
  dom.cancelCourseBtn.addEventListener("click", function () {
    closeDialog(dom.courseDialog);
  });

  dom.majorForm.addEventListener("submit", onMajorFormSubmit);
  dom.termForm.addEventListener("submit", onTermFormSubmit);
  dom.courseForm.addEventListener("submit", onCourseFormSubmit);
  dom.courseManageRows.addEventListener("input", onCourseManageRowsChange);
  dom.courseManageRows.addEventListener("change", onCourseManageRowsChange);
  dom.courseManageRows.addEventListener("click", onCourseManageRowsClick);
  dom.majorManageList.addEventListener("click", onMajorManageClick);
  dom.termManageList.addEventListener("click", onTermManageClick);

  document.body.addEventListener("click", onBodyClick);

}

function fetchState() {
  return fetch(API_STATE, { cache: "no-store" }).then(function (resp) {
    if (!resp.ok) {
      throw new Error("state load failed");
    }
    return resp.json();
  });
}

function bootstrap() {
  bindEvents();

  fetchState()
    .then(function (payload) {
      state = normalizeState(payload);
      buildIndices();
      renderFull();
      setStatus("상태 파일 로드 완료", false);
    })
    .catch(function () {
      state = defaultState();
      buildIndices();
      renderFull();
      setStatus("상태 파일 로드 실패. 기본 상태로 시작합니다.", true);
      markDirty("bootstrap-default", true);
    });
}

bootstrap();
