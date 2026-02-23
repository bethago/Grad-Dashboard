import json
import threading
import time
from pathlib import Path
from typing import Any, Dict, List

CURRENT_SCHEMA_VERSION = "2.1"
DEFAULT_STATE_RELATIVE = Path("dashboard_state.json")

DEGREE_TRACKS = {"MS", "PhD", "MSPhD"}
EVALUATION_TYPES = {"GRADE", "P/NP"}
EVALUATION_GRADES = {
    "GRADE": {"A+", "A0", "B+", "B0", "C+", "C0", "D+", "D0", "F", "미공개"},
    "P/NP": {"P", "NP", "미공개"},
}
COMPLETION_TYPES = {"일반", "핵심", "심화"}


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime())


def _as_text(value: Any, default: str = "") -> str:
    if value is None:
        return default
    return str(value).strip()


def _as_float(value: Any, default: float = 0.0) -> float:
    if value is None:
        return default
    if isinstance(value, (int, float)):
        return float(value)
    text = _as_text(value)
    if not text:
        return default
    try:
        return float(text.replace(",", ""))
    except Exception:
        return default


def _as_int(value: Any, default: int) -> int:
    if value is None:
        return default
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return int(value)
    text = _as_text(value)
    if not text:
        return default
    try:
        return int(float(text))
    except Exception:
        return default


def _term_sort_key(term_id: str) -> int:
    parts = term_id.split("-")
    if len(parts) != 2:
        return 999990
    year_text, sem_text = parts
    if not year_text.isdigit() or sem_text not in {"1", "2"}:
        return 999990
    return int(year_text) * 10 + int(sem_text)


def _is_valid_term_id(value: str) -> bool:
    parts = value.split("-")
    if len(parts) != 2:
        return False
    year_text, sem_text = parts
    return year_text.isdigit() and len(year_text) == 4 and sem_text in {"1", "2"}


def default_state() -> Dict[str, Any]:
    return {
        "schema_version": CURRENT_SCHEMA_VERSION,
        "user_profile": {
            "student_id": "",
            "degree_track": "MS",
        },
        "majors": [],
        "terms": [],
        "courses": [],
        "ui_state": {
            "search_query": "",
            "collapsed_sections": [],
        },
    }


def _normalize_user_profile(raw: Any) -> Dict[str, Any]:
    data = raw if isinstance(raw, dict) else {}
    degree_track = _as_text(data.get("degree_track"), "MS")
    if degree_track not in DEGREE_TRACKS:
        degree_track = "MS"

    return {
        "student_id": _as_text(data.get("student_id")),
        "degree_track": degree_track,
    }


def _normalize_majors(raw: Any) -> List[Dict[str, Any]]:
    if not isinstance(raw, list):
        return []

    out: List[Dict[str, Any]] = []
    used_ids: set[str] = set()
    for idx, item in enumerate(raw, start=1):
        if not isinstance(item, dict):
            continue
        program_id = _as_text(item.get("program_id")) or f"major-{idx}"
        if program_id in used_ids:
            program_id = f"{program_id}-{idx}"
        used_ids.add(program_id)

        out.append(
            {
                "program_id": program_id,
                "program_name": _as_text(item.get("program_name")) or program_id,
                "min_required_credits": _as_float(item.get("min_required_credits"), 0.0),
                "memo": "" if item.get("memo") is None else str(item.get("memo")),
                "display_order": _as_int(item.get("display_order"), idx),
            }
        )

    out.sort(key=lambda x: (int(x.get("display_order", 0)), _as_text(x.get("program_name"))))
    for idx, item in enumerate(out, start=1):
        item["display_order"] = idx
    return out


def _normalize_terms(raw: Any) -> List[Dict[str, Any]]:
    result: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()
    source = raw if isinstance(raw, list) else []

    for item in source:
        if not isinstance(item, dict):
            continue
        term_id = _as_text(item.get("term_id"))
        if not _is_valid_term_id(term_id):
            continue
        if term_id in seen_ids:
            continue
        seen_ids.add(term_id)

        normalized = {
            "term_id": term_id,
            "label": _as_text(item.get("label")) or term_id,
            "kind": "dated",
            "sort_key": _as_int(item.get("sort_key"), _term_sort_key(term_id)),
        }
        result.append(normalized)

    result.sort(key=lambda x: (int(x.get("sort_key", 999999)), _as_text(x.get("term_id"))))
    return result


def _course_key(course_code: str, term_id: str) -> str:
    return f"{course_code.upper()}|{term_id}"


def _retake_group_key(course_code: str) -> str:
    return course_code.upper()


def _normalize_completion_type(value: Any) -> str:
    completion_type = _as_text(value)
    if completion_type == "기본":
        return "일반"
    if completion_type in COMPLETION_TYPES:
        return completion_type
    return "일반"


