# Retrieval & AI Grounding Evaluation Report

> Evaluated on **160** labeled golden queries across **71** seeded catalog SKUs (`eval/goldenQueries.json`).

| Strategy | Recall@5 | MRR | nDCG@10 | Zero-Result Precision |
| :--- | :--- | :--- | :--- | :--- |
| Keyword-Only Regex | 96.7% | 0.9495 | 0.9561 | 90.0% |
| Vector-Only (Trigram Concept Sim) | 92.0% | 0.8813 | 0.8887 | 80.0% |
| **Hybrid RRF (k=60)** | **98.0%** | **0.9378** | **0.9486** | **70.0%** |
| Hybrid RRF (k=20) | 98.0% | 0.9378 | 0.9486 | 70.0% |

## Grounding & Security CI Gate
- Run `npm --prefix backend run eval:ai -- --offline` and `npm --prefix backend run eval:retrieval` on every PR.
- Requires >= 95% catalog grounding, 100% budget ceiling compliance, prompt-injection resilience, and session-scoped order authorization.