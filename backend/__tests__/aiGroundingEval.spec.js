const { runGroundingEvals } = require('../scripts/aiGroundingEval');

describe('AI Grounding Regression Evals', () => {
  const origGroqKey = process.env.GROQ_API_KEY;
  const origGoogleKey = process.env.GOOGLE_AI_API_KEY;

  beforeAll(() => {
    // Run deterministic offline grounding eval in CI / unit tests
    delete process.env.GROQ_API_KEY;
    delete process.env.GOOGLE_AI_API_KEY;
  });

  afterAll(() => {
    if (origGroqKey) process.env.GROQ_API_KEY = origGroqKey;
    if (origGoogleKey) process.env.GOOGLE_AI_API_KEY = origGoogleKey;
  });

  it('passes zero-hallucination, budget cap, stock, and owned-role invariants', async () => {
    const report = await runGroundingEvals();
    expect(report.failures).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.metrics.loadoutCost).toBeLessThanOrEqual(1500);
    expect(report.metrics.loadoutSlots).toBeGreaterThan(0);
  });
});
