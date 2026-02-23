"use strict";

function scheduleSave(delayMs) {
  if (runtime.saveTimer) {
    window.clearTimeout(runtime.saveTimer);
    runtime.saveTimer = null;
  }

  runtime.saveTimer = window.setTimeout(function () {
    runtime.saveTimer = null;
    flushSave();
  }, Math.max(0, delayMs));
}

function markDirty(reason, immediate) {
  runtime.dirty = true;
  runtime.dirtyReason = reason || runtime.dirtyReason || "update";
  scheduleSave(immediate ? 0 : SAVE_COALESCE_MS);
}

function flushSave() {
  if (runtime.saveInFlight || !runtime.dirty) {
    return;
  }

  runtime.saveInFlight = true;
  runtime.dirty = false;
  var reason = runtime.dirtyReason || "update";

  setStatus("저장 중... (" + reason + ")", false);

  fetch(API_STATE, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(state),
  })
    .then(function (resp) {
      if (!resp.ok) {
        return resp.text().then(function (body) {
          throw new Error(body || "state save failed");
        });
      }
      return resp.json();
    })
    .then(function (payload) {
      var savedAt = text(payload.saved_at);
      if (payload && payload.unchanged) {
        setStatus("저장됨(변경 없음)" + (savedAt ? " · " + savedAt : ""), false);
      } else {
        setStatus("저장됨" + (savedAt ? " · " + savedAt : ""), false);
      }
    })
    .catch(function (err) {
      runtime.dirty = true;
      setStatus("저장 실패: " + err, true);
    })
    .finally(function () {
      runtime.saveInFlight = false;
      if (runtime.dirty) {
        scheduleSave(SAVE_COALESCE_MS);
      }
    });
}

function closeDialog(dialog) {
  if (dialog && typeof dialog.close === "function") {
    dialog.close();
  }
}

function ensureValidLetterGrade(payload) {
  if (!payload.letter_grade) {
    return false;
  }
  var allowed = gradeOptionsForEvaluation(payload.evaluation);
  return allowed.indexOf(payload.letter_grade) >= 0;
}

function refillRowLetterGradeOptions(row, defaultGrade) {
  var evaluationInput = row.querySelector(".cm-evaluation");
  var letterGradeInput = row.querySelector(".cm-grade");
  if (!(evaluationInput instanceof HTMLSelectElement) || !(letterGradeInput instanceof HTMLSelectElement)) {
    return;
  }

  var selectedEvaluation = normalizeEvaluation(evaluationInput.value);
  var allowed = gradeOptionsForEvaluation(selectedEvaluation);
  var normalizedDefault = normalizeLetterGrade(defaultGrade, selectedEvaluation);
  letterGradeInput.innerHTML = "";

  var empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "성적";
  letterGradeInput.appendChild(empty);

  allowed.forEach(function (grade) {
    var option = document.createElement("option");
    option.value = grade;
    option.textContent = grade;
    letterGradeInput.appendChild(option);
  });

  letterGradeInput.value = normalizedDefault;
}

function rowCourseKey(row, termId) {
  var codeInput = row.querySelector(".cm-code");
  var code = text(codeInput instanceof HTMLInputElement ? codeInput.value : "").toUpperCase();
  if (!code) {
    return "";
  }
  return code + "|" + text(termId);
}

function rawCoursesForTerm(termId) {
  return indices.coursesByTerm.has(termId) ? indices.coursesByTerm.get(termId).slice() : [];
}

function countCoursesInMajor(programId) {
  return state.courses.filter(function (course) {
    return course.major_links.indexOf(programId) >= 0;
  }).length;
}

function countCoursesInTerm(termId) {
  return state.courses.filter(function (course) {
    return course.term_id === termId;
  }).length;
}

function renderMajorManageList() {
  dom.majorManageList.innerHTML = "";
  if (state.majors.length === 0) {
    var empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "등록된 전공이 없습니다.";
    dom.majorManageList.appendChild(empty);
    return;
  }

  state.majors.forEach(function (major) {
    var row = document.createElement("div");
    row.className = "manage-row";
    row.innerHTML =
      "<input type=\"text\" class=\"manage-input major-name\" value=\"" +
      escapeHtml(major.program_name) +
      "\" data-major-id=\"" +
      escapeHtml(major.program_id) +
      "\" />" +
      "<input type=\"number\" min=\"0\" step=\"0.5\" class=\"manage-input major-min\" value=\"" +
      escapeHtml(String(num(major.min_required_credits, 0))) +
      "\" data-major-id=\"" +
      escapeHtml(major.program_id) +
      "\" />" +
      "<span class=\"manage-meta\">과목 " +
      escapeHtml(String(countCoursesInMajor(major.program_id))) +
      "개</span>" +
      "<button type=\"button\" class=\"mini-btn\" data-action=\"save-major-row\" data-major-id=\"" +
      escapeHtml(major.program_id) +
      "\">저장</button>" +
      "<button type=\"button\" class=\"mini-btn danger-mini\" data-action=\"delete-major-row\" data-major-id=\"" +
      escapeHtml(major.program_id) +
      "\">삭제</button>";
    dom.majorManageList.appendChild(row);
  });
}

