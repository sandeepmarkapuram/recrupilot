import type { Candidate, Client, ClientSubmission, EodReview, RecruiterTask } from './types';

const today = new Date().toISOString().slice(0, 10);

export const demoClients: Client[] = [
  { id: 'cl-1', name: 'Acme FinTech', industry: 'Financial Services' },
  { id: 'cl-2', name: 'Northwind Health', industry: 'Healthcare' },
  { id: 'cl-3', name: 'Orbital Cloud', industry: 'SaaS' },
];

export const demoCandidates: Candidate[] = [
  { id: 'cd-1', full_name: 'Priya Raman', title: 'Lead SDET', portal: 'LinkedIn', skills: ['Playwright', 'TypeScript', 'CI/CD', 'API Testing'], experience_years: 9, profile_url: 'https://linkedin.com/in/priya-raman', location: 'Bengaluru' },
  { id: 'cd-2', full_name: 'Arjun Mehta', title: 'Senior QA Automation Engineer', portal: 'Naukri', skills: ['Selenium', 'Java', 'Playwright'], experience_years: 7, profile_url: 'https://naukri.com/arjun-mehta', location: 'Hyderabad' },
  { id: 'cd-3', full_name: 'Sara Whitfield', title: 'Full-Stack Engineer', portal: 'Indeed', skills: ['React', 'Node.js', 'PostgreSQL'], experience_years: 6, profile_url: 'https://indeed.com/r/sara-whitfield', location: 'Austin' },
  { id: 'cd-4', full_name: 'Kenji Ito', title: 'Data Engineer', portal: 'LinkedIn', skills: ['Spark', 'Python', 'Airflow', 'dbt'], experience_years: 8, profile_url: 'https://linkedin.com/in/kenji-ito', location: 'Remote' },
  { id: 'cd-5', full_name: 'Meera Nair', title: 'SDET', portal: 'Monster', skills: ['Cypress', 'Playwright', 'JavaScript'], experience_years: 4, profile_url: null, location: 'Bengaluru' },
];

export const demoSubmissions: ClientSubmission[] = [
  { id: 'sb-1', candidate_id: 'cd-1', client_id: 'cl-1', stage: 'AI Voice Screen', notes: 'Strong Playwright depth. Notice period 30 days.' },
  { id: 'sb-2', candidate_id: 'cd-2', client_id: 'cl-1', stage: 'Sourced', notes: null },
  { id: 'sb-3', candidate_id: 'cd-3', client_id: 'cl-3', stage: 'Client Interview', notes: 'Round 2 on Thursday.' },
  { id: 'sb-4', candidate_id: 'cd-4', client_id: 'cl-2', stage: 'Offer', notes: 'Negotiating base + bonus.' },
];

export const demoTasks: RecruiterTask[] = [
  { id: 'tk-1', recruiter_name: 'Priya', title: 'Source Lead SDETs (Playwright)', target_count: 10, progress_count: 4, due_date: today },
  { id: 'tk-2', recruiter_name: 'Rahul', title: 'Screen shortlisted data engineers', target_count: 6, progress_count: 6, due_date: today },
];

export const demoEod: EodReview[] = [
  { id: 'eo-1', recruiter_name: 'Rahul', summary: 'Completed 6 screens, 2 submitted to Northwind Health. Blocked on one unreachable candidate.', submitted_at: new Date().toISOString(), rating: null, tl_feedback: null },
];
