"use strict";

var API_STATE = "/api/state";
var SAVE_COALESCE_MS = 200;
var RENDER_COALESCE_MS = 120;

var DEGREE_TRACKS = ["MS", "PhD", "MSPhD"];
var EVALUATIONS = ["GRADE", "P/NP"];
var COMPLETION_TYPES = ["일반", "핵심", "심화"];
var GRADE_CHOICES = {
  GRADE: ["A+", "A0", "B+", "B0", "C+", "C0", "D+", "D0", "F", "미공개"],
  "P/NP": ["P", "NP", "미공개"],
};

var state = null;
var indices = null;

var runtime = {
  saveTimer: null,
  saveInFlight: false,
  dirty: false,
  dirtyReason: "",
  renderTimer: null,
  pendingRender: null,
  courseManageOriginalUids: [],
  memoEditingMajorIds: new Set(),
};

var dom = {
  statusMessage: document.getElementById("statusMessage"),
  studentIdInput: document.getElementById("studentIdInput"),
  degreeTrackInput: document.getElementById("degreeTrackInput"),
  searchInput: document.getElementById("searchInput"),
  addMajorBtn: document.getElementById("addMajorBtn"),
  addTermBtn: document.getElementById("addTermBtn"),
  majorSummaryCards: document.getElementById("majorSummaryCards"),
  termManageBoardPanel: document.getElementById("termManageBoardPanel"),
  termsBoard: document.getElementById("termsBoard"),
  majorsBoard: document.getElementById("majorsBoard"),
  timelineSummary: document.getElementById("timelineSummary"),
  timelineTableBody: document.querySelector("#timelineTable tbody"),

  majorDialog: document.getElementById("majorDialog"),
  majorForm: document.getElementById("majorForm"),
  majorManageList: document.getElementById("majorManageList"),
  majorNameInput: document.getElementById("majorNameInput"),
  majorMinCreditInput: document.getElementById("majorMinCreditInput"),
  createMajorBtn: document.getElementById("createMajorBtn"),
  cancelMajorBtn: document.getElementById("cancelMajorBtn"),

  termDialog: document.getElementById("termDialog"),
  termForm: document.getElementById("termForm"),
  termManageList: document.getElementById("termManageList"),
  termYearSelect: document.getElementById("termYearSelect"),
  termSemesterSelect: document.getElementById("termSemesterSelect"),
  createTermBtn: document.getElementById("createTermBtn"),
  cancelTermBtn: document.getElementById("cancelTermBtn"),

  courseDialog: document.getElementById("courseDialog"),
  courseForm: document.getElementById("courseForm"),
  courseDialogTitle: document.getElementById("courseDialogTitle"),
  courseTermContextInput: document.getElementById("courseTermContextInput"),
  courseManageRows: document.getElementById("courseManageRows"),
  addCourseRowBtn: document.getElementById("addCourseRowBtn"),
  submitCourseBtn: document.getElementById("submitCourseBtn"),
  cancelCourseBtn: document.getElementById("cancelCourseBtn"),
};

function defaultState() {
  return {
    schema_version: "2.1",
    user_profile: {
      student_id: "",
      degree_track: "MS",
    },
    majors: [],
    terms: [],
    courses: [],
    ui_state: {
      search_query: "",
      collapsed_sections: [],
    },
  };
}

function text(value, fallback) {
  if (value === null || value === undefined || value === "") {
    return fallback || "";
  }
  return String(value).trim();
}

