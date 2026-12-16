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
