import { expect, test } from '@playwright/test';

const WORKER = 'http://localhost:8001';

interface CommandResult {
  action: 'source_candidates' | 'assign_client' | 'move_stage' | 'unknown';
  params: Record<string, string | number>;
  response: string;
  transcript: string;
  engine: string;
}

test.describe('POST /api/command/text', () => {
  test('GET /health reports the worker is up', async ({ request }) => {
    const res = await request.get(`${WORKER}/health`);
    expect(res.ok()).toBeTruthy();
    expect(await res.json()).toMatchObject({ ok: true, service: 'recrupilot-worker' });
  });

  test('parses an assign command', async ({ request }) => {
    const res = await request.post(`${WORKER}/api/command/text`, { data: { text: 'Assign Priya to Acme FinTech' } });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as CommandResult;
    expect(body.action).toBe('assign_client');
    expect(body.params).toMatchObject({ candidate: expect.stringMatching(/priya/i), client: expect.stringMatching(/acme/i) });
    expect(typeof body.response).toBe('string');
    expect(body.transcript).toBe('Assign Priya to Acme FinTech');
    expect(typeof body.engine).toBe('string');
  });

  test('parses a move-stage command', async ({ request }) => {
    const res = await request.post(`${WORKER}/api/command/text`, { data: { text: 'Move Priya to Client Interview' } });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as CommandResult;
    expect(body.action).toBe('move_stage');
    expect(body.params).toMatchObject({ stage: 'Client Interview' });
  });

  test('returns unknown for unmappable text', async ({ request }) => {
    const res = await request.post(`${WORKER}/api/command/text`, { data: { text: 'xyzzy plugh nothing here' } });
    expect(res.status()).toBe(200);
    const body = (await res.json()) as CommandResult;
    expect(body.action).toBe('unknown');
    expect(body.response.length).toBeGreaterThan(0);
  });

  test('rejects an empty body with 400', async ({ request }) => {
    const res = await request.post(`${WORKER}/api/command/text`, { data: {} });
    expect(res.status()).toBe(400);
    expect(await res.json()).toHaveProperty('error');
  });
});