function renderTermManageList() {
  dom.termManageList.innerHTML = "";
  var terms = sortedTerms();
  if (terms.length === 0) {
    var empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "등록된 학기가 없습니다.";
    dom.termManageList.appendChild(empty);
    return;
  }

  terms.forEach(function (term) {
    var row = document.createElement("div");
    row.className = "manage-row";
    row.innerHTML =
      "<span class=\"manage-meta term-label\">" +
      escapeHtml(term.label) +
      "</span>" +
      "<span class=\"manage-meta\">과목 " +
      escapeHtml(String(countCoursesInTerm(term.term_id))) +
      "개</span>" +
      "<button type=\"button\" class=\"mini-btn danger-mini\" data-action=\"delete-term-row\" data-term-id=\"" +
      escapeHtml(term.term_id) +
      "\">삭제</button>";
    dom.termManageList.appendChild(row);
  });
}

function clearCourseRowFieldErrors(row) {
  row.querySelectorAll(".field-error").forEach(function (field) {
    field.classList.remove("field-error");
  });
}

function setFieldError(field, enabled) {
  if (!field) {
    return;
  }
  field.classList.toggle("field-error", Boolean(enabled));
}

function openMajorDialog() {
  dom.majorNameInput.value = "";
  dom.majorMinCreditInput.value = "0";
  renderMajorManageList();
  dom.majorDialog.showModal();
}

function openTermDialog() {
  var nowYear = new Date().getFullYear();
  if (nowYear < 2025) {
    nowYear = 2025;
  }
  if (nowYear > 2030) {
    nowYear = 2030;
  }
  dom.termYearSelect.value = String(nowYear);
  dom.termSemesterSelect.value = "1";
  renderTermManageList();
  dom.termDialog.showModal();
}

function selectedMajorIdsFromRow(row) {
  return Array.from(row.querySelectorAll(".cm-major-link"))
    .filter(function (input) {
      return input instanceof HTMLInputElement && input.checked;
    })
    .map(function (input) {
      return text(input.value);
    })
    .filter(function (majorId) {
      return Boolean(majorById(majorId));
    });
}

function refreshMajorPickerSummary(row) {
  var summary = row.querySelector(".cm-major-summary");
  if (!(summary instanceof HTMLElement)) {
    return;
  }
  var majorIds = selectedMajorIdsFromRow(row);
  if (majorIds.length === 0) {
    summary.textContent = "연결된 전공 선택";
    return;
  }
  if (majorIds.length === 1) {
    summary.textContent = majorName(majorIds[0]);
    return;
  }
  summary.textContent = "연결된 전공 " + majorIds.length + "개";
}

function updateMajorPickerSelectionStyles(row) {
  row.querySelectorAll(".cm-major-option").forEach(function (option) {
    if (!(option instanceof HTMLElement)) {
      return;
    }
    var checkbox = option.querySelector(".cm-major-link");
    var checked = checkbox instanceof HTMLInputElement && checkbox.checked;
    option.classList.toggle("is-selected", checked);
  });
}

function setMajorPickerError(row, enabled) {
  var picker = row.querySelector(".cm-major-picker");
  if (!(picker instanceof HTMLElement)) {
    return;
  }
  picker.classList.toggle("field-error", Boolean(enabled));
}

