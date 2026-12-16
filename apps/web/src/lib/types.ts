export const STAGES = [
  'Sourced',
  'AI Voice Screen',
  'Submitted to Client',
  'Client Interview',
  'Offer',
  'Hired',
] as const;

export type Stage = (typeof STAGES)[number];

export type ClientStatus = 'active' | 'prospect' | 'inactive';

export interface Client {
  id: string;
  name: string;
  industry?: string | null;
  location?: string | null;
  website?: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  commission_terms?: string | null;
  status?: ClientStatus;
  notes?: string | null;
}

/** A client row from GET /api/clients, with its computed counts. */
export interface ClientSummary extends Client {
  status: ClientStatus;
  open_job_orders: number;
  mapped_candidates: number;
}

export interface JobOrder {
  id: string;
  client_id: string;
  title: string;
  location?: string | null;
  status: string;
  created_at?: string;
}

export interface CommandLog {
  id: string;
  channel: 'text' | 'voice';
  input: string | null;
  action: string | null;
  response: string | null;
  created_at: string;
}

export interface Candidate {
  id: string;
  full_name: string;
  title: string;
  portal: string;
  skills: string[];
  experience_years: number | null;
  profile_url: string | null;
  location?: string | null;
  parsed_summary?: string | null;
  email?: string | null;
  phone?: string | null;
  resume_url?: string | null;
  match_score?: number | null;
  match_reasoning?: string | null;
  match_job_order_id?: string | null;
  client_id?: string | null;
  assigned_recruiter_id?: string | null;
  status?: string | null;
  sourced_by?: string | null;
  source_platform?: string | null;
  source_profile_url?: string | null;
  resume_is_generated?: boolean | null;
  job_order_id?: string | null;
  created_at?: string;
}

export interface ClientSubmission {
  id: string;
  candidate_id: string;
  client_id: string;
  job_order_id?: string | null;
  stage: Stage;
  notes: string | null;
  created_at?: string;
}

export interface RecruiterTask {
  id: string;
  recruiter_name: string;
  title: string;
  target_count: number;
  progress_count: number;
  due_date: string;
  created_at?: string;
}

export interface EodReview {
  id: string;
  recruiter_name: string;
  summary: string;
  submitted_at: string;
  rating: number | null;
  tl_feedback: string | null;
}

export interface CommandResult {
  action?: string;
  message?: string;
  /** Worker parse engine: "groq" or "local". */
  engine?: string;
  transcript?: string;
  raw?: unknown;
}

export interface ScreeningQuestion {
  id: string;
  question: string;
  expected_answer: string;
  weight: number;
}

export interface ScreeningTemplate {
  id: string;
  job_order_id: string | null;
  title: string;
  questions: ScreeningQuestion[];
  created_at?: string;
}

export const RECOMMENDATIONS = ['Strong Proceed', 'Proceed', 'Borderline', 'Reject'] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];

export interface GradedAnswer {
  question: string;
  expected_answer: string;
  candidate_answer: string;
  weight: number;
  score: number;
  matched_points: string[];
  missing_points: string[];
}

export interface ScreeningResult {
  answers: GradedAnswer[];
  overall_score: number;
  recommendation: Recommendation;
  ai_summary: string;
  stage_updated?: boolean;
  save_error?: string;
}

export const ALL_SOURCING_PLATFORMS = [
  'LinkedIn', 'Naukri', 'Instahyre', 'Hirist', 'Cutshort', 'Monster', 'Shine', 'Foundit',
  'Wellfound', 'Glassdoor', 'Indeed', 'Talboss', 'Upwork', 'GitHub', 'Public Portfolios',
] as const;

export type ScheduleFrequency = 'every_12h' | 'daily' | 'every_3d' | 'weekly';
export const FREQUENCY_LABELS: Record<ScheduleFrequency, string> = {
  every_12h: 'Every 12 Hours',
  daily: 'Daily',
  every_3d: 'Every 3 Days',
  weekly: 'Weekly',
};

export interface TargetCriteria {
  company_tiers: string[];
  college_tiers: string[];
  keywords: string[];
}

export interface SourcingSchedule {
  id: string;
  job_order_id: string;
  frequency: ScheduleFrequency;
  max_candidates_per_run: number;
  is_active: boolean;
  last_run_at: string | null;
  next_run_at: string;
  last_run_summary: { ok?: boolean; addedCount?: number; skippedMissingContact?: number; error?: string } | null;
}

/** A job order from GET /api/jobs, with the sourcing fields and computed counts. */
export interface JobDetail extends JobOrder {
  designation?: string | null;
  min_exp_years?: number | null;
  max_exp_years?: number | null;
  salary_budget?: string | null;
  target_criteria: TargetCriteria;
  jd_text?: string | null;
  jd_file_name?: string | null;
  sourcing_platforms: string[];
  client_name: string | null;
  sourced_candidates_count: number;
  is_sourcing_ready: boolean;
  missing_fields: string[];
  sourcing_schedule: SourcingSchedule | null;
}

export interface SourcingSummary {
  addedCount: number;
  skippedMissingContact: number;
  skippedDuplicate: number;
  scannedProfilesCount?: number;
  diagnosticNote?: string;
  platformBreakdown: Record<string, number>;
}
