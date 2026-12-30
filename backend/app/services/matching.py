from __future__ import annotations

import hashlib
import logging
import re
from dataclasses import dataclass, field
from functools import lru_cache

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.core.config import settings
from app.services.skill_extractor import ExtractedSkill, extract_skills, normalize_text

logger = logging.getLogger(__name__)

ENGINE_VERSION = "1.0"
DISCLAIMER = (
    "Estimated alignment with the supplied job description based on text and skill evidence, "
    "not a hiring probability or measure of personal ability."
)

# Preserve technical tokens like C++, C#, .NET, Node.js, CI/CD
_TECH_TOKEN_PATTERN = r"(?u)\b[A-Za-z][A-Za-z0-9+#._/\-]*\b|\.[Nn][Ee][Tt]\b"

# Redact basic contact PII before keyword/semantic similarity calculation
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b")
_URL_RE = re.compile(r"https?://\S+|www\.\S+")


@dataclass
class SkillComparison:
    canonical_name: str
    category: str
    match_status: str  # "matched" | "missing"
    importance: str  # "required" | "preferred" | "unknown"
    resume_evidence: str | None
    job_evidence: str | None


@dataclass
class MatchResult:
    overall_score: float
    skill_score: float | None
    keyword_score: float
    semantic_score: float | None
    method: str
    engine_version: str
    weights_used: dict[str, float]
    skill_comparisons: list[SkillComparison] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    summary_text: str = ""
    resume_skills: list[ExtractedSkill] = field(default_factory=list)
    job_skills: list[ExtractedSkill] = field(default_factory=list)