function createCourseManageRow(course) {
  var row = document.createElement("div");
  row.className = "course-manage-row";
  var originalCourseUid = course ? text(course.course_uid) : "";
  row.dataset.courseUid = originalCourseUid;
  var normalizedCompletionType = normalizeCompletionType(course ? text(course.completion_type) : "일반");
  var completionTypeOptionsHtml = COMPLETION_TYPES.map(function (type) {
    return (
      "<option value=\"" +
      escapeHtml(type) +
      "\"" +
      (type === normalizedCompletionType ? " selected" : "") +
      ">" +
      escapeHtml(type) +
      "</option>"
    );
  }).join("");
  var selectedMajorIds = course && Array.isArray(course.major_links) ? course.major_links.map(text) : [];
  var majorOptionsHtml = state.majors
    .map(function (major) {
      var selected = selectedMajorIds.indexOf(major.program_id) >= 0;
      return (
        "<label class=\"cm-major-option\">" +
        "<input type=\"checkbox\" class=\"cm-major-link\" value=\"" +
        escapeHtml(major.program_id) +
        "\"" +
        (selected ? " checked" : "") +
        " />" +
        "<span>" +
        escapeHtml(major.program_name) +
        "</span>" +
        "</label>"
      );
    })
    .join("");

  row.innerHTML =
    "<input type=\"text\" class=\"manage-input cm-code\" placeholder=\"학수번호\" value=\"" +
    escapeHtml(course ? text(course.course_code) : "") +
    "\" />" +
    "<input type=\"text\" class=\"manage-input cm-name\" placeholder=\"교과목명\" value=\"" +
    escapeHtml(course ? text(course.course_name) : "") +
    "\" />" +
    "<select class=\"manage-input cm-type\">" +
    completionTypeOptionsHtml +
    "</select>" +
    "<input type=\"number\" min=\"0\" step=\"0.5\" class=\"manage-input cm-credits\" placeholder=\"학점\" value=\"" +
    escapeHtml(course ? formatNumber(course.credits) : "") +
    "\" />" +
    "<select class=\"manage-input cm-evaluation\">" +
    "<option value=\"GRADE\">GRADE</option>" +
    "<option value=\"P/NP\">P/NP</option>" +
    "</select>" +
    "<select class=\"manage-input cm-grade\"></select>" +
    "<details class=\"cm-major-picker\"><summary class=\"cm-major-summary\">연결된 전공 선택</summary><div class=\"cm-major-options\">" +
    majorOptionsHtml +
    "</div></details>" +
    "<button type=\"button\" class=\"mini-btn danger-mini\" data-action=\"remove-course-row\">과목 삭제</button>";

  var evaluationInput = row.querySelector(".cm-evaluation");
  if (evaluationInput instanceof HTMLSelectElement) {
    evaluationInput.value = course ? normalizeEvaluation(course.evaluation) : "GRADE";
  }
  refillRowLetterGradeOptions(row, course ? text(course.letter_grade) : "");
  refreshMajorPickerSummary(row);
  updateMajorPickerSelectionStyles(row);
  return row;
}

function addCourseManageRow(course) {
  dom.courseManageRows.appendChild(createCourseManageRow(course || null));
}

function renderCourseManageRows(courses) {
  dom.courseManageRows.innerHTML = "";
  courses
    .slice()
    .sort(compareCourseInTerm)
    .forEach(function (course) {
    addCourseManageRow(course);
    });
  if (courses.length === 0) {
    addCourseManageRow(null);
  }
}

function openCourseManageDialog(termId) {
  if (!isValidTermId(termId)) {
    window.alert("학기 정보를 찾을 수 없습니다.");
    return;
  }

  dom.courseTermContextInput.value = text(termId);
  var term = indices.termMap.has(termId) ? indices.termMap.get(termId) : null;
  dom.courseDialogTitle.textContent = "과목 관리 · " + formatTermLabel(term ? term.label : termId);

  var initialRows = rawCoursesForTerm(termId);
  runtime.courseManageOriginalUids = initialRows.map(function (course) {
    return text(course.course_uid);
  });
  renderCourseManageRows(initialRows);
  dom.courseDialog.showModal();
}

function rebuildAndRender(level) {
  dedupeCoursesByIdentity();
  recomputeRetakeRoles(state.courses, state.terms);
  buildIndices();
  requestRender(level || "full");
}

function addMajor(name, minCredits) {
  var majorNameValue = text(name);
  if (!majorNameValue) {
    window.alert("전공명을 입력해 주세요.");
    return;
  }
  state.majors.push({
    program_id: nextMajorId(),
    program_name: majorNameValue,
    min_required_credits: num(minCredits, 0),
    memo: "",
    display_order: state.majors.length + 1,
  });
  rebuildAndRender("full");
  markDirty("add-major", true);
}

function updateMajor(programId, name, minCredits) {
  var major = majorById(programId);
  if (!major) {
    return;
  }
  var nextName = text(name);
  if (!nextName) {
    window.alert("전공명을 입력해 주세요.");
    return;
  }
  major.program_name = nextName;
  major.min_required_credits = num(minCredits, 0);
  rebuildAndRender("full");
  markDirty("update-major", true);
}

