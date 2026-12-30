from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

TAXONOMY_PATH = Path(__file__).resolve().parents[1] / "data" / "skills_taxonomy.json"

_REQUIRED_HEADER_RE = re.compile(
    r"\b(required|requirements|must have|must-have|qualifications|minimum qualifications|essential|basic qualifications|what you bring|you will need)\b",
    re.IGNORECASE,
)
_PREFERRED_HEADER_RE = re.compile(
    r"\b(preferred|nice to have|nice-to-have|bonus|plus|desired|optional|good to have|extra credit|preferred qualifications)\b",
    re.IGNORECASE,
)
_NEUTRAL_HEADER_RE = re.compile(
    r"\b(about us|about the role|responsibilities|what you will do|benefits|compensation|perks|equal opportunity)\b",
    re.IGNORECASE,
)

_REQUIRED_INLINE_RE = re.compile(
    r"\b(required|must have|must-have|essential|proficient in|strong experience|hands-on experience|solid experience|expertise in|at least \d+\+? years?)\b",
    re.IGNORECASE,
)
_PREFERRED_INLINE_RE = re.compile(
    r"\b(preferred|nice to have|nice-to-have|bonus|a plus|familiarity with|exposure to|desired|optional)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class SkillDefinition:
    canonical_name: str
    category: str
    aliases: tuple[str, ...]
    resource_url: str | None
    effort: str
    learn_tip: str
    questions: tuple[str, ...]


@dataclass
class ExtractedSkill:
    canonical_name: str
    category: str
    importance: str  # "required" | "preferred" | "unknown"
    evidence: str


def normalize_text(text: str) -> str:
    """Unicode-normalize and clean whitespace while preserving technical symbols like C++, C#, .NET, CI/CD."""
    normalized = unicodedata.normalize("NFKC", text or "")
    normalized = normalized.replace("\u2019", "'").replace("\u2013", "-").replace("\u2014", "-")
    normalized = normalized.replace("\r\n", "\n").replace("\r", "\n")
    return normalized


def _compile_alias_pattern(alias: str) -> re.Pattern[str]:
    escaped = re.escape(alias.strip())
    # Custom boundary so symbols like C++, C#, .NET, Node.js, CI/CD match properly
    # and Java does NOT match JavaScript, Go does NOT match "going", R does NOT match arbitrary words.
    prefix = r"(?<![A-Za-z0-9+#._])"
    suffix = r"(?![A-Za-z0-9+#_])"
    flags = re.IGNORECASE
    # Single-letter or ambiguous short aliases require stricter case matching.
    if alias.strip().lower() in {"r"}:
        # Match uppercase standalone 'R' only, or 'R programming' etc.
        return re.compile(r"(?<![A-Za-z0-9+#._])R(?![A-Za-z0-9+#._])")
    if alias.strip().lower() == "go":
        # Match capitalized "Go" when not followed by "to/into/through/from/back/over/with/beyond"
        return re.compile(
            r"(?<![A-Za-z0-9+#._])Go(?![A-Za-z0-9+#._])(?!\s+(?:to|into|through|from|back|over|with|beyond|forward|ahead|for|on|out|up|down|live|deep)\b)"
        )
    if alias.strip().lower() == "java":
        return re.compile(r"(?<![A-Za-z0-9+#._])java(?![A-Za-z0-9+#._])(?!script)", flags)
    return re.compile(f"{prefix}{escaped}{suffix}", flags)


@lru_cache(maxsize=1)
def load_skill_taxonomy() -> list[SkillDefinition]:
    raw = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
    definitions: list[SkillDefinition] = []
    for item in raw:
        definitions.append(
            SkillDefinition(
                canonical_name=item["canonical_name"],
                category=item.get("category", "General"),
                aliases=tuple(item.get("aliases", [item["canonical_name"].lower()])),
                resource_url=item.get("resource_url"),
                effort=item.get("effort", "3-5 hours"),
                learn_tip=item.get("learn_tip", ""),
                questions=tuple(item.get("questions", [])),
            )
        )
    return definitions


@lru_cache(maxsize=1)
def get_taxonomy_map() -> dict[str, SkillDefinition]:
    return {s.canonical_name: s for s in load_skill_taxonomy()}


@lru_cache(maxsize=1)
def _compiled_patterns() -> list[tuple[SkillDefinition, list[re.Pattern[str]]]]:
    compiled: list[tuple[SkillDefinition, list[re.Pattern[str]]]] = []
    for definition in load_skill_taxonomy():
        # Match longer aliases first to capture better evidence snippets.
        aliases = sorted(set(definition.aliases), key=len, reverse=True)
        patterns = [_compile_alias_pattern(a) for a in aliases if a.strip()]
        compiled.append((definition, patterns))
    return compiled


def _split_evidence_lines(text: str) -> list[str]:
    lines: list[str] = []
    for raw_line in normalize_text(text).split("\n"):
        line = re.sub(r"\s+", " ", raw_line).strip(" \t•-*")
        if line:
            lines.append(line)
    return lines


def _truncate_snippet(line: str, match_start: int, match_end: int, limit: int = 200) -> str:
    if len(line) <= limit:
        return line
    half = limit // 2
    center = (match_start + match_end) // 2
    start = max(0, center - half)
    end = min(len(line), start + limit)
    start = max(0, end - limit)
    prefix = "..." if start > 0 else ""
    suffix = "..." if end < len(line) else ""
    return f"{prefix}{line[start:end].strip()}{suffix}"


def _classify_line_context(line: str, current_section: str) -> tuple[str, bool]:
    """Return (updated_section, is_header_line)."""
    stripped = line.strip()
    is_short_header = len(stripped) <= 75 and (
        stripped.endswith(":") or stripped.isupper() or len(stripped.split()) <= 6
    )
    if is_short_header:
        if _PREFERRED_HEADER_RE.search(stripped):
            return "preferred", True
        if _REQUIRED_HEADER_RE.search(stripped):
            return "required", True
        if _NEUTRAL_HEADER_RE.search(stripped):
            return "unknown", True
    return current_section, False


def _line_importance(line: str, section: str) -> str:
    # Inline cues override section header when explicit.
    if _PREFERRED_INLINE_RE.search(line):
        return "preferred"
    if _REQUIRED_INLINE_RE.search(line):
        return "required"
    return section


def extract_skills(text: str, *, is_job_description: bool = False) -> list[ExtractedSkill]:
    """Extract canonical skills with evidence snippets and optional JD importance labels."""
    if not text or not text.strip():
        return []

    lines = _split_evidence_lines(text)
    patterns = _compiled_patterns()
    found: dict[str, ExtractedSkill] = {}
    importance_rank = {"required": 3, "preferred": 2, "unknown": 1}

    section = "unknown"
    for line in lines:
        if is_job_description:
            section, _is_hdr = _classify_line_context(line, section)
            line_imp = _line_importance(line, section)
        else:
            line_imp = "unknown"

        for definition, regex_list in patterns:
            match = None
            for rx in regex_list:
                m = rx.search(line)
                if m:
                    match = m
                    break
            if not match:
                continue

            snippet = _truncate_snippet(line, match.start(), match.end())
            existing = found.get(definition.canonical_name)
            if existing is None:
                found[definition.canonical_name] = ExtractedSkill(
                    canonical_name=definition.canonical_name,
                    category=definition.category,
                    importance=line_imp,
                    evidence=snippet,
                )
            elif is_job_description and importance_rank[line_imp] > importance_rank[existing.importance]:
                existing.importance = line_imp
                existing.evidence = snippet

    result = list(found.values())
    result.sort(
        key=lambda s: (
            -importance_rank.get(s.importance, 0),
            s.category.lower(),
            s.canonical_name.lower(),
        )
    )
    return result


def summarize_job_skills(skills: list[ExtractedSkill]) -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = {"required": [], "preferred": [], "unknown": []}
    for s in skills:
        entry = {
            "name": s.canonical_name,
            "category": s.category,
            "importance": s.importance,
            "evidence": s.evidence,
        }
        grouped.setdefault(s.importance, []).append(entry)
    return grouped


def serialize_resume_skills(skills: list[ExtractedSkill]) -> list[dict]:
    return [
        {
            "name": s.canonical_name,
            "category": s.category,
            "evidence": s.evidence,
        }
        for s in skills
    ]