def strip_contact_details(text: str) -> str:
    cleaned = _EMAIL_RE.sub(" ", text)
    cleaned = _PHONE_RE.sub(" ", cleaned)
    cleaned = _URL_RE.sub(" ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def compute_input_fingerprint(resume_text: str, job_text: str, matching_mode: str | None = None) -> str:
    mode = matching_mode or settings.MATCHING_MODE
    payload = f"{ENGINE_VERSION}|{mode}|{resume_text.strip()}|{job_text.strip()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _clamp_pct(value: float) -> float:
    return max(0.0, min(100.0, value * 100.0))


def compute_tfidf_similarity(resume_text: str, job_text: str) -> float:
    """Compute TF-IDF cosine similarity mapped cleanly to [0, 100]."""
    doc_r = strip_contact_details(normalize_text(resume_text))
    doc_j = strip_contact_details(normalize_text(job_text))
    if not doc_r or not doc_j:
        return 0.0
    try:
        vectorizer = TfidfVectorizer(
            token_pattern=_TECH_TOKEN_PATTERN,
            lowercase=True,
            stop_words="english",
            ngram_range=(1, 2),
            sublinear_tf=True,
            max_features=5000,
        )
        matrix = vectorizer.fit_transform([doc_r, doc_j])
        sim = float(cosine_similarity(matrix[0:1], matrix[1:2])[0][0])
        if sim != sim:  # NaN guard
            return 0.0
        return _clamp_pct(sim)
    except ValueError:
        # e.g., empty vocabulary after stop-word removal
        return 0.0


def _chunk_text(text: str, max_words: int = 180, overlap: int = 30) -> list[str]:
    words = text.split()
    if not words:
        return []
    if len(words) <= max_words:
        return [text]
    chunks: list[str] = []
    step = max(1, max_words - overlap)
    for idx in range(0, len(words), step):
        chunk = " ".join(words[idx : idx + max_words])
        chunks.append(chunk)
        if idx + max_words >= len(words):
            break
        if len(chunks) >= 8:  # bound CPU cost
            break
    return chunks


@lru_cache(maxsize=1)
def _load_embedding_model(model_name: str):
    from sentence_transformers import SentenceTransformer

    logger.info("Loading CPU embedding model %s", model_name)
    return SentenceTransformer(
        model_name,
        device="cpu",
        cache_folder=settings.MODEL_CACHE_DIR or None,
    )


def compute_semantic_similarity(resume_text: str, job_text: str) -> tuple[float | None, str | None]:
    """Return (score_0_100, warning_if_unavailable). Runs locally on CPU only if installed & enabled."""
    if settings.MATCHING_MODE == "baseline":
        return None, None
    try:
        import numpy as np

        model = _load_embedding_model(settings.EMBEDDING_MODEL_NAME)
        doc_r = strip_contact_details(normalize_text(resume_text))
        doc_j = strip_contact_details(normalize_text(job_text))
        chunks_r = _chunk_text(doc_r)
        chunks_j = _chunk_text(doc_j)
        if not chunks_r or not chunks_j:
            return 0.0, None
        emb_r = model.encode(chunks_r, normalize_embeddings=True, convert_to_numpy=True)
        emb_j = model.encode(chunks_j, normalize_embeddings=True, convert_to_numpy=True)
        # Aggregate via normalized mean embedding across bounded chunks
        mean_r = emb_r.mean(axis=0)
        mean_j = emb_j.mean(axis=0)
        norm_r = float(np.linalg.norm(mean_r))
        norm_j = float(np.linalg.norm(mean_j))
        if norm_r == 0.0 or norm_j == 0.0:
            return 0.0, None
        sim = float(np.dot(mean_r / norm_r, mean_j / norm_j))
        return _clamp_pct(sim), None
    except ImportError:
        if settings.MATCHING_MODE == "hybrid":
            return (
                None,
                "Semantic embedding model package is not installed; fell back to baseline TF-IDF + skill matching.",
            )
        return None, None
    except Exception as exc:
        logger.warning("Semantic model inference unavailable, using baseline mode: %s", exc)
        return (
            None,
            "Semantic embedding inference was unavailable on this runtime; fell back to baseline TF-IDF + skill matching.",
        )


def compute_weighted_overall(
    *,
    semantic_score: float | None,
    skill_score: float | None,
    keyword_score: float,
) -> tuple[float, dict[str, float]]:
    """Apply §8.2 weights and renormalize cleanly when semantic or required-skill components are unavailable."""
    raw_weights: dict[str, float] = {}
    values: dict[str, float] = {"keywords": keyword_score}

    if semantic_score is not None:
        raw_weights["semantic"] = settings.MATCHING_WEIGHT_SEMANTIC
        values["semantic"] = semantic_score
        raw_weights["keywords"] = settings.MATCHING_WEIGHT_KEYWORDS
        if skill_score is not None:
            raw_weights["skills"] = settings.MATCHING_WEIGHT_SKILLS
            values["skills"] = skill_score
    else:
        # Baseline mode: 70% required skills / 30% TF-IDF keywords when skills are present
        if skill_score is not None:
            raw_weights["skills"] = 0.70
            raw_weights["keywords"] = 0.30
            values["skills"] = skill_score
        else:
            raw_weights["keywords"] = 1.0

    total = sum(raw_weights.values())
    normalized = {k: round(v / total, 4) for k, v in raw_weights.items()}
    overall = sum((raw_weights[k] / total) * values[k] for k in raw_weights)
    overall = max(0.0, min(100.0, overall))
    return overall, normalized


def run_match_analysis(resume_text: str, job_text: str) -> MatchResult:
    norm_resume = normalize_text(resume_text).strip()
    norm_job = normalize_text(job_text).strip()
    if len(norm_resume) < 20 or len(norm_job) < 20:
        raise ValueError("Resume and job description text must each contain at least 20 characters.")

    warnings: list[str] = []
    resume_skills = extract_skills(norm_resume, is_job_description=False)
    job_skills = extract_skills(norm_job, is_job_description=True)
    resume_skill_map = {s.canonical_name: s for s in resume_skills}

    comparisons: list[SkillComparison] = []
    required_total = 0
    required_matched = 0
    preferred_total = 0
    preferred_matched = 0

    for j_skill in job_skills:
        r_match = resume_skill_map.get(j_skill.canonical_name)
        is_matched = r_match is not None
        comparisons.append(
            SkillComparison(
                canonical_name=j_skill.canonical_name,
                category=j_skill.category,
                match_status="matched" if is_matched else "missing",
                importance=j_skill.importance,
                resume_evidence=r_match.evidence if r_match else None,
                job_evidence=j_skill.evidence,
            )
        )
        if j_skill.importance == "required":
            required_total += 1
            if is_matched:
                required_matched += 1
        elif j_skill.importance == "preferred":
            preferred_total += 1
            if is_matched:
                preferred_matched += 1

    # Decide skill score based on required skills when present; else all JD skills if any exist
    if required_total > 0:
        skill_score: float | None = (required_matched / required_total) * 100.0
    elif len(job_skills) > 0:
        matched_any = sum(1 for c in comparisons if c.match_status == "matched")
        skill_score = (matched_any / len(job_skills)) * 100.0
        warnings.append(
            "No explicit 'required' section cues were detected in the job description; "
            "skill coverage was calculated across all extracted skills."
        )
    else:
        skill_score = None
        warnings.append(
            "No skills from the curated taxonomy were detected in the job description; "
            "overall alignment uses text similarity only."
        )

    keyword_score = compute_tfidf_similarity(norm_resume, norm_job)
    semantic_score, semantic_warning = compute_semantic_similarity(norm_resume, norm_job)
    if semantic_warning:
        warnings.append(semantic_warning)

    method = "hybrid-v1" if semantic_score is not None else "baseline-tfidf-v1"
    if semantic_score is None and settings.MATCHING_MODE != "hybrid":
        warnings.append(
            "Running in lightweight baseline mode (70% skill coverage / 30% TF-IDF keyword similarity when required skills exist). "
            "No external paid API or LLM was used."
        )

    overall_score, weights_used = compute_weighted_overall(
        semantic_score=semantic_score,
        skill_score=skill_score,
        keyword_score=keyword_score,
    )

    missing_req = [c.canonical_name for c in comparisons if c.match_status == "missing" and c.importance == "required"]
    matched_count = sum(1 for c in comparisons if c.match_status == "matched")
    if required_total > 0:
        summary = (
            f"Evidenced {required_matched} of {required_total} required skills "
            f"({matched_count} of {len(comparisons)} total extracted skills). "
        )
    else:
        summary = f"Evidenced {matched_count} of {len(comparisons)} extracted job skills. "

    if missing_req:
        top_gaps = ", ".join(missing_req[:5])
        summary += f"Top not-yet-evidenced required areas: {top_gaps}."
    else:
        summary += "No major required skill gaps were detected from the curated taxonomy."

    if preferred_total > 0:
        summary += f" Preferred skills evidenced: {preferred_matched} of {preferred_total}."

    return MatchResult(
        overall_score=round(overall_score, 2),
        skill_score=round(skill_score, 2) if skill_score is not None else None,
        keyword_score=round(keyword_score, 2),
        semantic_score=round(semantic_score, 2) if semantic_score is not None else None,
        method=method,
        engine_version=ENGINE_VERSION,
        weights_used=weights_used,
        skill_comparisons=comparisons,
        warnings=warnings,
        summary_text=summary,
        resume_skills=resume_skills,
        job_skills=job_skills,
    )