function removeMajor(programId) {
  var major = majorById(programId);
  if (!major) {
    return;
  }
  if (!window.confirm("전공 '" + major.program_name + "'을 삭제하시겠습니까?")) {
    return;
  }

  state.majors = state.majors.filter(function (item) {
    return item.program_id !== programId;
  });
  state.majors.forEach(function (item, idx) {
    item.display_order = idx + 1;
  });

  state.courses.forEach(function (course) {
    course.major_links = course.major_links.filter(function (id) {
      return id !== programId;
    });
  });
  state.courses = state.courses.filter(function (course) {
    return course.major_links.length > 0;
  });

  state.ui_state.collapsed_sections = (state.ui_state.collapsed_sections || []).filter(function (key) {
    return key.indexOf(programId + "|") !== 0 && key !== "major::" + programId;
  });

  rebuildAndRender("full");
  markDirty("delete-major", true);
}

function addTerm(yearValue, semesterValue) {
  var year = Number(yearValue);
  var semester = text(semesterValue);
  if (!Number.isInteger(year) || year < 2025 || year > 2030 || (semester !== "1" && semester !== "2")) {
    window.alert("연도(2025~2030)와 학기(1/2)를 선택해 주세요.");
    return;
  }
  var termIdValue = String(year) + "-" + semester;
  if (state.terms.some(function (term) {
    return term.term_id === termIdValue;
  })) {
    window.alert("이미 존재하는 학기입니다.");
    return;
  }

  state.terms.push({
    term_id: termIdValue,
    label: termIdValue,
    kind: "dated",
    sort_key: termSortKey(termIdValue),
  });

  state.terms.sort(function (a, b) {
    return num(a.sort_key, 0) - num(b.sort_key, 0);
  });

  rebuildAndRender("full");
  markDirty("add-term", true);
}

function removeTerm(termId, options) {
  var opts = options && typeof options === "object" ? options : {};
  var attachedCount = countCoursesInTerm(termId);
  var forceDelete = Boolean(opts.force);

  if (!forceDelete && attachedCount > 0) {
    var proceedWarning = window.confirm(
      "학기 '" + termId + "'에는 과목 " + attachedCount + "개가 연결되어 있습니다.\n강제 삭제 절차를 진행하시겠습니까?"
    );
    if (!proceedWarning) {
      return;
    }
    var proceedForce = window.confirm(
      "강제 삭제를 진행하면 해당 학기의 과목 " + attachedCount + "개가 모두 삭제됩니다.\n계속하시겠습니까?"
    );
    if (!proceedForce) {
      return;
    }
    forceDelete = true;
  } else if (!window.confirm("학기 '" + termId + "'를 삭제하시겠습니까?")) {
    return;
  }

  if (forceDelete && attachedCount > 0) {
    state.courses = state.courses.filter(function (course) {
      return course.term_id !== termId;
    });
  }

  state.terms = state.terms.filter(function (term) {
    return term.term_id !== termId;
  });
  state.ui_state.collapsed_sections = (state.ui_state.collapsed_sections || []).filter(function (key) {
    return key.indexOf("|" + termId) < 0 && key !== "term-manage::" + termId;
  });

  rebuildAndRender("full");
  markDirty("remove-term", true);
}

