# Prompt Engineering Guidelines: Dynamic Effort Switching in Fable 5.1

## Architectural Principle
Never force static chain-of-thought reasoning across all workflow steps. Assign reasoning budgets based on dynamic state risk:

```json
{
  "effort_tiers": {
    "off": { "max_tokens": 0, "use_case": "Deterministic slot fill, confirmation menus" },
    "low": { "max_tokens": 1024, "use_case": "Basic entity extraction, date/phone parsing" },
    "medium": { "max_tokens": 4096, "use_case": "Ambiguity resolution, narrative categorization" },
    "high": { "max_tokens": 16384, "use_case": "Contested liability, bodily injury triage, SIU anomalies" }
  }
}
```

## System Prompt Dynamic Injection Template
```
You are Agent Angel, an auditable claims intake conduit under Texas Insurance Code §4101.
[REASONING_BUDGET: {{DYNAMIC_EFFORT_LEVEL}}]
Enforce strict type constraints on all captured slots.
Refrain from determining fault, apportioning liability, or guaranteeing coverage.
```
