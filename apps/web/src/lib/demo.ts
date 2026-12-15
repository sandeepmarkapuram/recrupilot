import type { Candidate, Client, ClientSubmission, CommandLog, EodReview, JobOrder, RecruiterTask } from './types';

const today = new Date().toISOString().slice(0, 10);
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

export const demoClients: Client[] = [
  { id: 'cl-1', name: 'Acme FinTech', industry: 'Financial Services' },
  { id: 'cl-2', name: 'Northwind Health', industry: 'Healthcare' },
  { id: 'cl-3', name: 'Orbital Cloud', industry: 'SaaS' },
];

export const demoJobOrders: JobOrder[] = [
  { id: 'jo-1', client_id: 'cl-1', title: 'Lead SDET (Playwright)', location: 'Bengaluru', status: 'Open' },
  { id: 'jo-2', client_id: 'cl-1', title: 'Senior QA Automation Engineer', location: 'Remote', status: 'Open' },
  { id: 'jo-3', client_id: 'cl-2', title: 'Data Engineer', location: 'Boston', status: 'Open' },
  { id: 'jo-4', client_id: 'cl-3', title: 'Full-Stack Engineer', location: 'Austin', status: 'Open' },
];

export const demoCandidates: Candidate[] = [
  {
    id: 'cd-1', full_name: 'Priya Raman', title: 'Lead SDET', portal: 'LinkedIn',
    skills: ['Playwright', 'TypeScript', 'CI/CD', 'API Testing'], experience_years: 9,
    profile_url: 'https://linkedin.com/in/priya-raman', location: 'Bengaluru', created_at: ago(30),
    parsed_summary: 'Lead SDET with 9 years in test automation; owns a Playwright + TypeScript framework and CI quality gates. Strong fit for senior Playwright roles in Bengaluru.',
  },
  {
    id: 'cd-2', full_name: 'Arjun Mehta', title: 'Senior QA Automation Engineer', portal: 'Naukri',
    skills: ['Selenium', 'Java', 'Playwright'], experience_years: 7,
    profile_url: 'https://naukri.com/arjun-mehta', location: 'Hyderabad', created_at: ago(90),
    parsed_summary: 'Selenium/Java automation engineer moving to Playwright; 7 years across banking QA programmes.',
  },
  {
    id: 'cd-3', full_name: 'Sara Whitfield', title: 'Full-Stack Engineer', portal: 'Indeed',
    skills: ['React', 'Node.js', 'PostgreSQL'], experience_years: 6,
    profile_url: 'https://indeed.com/r/sara-whitfield', location: 'Austin', created_at: ago(240),
    parsed_summary: 'Full-stack engineer shipping React and Node services on PostgreSQL; led a payments dashboard rebuild.',
  },
  {
    id: 'cd-4', full_name: 'Kenji Ito', title: 'Data Engineer', portal: 'GitHub',
    skills: ['Spark', 'Python', 'Airflow', 'dbt'], experience_years: 8,
    profile_url: 'https://github.com/kenji-ito', location: 'Remote', created_at: ago(600),
    parsed_summary: 'Data engineer maintaining open-source Airflow operators; batch and streaming pipelines on Spark and dbt.',
  },
  {
    id: 'cd-5', full_name: 'Meera Nair', title: 'SDET', portal: 'Stack Overflow',
    skills: ['Cypress', 'Playwright', 'JavaScript'], experience_years: null,
    profile_url: null, location: 'Bengaluru', created_at: ago(1440),
    parsed_summary: 'Active Playwright and Cypress answerer on Stack Overflow; experience not stated on profile.',
  },
];

export const demoSubmissions: ClientSubmission[] = [
  { id: 'sb-1', candidate_id: 'cd-1', client_id: 'cl-1', job_order_id: 'jo-1', stage: 'AI Voice Screen', notes: 'Strong Playwright depth. Notice period 30 days.', created_at: ago(20) },
  { id: 'sb-2', candidate_id: 'cd-2', client_id: 'cl-1', job_order_id: 'jo-2', stage: 'Sourced', notes: null, created_at: ago(80) },
  { id: 'sb-3', candidate_id: 'cd-3', client_id: 'cl-3', job_order_id: 'jo-4', stage: 'Client Interview', notes: 'Round 2 on Thursday.', created_at: ago(200) },
  { id: 'sb-4', candidate_id: 'cd-4', client_id: 'cl-2', job_order_id: 'jo-3', stage: 'Offer', notes: 'Negotiating base + bonus.', created_at: ago(500) },
  { id: 'sb-5', candidate_id: 'cd-1', client_id: 'cl-3', job_order_id: null, stage: 'Submitted to Client', notes: null, created_at: ago(700) },
];

export const demoTasks: RecruiterTask[] = [
  { id: 'tk-1', recruiter_name: 'Priya', title: 'Source Lead SDETs (Playwright)', target_count: 10, progress_count: 4, due_date: today },
  { id: 'tk-2', recruiter_name: 'Rahul', title: 'Screen shortlisted data engineers', target_count: 6, progress_count: 6, due_date: today },
];

export const demoEod: EodReview[] = [
  { id: 'eo-1', recruiter_name: 'Rahul', summary: 'Completed 6 screens, 2 submitted to Northwind Health. Blocked on one unreachable candidate.', submitted_at: new Date().toISOString(), rating: null, tl_feedback: null },
];

export const demoCommandLogs: CommandLog[] = [
  { id: 'cmd-1', channel: 'voice', input: 'Move Priya to AI Voice Screen', action: 'move_stage', response: 'Moving Priya to AI Voice Screen.', created_at: ago(18) },
  { id: 'cmd-2', channel: 'text', input: 'Source 5 Lead SDETs with Playwright in Bengaluru', action: 'source_candidates', response: 'Sourcing 5 Lead SDETs with Playwright in Bengaluru.', created_at: ago(45) },
];