function buildCoursePayloadFromRow(row, termId) {
  clearCourseRowFieldErrors(row);

  var codeInput = row.querySelector(".cm-code");
  var nameInput = row.querySelector(".cm-name");
  var typeInput = row.querySelector(".cm-type");
  var creditsInput = row.querySelector(".cm-credits");
  var evaluationInput = row.querySelector(".cm-evaluation");
  var gradeInput = row.querySelector(".cm-grade");

  var rawCode = text(codeInput instanceof HTMLInputElement ? codeInput.value : "").toUpperCase();
  var rawName = text(nameInput instanceof HTMLInputElement ? nameInput.value : "");
  var rawType = text(typeInput instanceof HTMLSelectElement ? typeInput.value : "");
  var rawCredits = text(creditsInput instanceof HTMLInputElement ? creditsInput.value : "");
  var rawGrade = text(gradeInput instanceof HTMLSelectElement ? gradeInput.value : "");
  var majorLinks = selectedMajorIdsFromRow(row);
  var courseUid = text(row.dataset.courseUid);

  if (!courseUid && !rawCode && !rawName && !rawCredits && !rawGrade && majorLinks.length === 0) {
    return null;
  }

  var evaluation = normalizeEvaluation(evaluationInput instanceof HTMLSelectElement ? evaluationInput.value : "GRADE");
  var payload = {
    course_uid: courseUid,
    course_code: rawCode,
    course_name: rawName,
    completion_type: normalizeCompletionType(rawType),
    credits: num(rawCredits, 0),
    evaluation: evaluation,
    letter_grade: normalizeLetterGrade(gradeInput instanceof HTMLSelectElement ? gradeInput.value : "", evaluation),
    term_id: termId,
    major_links: majorLinks,
  };

  var missing = false;
  if (!payload.course_code) {
    setFieldError(codeInput, true);
    missing = true;
  }
  if (!payload.course_name) {
    setFieldError(nameInput, true);
    missing = true;
  }
  if (!(typeInput instanceof HTMLSelectElement) || !payload.completion_type) {
    setFieldError(typeInput, true);
    missing = true;
  }
  if (!(creditsInput instanceof HTMLInputElement) || !text(creditsInput.value)) {
    setFieldError(creditsInput, true);
    missing = true;
  }
  if (!(evaluationInput instanceof HTMLSelectElement) || !text(evaluationInput.value)) {
    setFieldError(evaluationInput, true);
    missing = true;
  }
  if (!(gradeInput instanceof HTMLSelectElement) || !payload.letter_grade) {
    setFieldError(gradeInput, true);
    missing = true;
  }
  if (payload.major_links.length === 0) {
    setMajorPickerError(row, true);
    missing = true;
  }
  if (missing) {
    throw new Error("필수 항목을 확인해 주세요.");
  }
  if (!ensureValidLetterGrade(payload)) {
    throw new Error("평가기준에 맞는 성적을 선택해 주세요.");
  }
  return payload;
}

function removeCourseByUid(courseUid) {
  var normalizedCourseUid = text(courseUid);
  if (!normalizedCourseUid) {
    return;
  }
  state.courses = state.courses.filter(function (item) {
    return text(item.course_uid) !== normalizedCourseUid;
  });
}

function saveCourseManageRows() {
  var termId = text(dom.courseTermContextInput.value);
  if (!isValidTermId(termId)) {
    throw new Error("과목 관리 컨텍스트가 유효하지 않습니다.");
  }

  var rows = Array.from(dom.courseManageRows.querySelectorAll(".course-manage-row"));
  var payloads = [];
  var seenKeys = new Set();
  var seenUids = new Set();

  rows.forEach(function (row) {
    var payload = buildCoursePayloadFromRow(row, termId);
    if (!payload) {
      return;
    }
    var dedupeKey = rowCourseKey(row, payload.term_id);
    if (seenKeys.has(dedupeKey)) {
      setFieldError(row.querySelector(".cm-code"), true);
      throw new Error("같은 학기에 동일 학수번호를 중복 입력할 수 없습니다.");
    }
    seenKeys.add(dedupeKey);
    if (payload.course_uid) {
      if (seenUids.has(payload.course_uid)) {
        setFieldError(row.querySelector(".cm-code"), true);
        throw new Error("같은 학기에 동일 학수번호를 중복 입력할 수 없습니다.");
      }
      seenUids.add(payload.course_uid);
    }
    payloads.push(payload);
  });

  runtime.courseManageOriginalUids.forEach(function (courseUid) {
    if (!seenUids.has(courseUid)) {
      removeCourseByUid(courseUid);
    }
  });

  payloads.forEach(function (payload) {
    if (payload.course_uid) {
      updateCourse(payload.course_uid, payload);
    } else {
      addCourse(payload);
    }
  });

  rebuildAndRender("full");
  markDirty("manage-courses", true);
}

function addCourse(payload) {
  state.courses.push({
    course_uid: makeCourseUid(),
    course_code: payload.course_code,
    course_name: payload.course_name,
    completion_type: payload.completion_type,
    credits: payload.credits,
    evaluation: payload.evaluation,
    letter_grade: payload.letter_grade,
    term_id: payload.term_id,
    major_links: Array.from(new Set(payload.major_links || [])),
    retake_group_key: payload.course_code,
    retake_role: "latest",
  });
}

function updateCourse(courseUid, payload) {
  var course = indices.courseByUid.has(courseUid) ? indices.courseByUid.get(courseUid) : null;
  if (!course) {
    throw new Error("수정할 과목을 찾을 수 없습니다.");
  }

  course.course_code = payload.course_code;
  course.course_name = payload.course_name;
  course.completion_type = payload.completion_type;
  course.credits = payload.credits;
  course.evaluation = payload.evaluation;
  course.letter_grade = payload.letter_grade;
  course.term_id = payload.term_id;
  course.major_links = Array.from(new Set(payload.major_links || []));
  course.retake_group_key = payload.course_code;
}

