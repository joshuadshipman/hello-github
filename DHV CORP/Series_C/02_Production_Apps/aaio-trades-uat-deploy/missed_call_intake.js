/**
 * DHV Series C - Missed Call Intake Module
 * Task ID: SD-BUILD-MISSED-CALL-INTAKE-HAS-NO-01
 * Branding: Sapphire #3b82f6, Navy #172554, Platinum #e5e7eb
 * No external dependencies. Zero-cost client-side execution.
 */

(function() {
    'use strict';

    const CONFIG = {
        STORAGE_KEY: 'dhv_missed_call_intake',
        BRAND_COLORS: {
            sapphire: '#3b82f6',
            navy: '#172554',
            platinum: '#e5e7eb'
        },
        ACORD_FIELDS: {
            POLICYHOLDER_INTENT: 'POLICYHOLDER_INTENT_STATUS',
            CONTACT_NAME: 'CONTACT_NAME',
            CONTACT_EMAIL: 'CONTACT_EMAIL',
            REASON_FOR_MISS: 'REASON_FOR_MISS',
            PREFERRED_TIME: 'PREFERRED_RESCHEDULE_TIME'
        }
    };

    function renderMissedCallIntake(callData) {
        if (document.getElementById('dhv-missed-call-modal')) return;

        const modal = document.createElement('div');
        modal.id = 'dhv-missed-call-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'dhv-modal-title');

        modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(23, 37, 84, 0.8);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 9999;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        `;

        modal.innerHTML = `
            <div style="background: #ffffff; width: 90%; max-width: 480px; border-radius: 8px; border: 1px solid ${CONFIG.BRAND_COLORS.platinum}; overflow: hidden; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1);">
                <div style="background: ${CONFIG.BRAND_COLORS.navy}; color: #ffffff; padding: 16px 20px;">
                    <h3 id="dhv-modal-title" style="margin: 0; font-size: 1.15rem; font-weight: 600;">We Missed Your Demo Call</h3>
                    <p style="margin: 4px 0 0 0; font-size: 0.85rem; color: ${CONFIG.BRAND_COLORS.platinum};">Let us know how we can reconnect or capture your intake details.</p>
                </div>
                <form id="dhv-missed-call-form" style="padding: 20px;">
                    <div style="margin-bottom: 12px;">
                        <label style="display: block; font-size: 0.85rem; font-weight: 500; color: #374151; margin-bottom: 4px;">Your Name</label>
                        <input type="text" id="dhv-caller-name" required value="${callData.prospectName || ''}" style="width: 100%; padding: 8px 12px; border: 1px solid #d1d5db; border-radius: 4px; box-sizing: border-box;">
                    </div>
                    <div style="margin-bottom: 12px;">
                        <label style="display: block; font-size: 0.85rem; font-weight: 500; color: #374151; margin-bottom: 4px;">Phone Number</label>
                        <input type="tel" id="dhv-caller-phone" required value="${callData.phone || ''}" style="width: 100%; padding: 8px 12px; border: 1px solid #d1d5db; border-radius: 4px; box-sizing: border-box;">
                    </div>
                    <div style="margin-bottom: 12px;">
                        <label style="display: block; font-size: 0.85rem; font-weight: 500; color: #374151; margin-bottom: 4px;">Reason for Missing the Call</label>
                        <select id="dhv-miss-reason" style="width: 100%; padding: 8px 12px; border: 1px solid #d1d5db; border-radius: 4px; box-sizing: border-box; background: #fff;">
                            <option value="Busy / In Transit">Busy / In Transit</option>
                            <option value="Technical Issue">Technical / Audio Issue</option>
                            <option value="Need Later Time">Need a Later Time</option>
                            <option value="Other">Other</option>
                        </select>
                    </div>
                    <div style="margin-bottom: 16px;">
                        <label style="display: block; font-size: 0.85rem; font-weight: 500; color: #374151; margin-bottom: 4px;">Best Callback Window</label>
                        <input type="text" id="dhv-callback-window" placeholder="e.g. Tomorrow at 10 AM" style="width: 100%; padding: 8px 12px; border: 1px solid #d1d5db; border-radius: 4px; box-sizing: border-box;">
                    </div>
                    <div style="display: flex; justify-content: flex-end; gap: 8px;">
                        <button type="button" id="dhv-modal-dismiss" style="padding: 8px 14px; background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; border-radius: 4px; cursor: pointer;">Dismiss</button>
                        <button type="submit" style="padding: 8px 16px; background: ${CONFIG.BRAND_COLORS.sapphire}; color: #ffffff; border: none; border-radius: 4px; cursor: pointer; font-weight: 500;">Submit Details</button>
                    </div>
                </form>
            </div>
        `;

        document.body.appendChild(modal);

        document.getElementById('dhv-modal-dismiss').addEventListener('click', function() {
            modal.remove();
        });

        document.getElementById('dhv-missed-call-form').addEventListener('submit', function(e) {
            e.preventDefault();
            const record = {
                timestamp: new Date().toISOString(),
                callerName: document.getElementById('dhv-caller-name').value,
                phoneNumber: document.getElementById('dhv-caller-phone').value,
                reason: document.getElementById('dhv-miss-reason').value,
                callbackWindow: document.getElementById('dhv-callback-window').value,
                intentStatus: 'RECOVERED_LEAD',
                callId: callData.callId || ('MISSED-' + Date.now())
            };

            let stored = [];
            try {
                stored = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEY) || '[]');
            } catch (_) {}
            stored.push(record);
            localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(stored));

            modal.innerHTML = `
                <div style="background: #ffffff; width: 90%; max-width: 400px; padding: 24px; border-radius: 8px; text-align: center; border: 1px solid ${CONFIG.BRAND_COLORS.platinum};">
                    <h4 style="color: ${CONFIG.BRAND_COLORS.navy}; margin: 0 0 8px 0; font-size: 1.1rem;">Details Received</h4>
                    <p style="color: #4b5563; font-size: 0.9rem; margin-bottom: 16px;">We have updated your file. A technician or specialist will follow up shortly.</p>
                    <button id="dhv-success-close" style="padding: 6px 14px; background: ${CONFIG.BRAND_COLORS.sapphire}; color: #ffffff; border: none; border-radius: 4px; cursor: pointer;">Close</button>
                </div>
            `;
            document.getElementById('dhv-success-close').addEventListener('click', () => modal.remove());
        });
    }

    if (typeof window !== 'undefined') {
        window.DHVMissedCallIntake = {
            render: renderMissedCallIntake,
            CONFIG: CONFIG
        };
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            renderMissedCallIntake,
            CONFIG
        };
    }
})();