function num(value, fallback) {
  var n = Number(value);
  if (!Number.isFinite(n)) {
    return Number.isFinite(fallback) ? fallback : 0;
  }
  return n;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatNumber(value) {
  var n = num(value, 0);
  if (Number.isInteger(n)) {
    return String(n);
  }
  return n.toFixed(2).replace(/\.00$/, "");
}

function normalizeEvaluation(value) {
  var evaluation = text(value, "GRADE").toUpperCase();
  if (EVALUATIONS.indexOf(evaluation) < 0) {
    return "GRADE";
  }
  return evaluation;
}

function gradeOptionsForEvaluation(evaluation) {
  return GRADE_CHOICES[normalizeEvaluation(evaluation)].slice();
}

function normalizeLetterGrade(value, evaluation) {
  var grade = text(value).toUpperCase();
  var allowed = gradeOptionsForEvaluation(evaluation);
  if (allowed.indexOf(grade) >= 0) {
    return grade;
  }
  return "";
}

function normalizeCompletionType(value) {
  var type = text(value);
  if (type === "기본") {
    return "일반";
  }
  if (COMPLETION_TYPES.indexOf(type) >= 0) {
    return type;
  }
  return "일반";
}

function formatMajorTitle(major) {
  var stats = computeMajorStats(major.program_id);
  return major.program_name + " (수강학점 " + formatNumber(stats.earned) + " / " + formatNumber(stats.required) + ")";
}

function formatTermLabel(label) {
  var raw = text(label);
  if (!raw) {
    return "";
  }
  if (raw.indexOf("학기") >= 0) {
    return raw;
  }
  return raw + "학기";
}

function setStatus(message, isError) {
  dom.statusMessage.textContent = message;
  dom.statusMessage.classList.toggle("error", Boolean(isError));
}

function isValidTermId(termId) {
  return /^\d{4}-(1|2)$/.test(termId);
}

function termSortKey(termId) {
  var match = /^(\d{4})-(1|2)$/.exec(termId);
  if (!match) {
    return 999990;
  }
  return Number(match[1]) * 10 + Number(match[2]);
}

function nextMajorId() {
  var used = new Set(
    state.majors.map(function (major) {
      return text(major.program_id);
    })
  );
  for (var idx = 1; idx < 10000; idx += 1) {
    var candidate = "major-" + idx;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return "major-" + Date.now().toString(36);
}

function makeCourseUid() {
  return "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function normalizeState(raw) {
  var base = defaultState();
  var src = raw && typeof raw === "object" ? raw : {};

  var profile = src.user_profile && typeof src.user_profile === "object" ? src.user_profile : {};
  var degree = text(profile.degree_track, "MS");
  if (DEGREE_TRACKS.indexOf(degree) < 0) {
    degree = "MS";
  }

  base.user_profile = {
    student_id: text(profile.student_id),
    degree_track: degree,
  };

  var majorIds = new Set();
  base.majors = (Array.isArray(src.majors) ? src.majors : [])
    .filter(function (item) {
      return item && typeof item === "object";
    })
    .map(function (item, idx) {
      var candidate = text(item.program_id) || "major-" + (idx + 1);
      if (majorIds.has(candidate)) {
        candidate = candidate + "-" + (idx + 1);
        while (majorIds.has(candidate)) {
          candidate = candidate + "-x";
        }
      }
      majorIds.add(candidate);
      return {
        program_id: candidate,
        program_name: text(item.program_name) || candidate,
        min_required_credits: num(item.min_required_credits, 0),
        memo: item.memo === null || item.memo === undefined ? "" : String(item.memo),
        display_order: idx + 1,
      };
    });

  base.majors.sort(function (a, b) {
    return num(a.display_order, 0) - num(b.display_order, 0);
  });

  var terms = [];
  var termSet = new Set();
  (Array.isArray(src.terms) ? src.terms : []).forEach(function (term) {
    if (!term || typeof term !== "object") {
      return;
    }
    var termId = text(term.term_id);
    if (!isValidTermId(termId) || termSet.has(termId)) {
      return;
    }
    termSet.add(termId);
    terms.push({
      term_id: termId,
      label: text(term.label) || termId,
      kind: "dated",
      sort_key: termSortKey(termId),
    });
  });

  terms.sort(function (a, b) {
    return num(a.sort_key, 0) - num(b.sort_key, 0);
  });
  base.terms = terms;

  var validTermIds = new Set(
    terms.map(function (t) {
      return t.term_id;
    })
  );
  var validMajorIds = new Set(
    base.majors.map(function (m) {
      return m.program_id;
    })
  );

  var dedupe = new Map();
  (Array.isArray(src.courses) ? src.courses : []).forEach(function (course, idx) {
    if (!course || typeof course !== "object") {
      return;
    }
    var courseCode = text(course.course_code).toUpperCase();
    if (!courseCode) {
      return;
    }
    var termId = text(course.term_id);
    if (!validTermIds.has(termId)) {
      return;
    }
    var key = courseCode + "|" + termId;
    var evaluation = normalizeEvaluation(course.evaluation);

    var majorLinks = Array.isArray(course.major_links)
      ? course.major_links
          .map(function (item) {
            return text(item);
          })
          .filter(function (item) {
            return item && validMajorIds.has(item);
          })
      : [];

    var normalized = {
      course_uid: text(course.course_uid) || "c_" + (idx + 1),
      course_code: courseCode,
      course_name: text(course.course_name) || courseCode,
      completion_type: normalizeCompletionType(course.completion_type),
      credits: num(course.credits, 0),
      evaluation: evaluation,
      letter_grade: normalizeLetterGrade(course.letter_grade, evaluation),
      term_id: termId,
      major_links: Array.from(new Set(majorLinks)),
      retake_group_key: courseCode,
      retake_role: "latest",
    };

    if (!dedupe.has(key)) {
      dedupe.set(key, normalized);
      return;
    }

    var existing = dedupe.get(key);
    existing.major_links = Array.from(new Set(existing.major_links.concat(normalized.major_links)));
  });

  base.courses = Array.from(dedupe.values());

  var ui = src.ui_state && typeof src.ui_state === "object" ? src.ui_state : {};
  base.ui_state = {
    search_query: text(ui.search_query),
    collapsed_sections: Array.isArray(ui.collapsed_sections)
      ? ui.collapsed_sections
          .map(function (item) {
            return text(item);
          })
          .filter(Boolean)
      : [],
  };

  recomputeRetakeRoles(base.courses, base.terms);
  return base;
}

function recomputeRetakeRoles(courses, terms) {
  var termOrder = new Map();
  terms.forEach(function (term) {
    termOrder.set(term.term_id, num(term.sort_key, 999999));
  });

  var groups = new Map();
  courses.forEach(function (course) {
    var key = text(course.course_code).toUpperCase();
    course.retake_group_key = key;
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(course);
  });

  groups.forEach(function (items) {
    items.sort(function (a, b) {
      var aKey = termOrder.has(a.term_id) ? termOrder.get(a.term_id) : 999999;
      var bKey = termOrder.has(b.term_id) ? termOrder.get(b.term_id) : 999999;
      if (aKey !== bKey) {
        return aKey - bKey;
      }
      return text(a.course_uid).localeCompare(text(b.course_uid));
    });
    items.forEach(function (item) {
      item.retake_role = "previous";
    });
    if (items.length > 0) {
      items[items.length - 1].retake_role = "latest";
    }
  });
}

function dedupeCoursesByIdentity() {
  var dedupe = new Map();
  state.courses.forEach(function (course) {
    var key = course.course_code + "|" + course.term_id;
    if (!dedupe.has(key)) {
      dedupe.set(key, course);
      return;
    }
    var existing = dedupe.get(key);
    existing.major_links = Array.from(new Set(existing.major_links.concat(course.major_links)));
  });
  state.courses = Array.from(dedupe.values());
}

function compareCourseInTerm(a, b) {
  var byCode = text(a.course_code).localeCompare(text(b.course_code));
  if (byCode !== 0) {
    return byCode;
  }
  return text(a.course_name).localeCompare(text(b.course_name));
}

function buildIndices() {
  var termMap = new Map();
  state.terms.forEach(function (term) {
    termMap.set(term.term_id, term);
  });

  var majorNameMap = new Map();
  state.majors.forEach(function (major) {
    majorNameMap.set(major.program_id, major.program_name);
  });

  var courseByUid = new Map();
  var coursesByMajorTerm = new Map();
  var coursesByTerm = new Map();
  var retakeGroupCounts = new Map();

  state.courses.forEach(function (course) {
    courseByUid.set(course.course_uid, course);
    var retakeKey = text(course.retake_group_key).toUpperCase();
    if (retakeKey) {
      retakeGroupCounts.set(retakeKey, (retakeGroupCounts.get(retakeKey) || 0) + 1);
    }

    if (!coursesByTerm.has(course.term_id)) {
      coursesByTerm.set(course.term_id, []);
    }
    coursesByTerm.get(course.term_id).push(course);

    course.major_links.forEach(function (majorId) {
      var key = majorId + "|" + course.term_id;
      if (!coursesByMajorTerm.has(key)) {
        coursesByMajorTerm.set(key, []);
      }
      coursesByMajorTerm.get(key).push(course);
    });
  });

  coursesByMajorTerm.forEach(function (list) {
    list.sort(compareCourseInTerm);
  });
  coursesByTerm.forEach(function (list) {
    list.sort(compareCourseInTerm);
  });

  var timelineCourses = state.courses.slice().sort(function (a, b) {
    var aTerm = termMap.has(a.term_id) ? termMap.get(a.term_id) : null;
    var bTerm = termMap.has(b.term_id) ? termMap.get(b.term_id) : null;
    var aSort = aTerm ? num(aTerm.sort_key, 999999) : 999999;
    var bSort = bTerm ? num(bTerm.sort_key, 999999) : 999999;
    if (aSort !== bSort) {
      return aSort - bSort;
    }
    return compareCourseInTerm(a, b);
  });

  indices = {
    termMap: termMap,
    majorNameMap: majorNameMap,
    courseByUid: courseByUid,
    coursesByMajorTerm: coursesByMajorTerm,
    coursesByTerm: coursesByTerm,
    retakeGroupCounts: retakeGroupCounts,
    timelineCourses: timelineCourses,
  };
}

function majorById(programId) {
  return state.majors.find(function (major) {
    return major.program_id === programId;
  });
}

function majorName(programId) {
  return indices.majorNameMap.has(programId) ? indices.majorNameMap.get(programId) : programId;
}

function sortedTerms() {
  return state.terms.slice().sort(function (a, b) {
    return num(a.sort_key, 999999) - num(b.sort_key, 999999);
  });
}

function normalizeSearchText(value) {
  return text(value).toLowerCase().replace(/\s+/g, "");
}

function matchesSearch(course) {
  var q = normalizeSearchText(state.ui_state.search_query);
  if (!q) {
    return true;
  }

  var candidates = [
    text(course.course_code),
    text(course.course_name),
    text(course.completion_type),
  ];

  return candidates.some(function (candidate) {
    return normalizeSearchText(candidate).indexOf(q) >= 0;
  });
}

function coursesForMajorAndTerm(programId, termId) {
  var key = programId + "|" + termId;
  var list = indices.coursesByMajorTerm.has(key) ? indices.coursesByMajorTerm.get(key) : [];
  if (!state.ui_state.search_query) {
    return list;
  }
  return list.filter(matchesSearch);
}

function coursesForTerm(termId) {
  return indices.coursesByTerm.has(termId) ? indices.coursesByTerm.get(termId).slice() : [];
}

function computeMajorStats(programId) {
  var major = majorById(programId);
  var required = major ? num(major.min_required_credits, 0) : 0;
  var earned = 0;

  state.courses.forEach(function (course) {
    if (course.major_links.indexOf(programId) < 0) {
      return;
    }
    if (course.retake_role !== "latest") {
      return;
    }
    earned += num(course.credits, 0);
  });

  return {
    required: required,
    earned: earned,
  };
}

function isMajorAchieved(programId) {
  var stats = computeMajorStats(programId);
  return stats.required > 0 && stats.earned >= stats.required;
}

