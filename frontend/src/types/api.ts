export interface User {
  id: number
  email: string
  name: string
  headline: string | null
  is_active: boolean
  created_at: string
}

export interface AuthTokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  user: User
}

export interface ApiErrorBody {
  code?: string
  message?: string
  detail?: string
  request_id?: string
  errors?: Array<{ field: string; message: string; type: string }>
}

export interface ResumeSkillItem {
  name: string
  category: string
  evidence: string
}

export interface ResumeSummary {
  id: number
  label: string | null
  original_filename: string
  mime_type: string
  byte_size: number
  page_count: number
  parse_status: 'pending' | 'ready' | 'failed'
  parse_error_code: string | null
  parse_error_message: string | null
  skill_count: number
  has_file: boolean
  created_at: string
  updated_at: string
}

export interface ResumeDetail extends ResumeSummary {
  extracted_text: string | null
  extracted_skills: ResumeSkillItem[]
}

export interface ExtractedJobSkill {
  name: string
  category: string
  importance: 'required' | 'preferred' | 'unknown'
  evidence: string
}

export interface GroupedJobSkills {
  required: ExtractedJobSkill[]
  preferred: ExtractedJobSkill[]
  unknown: ExtractedJobSkill[]
}

export type WorkMode = 'remote' | 'hybrid' | 'onsite'

export interface Job {
  id: number
  company: string
  title: string
  description: string
  location: string | null
  work_mode: WorkMode | null
  source_url: string | null
  deadline: string | null
  extracted_skills: GroupedJobSkills
  created_at: string
  updated_at: string
}

export interface AnalysisAccepted {
  id: number
  status: AnalysisStatus
  status_url: string
  reused: boolean
  dispatch_mode: string | null
}

export type AnalysisStatus = 'queued' | 'running' | 'succeeded' | 'failed'

export interface AnalysisListItem {
  id: number
  resume_id: number
  resume_label: string
  job_id: number
  job_title: string
  job_company: string
  status: AnalysisStatus
  overall_score: number | null
  skill_score: number | null
  keyword_score: number | null
  semantic_score: number | null
  method: string | null
  engine_version: string
  error_code: string | null
  error_message: string | null
  created_at: string
  finished_at: string | null
}

export interface AnalysisScores {
  overall: number | null
  semantic: number | null
  skills: number | null
  keywords: number | null
}

export interface AnalysisSkillEntry {
  name: string
  category: string
  importance: 'required' | 'preferred' | 'unknown'
  resume_evidence: string | null
  job_evidence: string | null
}

export interface ResumeSuggestionItem {
  type: string
  title: string
  description: string
  related_skills: string[]
}

export interface InterviewQuestionItem {
  skill: string
  type: string
  question: string
}

export interface AnalysisDetail {
  id: number
  resume_id: number
  resume_label: string
  job_id: number
  job_title: string
  job_company: string
  status: AnalysisStatus
  method: string | null
  engine_version: string
  weights_used: Record<string, number> | null
  dispatch_mode: string | null
  scores: AnalysisScores
  matched_skills: AnalysisSkillEntry[]
  missing_skills: AnalysisSkillEntry[]
  warnings: string[]
  summary_text: string | null
  resume_suggestions: ResumeSuggestionItem[]
  interview_questions: InterviewQuestionItem[]
  roadmap_total: number
  roadmap_completed: number
  disclaimer: string
  error_code: string | null
  error_message: string | null
  started_at: string | null
  finished_at: string | null
  created_at: string
}

export interface RoadmapItem {
  id: number
  analysis_id: number
  skill_name: string | null
  title: string
  description: string
  category: string
  priority: 'high' | 'medium' | 'low'
  sequence: number
  estimated_effort: string
  resource_url: string | null
  completed: boolean
  completed_at: string | null
}

export interface RoadmapResponse {
  analysis_id: number
  job_title: string
  job_company: string
  total: number
  completed: number
  progress_percent: number
  items: RoadmapItem[]
}

export type ApplicationStatus =
  | 'saved'
  | 'applied'
  | 'interview'
  | 'offer'
  | 'rejected'
  | 'withdrawn'

export interface ApplicationEvent {
  id: number
  previous_status: string | null
  new_status: string
  occurred_at: string
  note: string | null
}

export interface ApplicationRecord {
  id: number
  job_id: number
  job_title: string
  job_company: string
  job_location: string | null
  job_deadline: string | null
  latest_score: number | null
  latest_analysis_id: number | null
  status: ApplicationStatus
  applied_at: string | null
  next_interview_at: string | null
  notes: string | null
  events: ApplicationEvent[]
  created_at: string
  updated_at: string
}

export interface StatusCountItem {
  status: string
  count: number
}

export interface SkillGapStat {
  skill: string
  missing_count: number
  category: string
}

export interface MethodAverageStat {
  method: string
  engine_version: string
  average_score: number
  count: number
}

export interface RecentAnalysisSummary {
  id: number
  job_title: string
  job_company: string
  resume_label: string
  status: AnalysisStatus
  overall_score: number | null
  method: string | null
  created_at: string
}

export interface UpcomingEventItem {
  kind: 'interview' | 'deadline'
  job_id: number
  application_id: number | null
  title: string
  company: string
  date: string
}

export interface DashboardSummary {
  total_resumes: number
  total_jobs: number
  total_applications: number
  total_analyses: number
  succeeded_analyses: number
  average_alignment_by_method: MethodAverageStat[]
  application_status_counts: StatusCountItem[]
  top_missing_skills: SkillGapStat[]
  recent_analyses: RecentAnalysisSummary[]
  upcoming_events: UpcomingEventItem[]
  roadmap_tasks_total: number
  roadmap_tasks_completed: number
}
