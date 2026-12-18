/* telemetry_dashboard — owner-portal preview. The single dashboard renderer in the
   codebase; demo_widget.js renderDashboardMockup() delegates here.

   IA-01: this is a sales demo, so every number on it is simulated by definition.
   data_source is REQUIRED by the schema for this card and the badge is painted in the
   header — not buried in a footnote. */
(function (root, factory) {
    'use strict';
    var mod = factory(function () {
        if (typeof window !== 'undefined' && window.AAGenUI) return window.AAGenUI;
        return require('../gen_ui_registry.js');
    });
    if (typeof module === 'object' && module.exports) module.exports = mod;
    else if (root.AAGenUI) {
        root.AAGenUI.registerCard(mod.type, mod.render);
        root.AAGenUI.registerBuilder(mod.type, mod.build);
    }
})(typeof self !== 'undefined' ? self : this, function (reg) {
    'use strict';

    function render(payload, doc) {
        var D = reg().dom;
        var s = D.shell(doc, payload);
        s.card.classList.add('aa-genui-telemetry', 'aa-genui-vp-' + payload.viewport);

        var grid = D.el(doc, 'div', 'aa-genui-metrics');
        payload.metrics.forEach(function (m) {
            var cell = D.el(doc, 'div', 'aa-genui-metric');
            cell.appendChild(D.el(doc, 'div', 'aa-genui-label', m.label));
            var v = D.el(doc, 'div', 'aa-genui-metric-val', m.value);
            if (m.tone && m.tone !== 'normal') v.classList.add('aa-genui-tone-' + m.tone);
            cell.appendChild(v);
            grid.appendChild(cell);
        });
        s.body.appendChild(grid);
        return D.footNote(doc, s.card, payload.note);
    }

    /* build(rawDashboard, opts) -> card payload.
       rawDashboard is a VERTICAL_DATA[key].dashboard object. Degrades on verticals with
       no scripted data (D3): missing branches fall back to copy, never throw. */
    function build(raw, opts) {
        raw = raw || {};
        opts = opts || {};
        var t = raw.triage_payload || {};
        var l = raw.liability_triage || {};
        var meta = raw.call_metadata || {};
        var viewport = opts.viewport === 'mobile' ? 'mobile' : 'laptop';

        var crm = t.housecall_pro_sync ? 'Housecall Pro (connected)'
            : t.crm_lead_sync ? 'CRM HubSync (connected)'
            : (l.litify_sync_status || t.clio_sync_status) ? 'Salesforce / Litify (connected)'
            : 'CRM sync (connected)';

        var metrics = [
            { label: 'Active triage class', value: t.primary_classification || l.primary_classification || 'Inbound routing' },
            { label: 'Provisioned line', value: meta.inbound_number || opts.fallbackNumber || 'Pending provisioning' }
        ];
        if (viewport === 'laptop') {
            metrics.push({ label: 'Ecosystem target CRM', value: crm });
            metrics.push({ label: 'Specialist profile', value: raw.specialist_id || 'general onboarding' });
        } else {
            metrics.push({ label: 'Dispatcher status', value: 'Technician dispatched', tone: 'positive' });
            metrics.push({ label: 'Lead details', value: 'Call transcript synced' });
        }
        if (t.urgency_score || l.urgency_score) {
            metrics.push({ label: 'Urgency score', value: String(t.urgency_score || l.urgency_score), tone: 'urgent' });
        }

        return {
            card: 'telemetry_dashboard',
            version: 1,
            title: (viewport === 'laptop' ? 'Command portal' : 'Telemetry hub'),
            subtitle: opts.title || 'Owner dashboard preview',
            viewport: viewport,
            data_source: 'sample',
            badge: 'SAMPLE',
            metrics: metrics.slice(0, 8),
            note: 'Simulated owner-portal view for this demo. Not a live account feed.'
        };
    }

    return { type: 'telemetry_dashboard', render: render, build: build };
});
