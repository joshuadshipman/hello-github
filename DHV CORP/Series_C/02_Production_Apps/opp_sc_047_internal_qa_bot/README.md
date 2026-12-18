# OPP-SC-047 — Series C Internal AI Q&A Bot (Light)

Addressing requestor signal: `"[HN ^59] Launch HN: Almanac (YC S26) – AI that knows your company"`.

Internal enterprise teams and customer-facing support reps need immediate, factual, verified answers regarding company products, pricing tiers, emergency routing protocols, compliance policies, and architectural boundaries without hallucination or metered API costs.

## What it does
- **`ask`** — Answers natural language company questions grounded strictly in validated internal sources with confidence scores, full source citations, and primary snippets.
- **`search`** — BM25/TF-IDF semantic keyword retrieval with query tokenization, title boosting, and tag matching.
- **`digest`** — Provides an overview breakdown of indexed company categories and document counts.
- **Zero External Dependencies / $0 Spend** — Uses pure local deterministic Node.js algorithms; no metered OpenAI/Gemini/Anthropic calls required for core indexing and retrieval.

## Quick Start CLI
```bash
# Inquire about pricing
node cli.js ask "How much does AgentAngel cost for trade contractors?"

# Query emergency routing protocol
node cli.js ask "What happens during an after-hours burst pipe emergency?"

# Query compliance boundaries
node cli.js ask "What are the Twilio A2P 10DLC compliance rules?"

# Search documents
node cli.js search "spanish bilingual voice"

# View topic digest
node cli.js digest
```

## Running Verification Tests
```bash
node --test test/qa_bot.test.js
```
