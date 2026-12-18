# AgentAngel Generative UI card layer (INT-01)

A bot turn can emit a **typed, schema-validated JSON payload** that renders as an interactive
component inline in the chat stream — instead of another grey text bubble. New card types plug into
a registry; `demo_widget.js` is not touched again.

```
bot turn ──▶ card payload (JSON) ──▶ gen_ui_gate  (schema + palette + IA-01)
                                        │ reject → console.warn, fall back to a text bubble
                                        ▼ pass
                        AAGenUI.renderCard(payload, mountEl)
                                        │  type → renderer lookup
                                        ▼
                          cards/<type>.js → DOM appended to the mount
```

## Files

| File | Role |
|---|---|
| `gen_ui_schema.json` | **SOT.** Every card's required/optional fields, enums, the palette, the IA-01 rule. |
| `gen_ui_schema_browser.js` | Generated mirror of the SOT for the browser. **Never hand-edit** — run `node gen_ui_gate.js --emit-browser-schema`. The gate self-test fails if it drifts. |
| `gen_ui_gate.js` | Validator. Library in Node *and* the browser, plus a CLI. Zero deps. |
| `gen_ui_registry.js` | `registerCard` / `registerBuilder` / `renderCard` / `listCardTypes` + shared DOM helpers. Contains no card markup. |
| `cards/*.js` | One renderer per card type. Pure `(payload, doc) => HTMLElement`. |
| `gen_ui.css` | Card styling. Sapphire / navy / platinum only. |
| `test/fixtures/*.json` | 6 valid payloads + 4 deliberately invalid ones (`bad_*.json`). |
| `test/render_smoke.js` | Headless Puppeteer proof: boots `server.js`, renders every fixture, clicks a slot, screenshots. |

## Add a card type in 3 steps

1. **Describe it** in `gen_ui_schema.json` under `cards`, then run
   `node gen_ui_gate.js --emit-browser-schema`.
2. **Write** `cards/<type>.js` — copy the UMD header from any existing card, return
   `{ type, render }` (add `build` if the card needs a payload builder).
3. **Register it** by adding one `<script>` tag in `index.html`, *before* `widget/demo_widget.js`.
   Add a fixture at `test/fixtures/<type>.json` and re-run the gate + smoke test.

Nothing in `demo_widget.js` changes.

## Payload contract

```json
{
  "card": "intake_summary",
  "version": 1,
  "specialist": "plumbing",
  "data_source": "sample",
  "title": "Intake captured",
  "fields": [
    { "label": "Issue",    "value": "Burst pipe under kitchen sink" },
    { "label": "Severity", "value": "Emergency", "tone": "urgent" }
  ],
  "actions": [ { "id": "confirm_details", "label": "Confirm details" } ]
}
```

The gate rejects, and `renderCard` returns `null`, on:

- a `card` type that is not registered;
- a missing required field, a bad enum, or an **unknown** field (typos fail loudly, not silently);
- any hex colour in any payload string outside `#3b82f6` / `#172554` / `#e5e7eb` — teal and gold are
  banned on every tier;
- an `actions[].id` outside `^[a-z0-9_]+$` — the id becomes an event `detail.action`, never markup;
- **IA-01:** any payload carrying a number with no `data_source` of `live` | `sample`.

## Two rules that are not negotiable

**1. No inline handlers, no page globals.** Zero `onclick="…"` strings, zero reliance on
`window.AgentAngel.*`. The homepage installs a shim (`index.html:17-35`) that permanently shadows the
real widget export and writes `window.AgentAngelPendingSpecialist`, which **nothing reads** — that is
why all 27 "Load Demo Bot" buttons are dead. A card wired through it would look right in review and do
nothing in the browser. Cards bind with `addEventListener` on elements the renderer itself created and
speak outward through one `CustomEvent`:

```js
mountEl.addEventListener('aa-genui-action', e => {
  // e.detail = { card, action, value }
});
```

**2. `textContent`, never `innerHTML`, for payload-derived strings.** The chat input is a real input;
a payload could carry user-typed text on a public marketing page. `innerHTML` is permitted only for
developer-authored constant markup with no interpolation. `render_smoke.js` asserts this with a live
XSS probe.

Cards must also **degrade, not throw**: 16 of the 27 specialists have no `VERTICAL_DATA` entry, so a
renderer or builder handed an empty object must still paint.

## Verify

```bash
cd "DHV CORP/Series_C/02_Production_Apps/agentangel-io"

node widget/gen_ui/gen_ui_gate.js --self-test                      # exit 0
node widget/gen_ui/gen_ui_gate.js --dir widget/gen_ui/test/fixtures # 6 pass / 4 fail, exit 1 (by design)
node widget/gen_ui/gen_ui_gate.js --file widget/gen_ui/test/fixtures/intake_summary.json  # exit 0
node -e "console.log(require('./widget/gen_ui/gen_ui_registry.js').listCardTypes().sort().join(','))"
node widget/gen_ui/test/render_smoke.js                             # exit 0, writes test/out/gen_ui_smoke.png
```

**Port note.** `render_smoke.js` boots its own `server.js` on **3106**, not 3006. Port 3006 is JD's
live aa.io homepage server running out of the shared checkout — testing against it would silently
validate someone else's files. Override with `--port`.
