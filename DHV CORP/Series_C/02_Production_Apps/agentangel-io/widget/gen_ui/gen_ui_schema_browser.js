/* GENERATED FROM gen_ui_schema.json BY `node gen_ui_gate.js --emit-browser-schema` — DO NOT EDIT */
window.AA_GEN_UI_SCHEMA = {
  "$id": "aa-gen-ui-card-schema",
  "schema_version": 1,
  "description": "Single source of truth for AgentAngel Generative UI card payloads. gen_ui_gate.js reads THIS FILE - it never carries a hardcoded copy. The browser mirror gen_ui_schema_browser.js is generated from this file by `node gen_ui_gate.js --emit-browser-schema` and the gate self-test fails if the two drift.",
  "palette": {
    "allowed_hex": ["#3b82f6", "#172554", "#e5e7eb"],
    "note": "Sapphire / navy / platinum only. Zero teal, zero gold, all tiers. Any hex in any payload string outside this set is a hard reject."
  },
  "journey": {
    "description": "Pass 2 end-to-end caller/buyer persona journey. Single source of truth for stage order and the SMS handoff SLA, mirrored verbatim into gen_ui_schema_browser.js so client code and the gate test suite never hardcode a second copy.",
    "sms_handoff_sla_ms": 5000,
    "stages": [
      { "stage": "intake", "label": "First touch / voice-webchat intake", "card": "intake_summary" },
      { "stage": "sms_handoff", "label": "SMS link handoff", "card": null },
      { "stage": "dispatch", "label": "Preliminary ACORD / dispatch ticket", "card": "appointment_slots" },
      { "stage": "fulfillment", "label": "Stripe/Gumroad fulfillment", "card": "pricing_quote" }
    ]
  },
  "rules": {
    "action_id_pattern": "^[a-z0-9_]+$",
    "data_source_enum": ["live", "sample"],
    "data_source_required_when_numeric": true,
    "numeric_exempt_top_level_keys": ["version"],
    "ia01_note": "IA-01: a numeric field may never render as an unlabelled live metric. Any payload carrying a number must declare data_source live|sample, and renderers surface that label in the card header."
  },
  "common_properties": {
    "card": { "type": "string" },
    "version": { "type": "integer" },
    "specialist": { "type": "string" },
    "data_source": { "type": "string", "enum": ["live", "sample"] },
    "title": { "type": "string" },
    "subtitle": { "type": "string" },
    "note": { "type": "string" }
  },
  "cards": {
    "intake_summary": {
      "purpose": "Captured-fields card: label/value rows plus a tone pill.",
      "required": ["card", "version", "title", "fields"],
      "properties": {
        "fields": {
          "type": "array",
          "minItems": 1,
          "maxItems": 12,
          "items": {
            "type": "object",
            "required": ["label", "value"],
            "properties": {
              "label": { "type": "string" },
              "value": { "type": "string" },
              "tone": { "type": "string", "enum": ["normal", "urgent", "positive"] }
            }
          }
        },
        "actions": {
          "type": "array",
          "maxItems": 4,
          "items": {
            "type": "object",
            "required": ["id", "label"],
            "properties": {
              "id": { "type": "string", "pattern": "^[a-z0-9_]+$" },
              "label": { "type": "string" }
            }
          }
        },
        "recordType": { "type": "string" },
        "legalDisclaimer": { "type": "string" }
      }
    },
    "appointment_slots": {
      "purpose": "2-4 tappable slot buttons. Simulation only - books nothing, dials nothing.",
      "required": ["card", "version", "title", "slots"],
      "properties": {
        "slots": {
          "type": "array",
          "minItems": 2,
          "maxItems": 4,
          "items": {
            "type": "object",
            "required": ["id", "label"],
            "properties": {
              "id": { "type": "string", "pattern": "^[a-z0-9_]+$" },
              "label": { "type": "string" },
              "detail": { "type": "string" },
              "tone": { "type": "string", "enum": ["normal", "urgent", "positive"] }
            }
          }
        },
        "simulation": { "type": "boolean" }
      }
    },
    "telemetry_dashboard": {
      "purpose": "Owner-portal preview. Replaces renderDashboardMockup(). Every metric is simulated by definition, so data_source is required and the SAMPLE badge is rendered in the header.",
      "required": ["card", "version", "title", "viewport", "metrics", "data_source"],
      "properties": {
        "viewport": { "type": "string", "enum": ["laptop", "mobile"] },
        "badge": { "type": "string" },
        "metrics": {
          "type": "array",
          "minItems": 1,
          "maxItems": 8,
          "items": {
            "type": "object",
            "required": ["label", "value"],
            "properties": {
              "label": { "type": "string" },
              "value": { "type": "string" },
              "tone": { "type": "string", "enum": ["normal", "urgent", "positive"] }
            }
          }
        }
      }
    },
    "pricing_quote": {
      "purpose": "Tier + add-ons + monthly total. The card renders ONLY what the payload supplies; the caller sources numbers from server.js PRICING. source_authority names that origin so a price on a public page is always traceable.",
      "required": ["card", "version", "title", "data_source", "currency", "source_authority"],
      "properties": {
        "currency": { "type": "string", "enum": ["USD"] },
        "source_authority": { "type": "string" },
        "hidePrice": { "type": "boolean" },
        "tier": {
          "type": "object",
          "required": ["label"],
          "properties": {
            "label": { "type": "string" },
            "monthly_cents": { "type": "integer" }
          }
        },
        "addons": {
          "type": "array",
          "maxItems": 6,
          "items": {
            "type": "object",
            "required": ["name"],
            "properties": {
              "name": { "type": "string" },
              "price_cents": { "type": "integer" }
            }
          }
        },
        "total_cents": { "type": "integer" }
      }
    },
    "objection_rebuttal": {
      "purpose": "Objection -> rebuttal pairs as an expandable list. Feeds #aa-btn-objections.",
      "required": ["card", "version", "title", "items"],
      "properties": {
        "items": {
          "type": "array",
          "minItems": 1,
          "maxItems": 8,
          "items": {
            "type": "object",
            "required": ["objection", "rebuttal"],
            "properties": {
              "objection": { "type": "string" },
              "rebuttal": { "type": "string" }
            }
          }
        }
      }
    },
    "photo_request": {
      "purpose": "Upload-prompt card with a simulated thumbnail tray. Grounded in api/chat.js CORE FUNCTION 4 (REQUEST PHOTOS). Performs no upload and no network call.",
      "required": ["card", "version", "title", "prompt"],
      "properties": {
        "prompt": { "type": "string" },
        "accepted": {
          "type": "array",
          "maxItems": 6,
          "items": { "type": "string" }
        },
        "thumbnails": {
          "type": "array",
          "maxItems": 4,
          "items": {
            "type": "object",
            "required": ["label"],
            "properties": {
              "label": { "type": "string" },
              "glyph": { "type": "string" }
            }
          }
        },
        "simulation": { "type": "boolean" },
        "actions": {
          "type": "array",
          "maxItems": 4,
          "items": {
            "type": "object",
            "required": ["id", "label"],
            "properties": {
              "id": { "type": "string", "pattern": "^[a-z0-9_]+$" },
              "label": { "type": "string" }
            }
          }
        }
      }
    }
  }
};
