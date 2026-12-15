import type { SupabaseClient } from '@supabase/supabase-js';

export interface QaPair {
  question: string;
  expected_answer: string;
  candidate_answer: string;
  weight: number;
}

export interface GradedAnswer extends QaPair {
  score: number;
  matched_points: string[];
  missing_points: string[];
}

export const RECOMMENDATIONS = ['Strong Proceed', 'Proceed', 'Borderline', 'Reject'] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number];

export interface ScreeningResult {
  answers: GradedAnswer[];
  overall_score: number;
  recommendation: Recommendation;
  ai_summary: string;
}

export class ScreeningError extends Error {
  constructor(
    message: string,
    readonly status = 500,
  ) {
    super(message);
  }
}

export async function transcribeAudio(apiKey: string, file: { buffer: Buffer; mimetype: string; originalname?: string }): Promise<string> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname || 'answer.webm');
  form.append('model', 'whisper-large-v3-turbo');
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) {
    const errBody = await res.text();
    console.error(`Groq transcription error ${res.status}:`, errBody);
    throw new ScreeningError(`Groq transcription failed (${res.status}): ${errBody.slice(0, 200)}`, 502);
  }
  return ((await res.json()) as { text: string }).text.trim();
}

const clamp = (n: unknown) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
const strings = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);

export function recommendationFor(score: number): Recommendation {
  return score >= 85 ? 'Strong Proceed' : score >= 70 ? 'Proceed' : score >= 50 ? 'Borderline' : 'Reject';
}

export async function gradeScreening(apiKey: string, role: string, pairs: QaPair[]): Promise<ScreeningResult> {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You grade a recruiter voice screening. Answers are speech transcripts, so ignore filler words and minor transcription errors. ' +
            'Grade each candidate_answer 0-100 against the recruiter expected_answer: reward covering its key points and sound alternatives, ' +
            'give 0 for blank or off-topic answers. Reply with JSON only: ' +
            '{"answers":[{"score":number,"matched_points":string[],"missing_points":string[]}],' +
            '"recommendation":"Strong Proceed"|"Proceed"|"Borderline"|"Reject","ai_summary":string}. ' +
            '"answers" must have exactly one entry per input item, in order. "ai_summary" is 2-3 concise sentences for the recruiter.',
        },
        { role: 'user', content: JSON.stringify({ role, items: pairs.map(({ question, expected_answer, candidate_answer }) => ({ question, expected_answer, candidate_answer })) }) },
      ],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text();
    console.error(`Groq grading error ${res.status}:`, errBody);
    throw new ScreeningError(`Groq grading failed (${res.status}): ${errBody.slice(0, 200)}`, 502);
  }
  const body = (await res.json()) as { choices: { message: { content: string } }[] };
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(body.choices[0].message.content) as Record<string, unknown>;
  } catch {
    throw new ScreeningError('Groq returned invalid JSON', 502);
  }
  const graded = Array.isArray(raw.answers) ? (raw.answers as Record<string, unknown>[]) : [];
  const answers: GradedAnswer[] = pairs.map((p, i) => ({
    ...p,
    score: clamp(graded[i]?.score),
    matched_points: strings(graded[i]?.matched_points),
    missing_points: strings(graded[i]?.missing_points),
  }));
  const totalWeight = answers.reduce((s, a) => s + a.weight, 0);
  const overall = totalWeight > 0 ? Math.round(answers.reduce((s, a) => s + a.score * a.weight, 0) / totalWeight) : 0;
  const rec = RECOMMENDATIONS.find((r) => r === raw.recommendation) ?? recommendationFor(overall);
  return { answers, overall_score: overall, recommendation: rec, ai_summary: String(raw.ai_summary ?? '').trim() };
}

/** Stores the session and advances the candidate's submission(s) to "AI Voice Screen". */
export async function saveSession(
  supabase: SupabaseClient,
  ids: { candidateId: string; jobOrderId: string | null; templateId: string | null },
  result: ScreeningResult,
) {
  const { data, error } = await supabase
    .from('screening_sessions')
    .insert({
      candidate_id: ids.candidateId,
      job_order_id: ids.jobOrderId,
      template_id: ids.templateId,
      transcript_qa: result.answers,
      overall_score: result.overall_score,
      recommendation: result.recommendation,
      ai_summary: result.ai_summary,
    })
    .select()
    .single();
  if (error) throw new ScreeningError(`Saving session failed: ${error.message}`, 500);

  // Prefer the submission for this job order; otherwise any submission the candidate has.
  let q = supabase.from('client_submissions').update({ stage: 'AI Voice Screen' }).eq('candidate_id', ids.candidateId);
  if (ids.jobOrderId) q = q.eq('job_order_id', ids.jobOrderId);
  let { data: moved, error: moveErr } = await q.select('id');
  if (!moveErr && !moved?.length && ids.jobOrderId) {
    ({ data: moved, error: moveErr } = await supabase
      .from('client_submissions')
      .update({ stage: 'AI Voice Screen' })
      .eq('candidate_id', ids.candidateId)
      .select('id'));
  }
  if (moveErr) console.warn('client_submissions stage update failed:', moveErr.message);
  return { session: data, stageUpdated: (moved?.length ?? 0) > 0 };
}