def _normalize_courses(raw: Any, majors: List[Dict[str, Any]], terms: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not isinstance(raw, list):
        return []

    major_ids = {m["program_id"] for m in majors}
    term_ids = {t["term_id"] for t in terms}

    result: List[Dict[str, Any]] = []
    merged_map: Dict[str, Dict[str, Any]] = {}

    for idx, item in enumerate(raw, start=1):
        if not isinstance(item, dict):
            continue

        course_code = _as_text(item.get("course_code")).upper()
        course_name = _as_text(item.get("course_name"))
        term_id = _as_text(item.get("term_id"))
        if term_id not in term_ids:
            continue

        if not course_code:
            continue

        dedupe_key = _course_key(course_code, term_id)
        existing = merged_map.get(dedupe_key)

        links_raw = item.get("major_links") if isinstance(item.get("major_links"), list) else []
        links = sorted({v for v in (_as_text(x) for x in links_raw) if v and v in major_ids})

        evaluation = _as_text(item.get("evaluation"), "GRADE").upper()
        if evaluation not in EVALUATION_TYPES:
            evaluation = "GRADE"

        completion_type = _normalize_completion_type(item.get("completion_type"))

        letter_grade = _as_text(item.get("letter_grade")).upper()
        if letter_grade not in EVALUATION_GRADES[evaluation]:
            continue

        normalized = {
            "course_uid": _as_text(item.get("course_uid")) or f"c_{idx:05d}",
            "course_code": course_code,
            "course_name": course_name or course_code,
            "completion_type": completion_type,
            "credits": _as_float(item.get("credits"), 0.0),
            "evaluation": evaluation,
            "letter_grade": letter_grade,
            "term_id": term_id,
            "major_links": links,
            "retake_group_key": _retake_group_key(course_code),
            "retake_role": "latest",
        }

        if existing is None:
            merged_map[dedupe_key] = normalized
            result.append(normalized)
            continue

        existing_links = set(existing.get("major_links", []))
        existing_links.update(normalized.get("major_links", []))
        existing["major_links"] = sorted(existing_links)

    _recompute_retake_roles(result, terms)
    return result


def _recompute_retake_roles(courses: List[Dict[str, Any]], terms: List[Dict[str, Any]]) -> None:
    term_order = {t["term_id"]: int(t.get("sort_key", 999999)) for t in terms}
    groups: Dict[str, List[Dict[str, Any]]] = {}
    for course in courses:
        key = _as_text(course.get("retake_group_key")) or _retake_group_key(_as_text(course.get("course_code")))
        course["retake_group_key"] = key
        groups.setdefault(key, []).append(course)

    for members in groups.values():
        members.sort(
            key=lambda c: (
                term_order.get(_as_text(c.get("term_id")), 999999),
                _as_text(c.get("course_uid")),
            )
        )
        for member in members:
            member["retake_role"] = "previous"
        if members:
            members[-1]["retake_role"] = "latest"


def _normalize_ui_state(raw: Any) -> Dict[str, Any]:
    data = raw if isinstance(raw, dict) else {}
    collapsed_raw = data.get("collapsed_sections")
    collapsed = []
    if isinstance(collapsed_raw, list):
        collapsed = [_as_text(x) for x in collapsed_raw if _as_text(x)]

    return {
        "search_query": _as_text(data.get("search_query")),
        "collapsed_sections": collapsed,
    }


def normalize_state(raw: Any) -> Dict[str, Any]:
    data = raw if isinstance(raw, dict) else {}
    normalized = default_state()

    normalized["schema_version"] = CURRENT_SCHEMA_VERSION
    normalized["user_profile"] = _normalize_user_profile(data.get("user_profile"))
    normalized["majors"] = _normalize_majors(data.get("majors"))
    normalized["terms"] = _normalize_terms(data.get("terms"))
    normalized["courses"] = _normalize_courses(data.get("courses"), normalized["majors"], normalized["terms"])
    normalized["ui_state"] = _normalize_ui_state(data.get("ui_state"))
    return normalized


def save_state_atomic(path: Path, state: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_name(path.name + ".tmp")
    tmp_path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp_path.replace(path)


class StateStore:
    def __init__(self, state_path: Path) -> None:
        self.state_path = state_path
        self._lock = threading.RLock()
        self._state: Dict[str, Any] = default_state()
        self._state_hash = self._hash(self._state)
        self._loaded = False

    @staticmethod
    def _hash(state: Dict[str, Any]) -> str:
        return json.dumps(state, ensure_ascii=False, sort_keys=True, separators=(",", ":"))

    def load(self) -> Dict[str, Any]:
        with self._lock:
            if self._loaded:
                return self._state

            if not self.state_path.exists():
                self._state = default_state()
                save_state_atomic(self.state_path, self._state)
                self._state_hash = self._hash(self._state)
                self._loaded = True
                return self._state

            raw_text = self.state_path.read_text(encoding="utf-8")
            parsed = json.loads(raw_text)
            normalized = normalize_state(parsed)
            normalized_hash = self._hash(normalized)

            if parsed != normalized:
                save_state_atomic(self.state_path, normalized)

            self._state = normalized
            self._state_hash = normalized_hash
            self._loaded = True
            return self._state

    def get(self) -> Dict[str, Any]:
        with self._lock:
            if not self._loaded:
                return self.load()
            return self._state

    def save(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            if not self._loaded:
                self.load()

            normalized = normalize_state(raw)
            normalized_hash = self._hash(normalized)
            unchanged = normalized_hash == self._state_hash

            if not unchanged:
                save_state_atomic(self.state_path, normalized)
                self._state = normalized
                self._state_hash = normalized_hash

            return {
                "state": self._state,
                "unchanged": unchanged,
            }
