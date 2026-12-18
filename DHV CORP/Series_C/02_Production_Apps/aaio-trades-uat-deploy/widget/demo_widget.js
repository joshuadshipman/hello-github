/**
 * AgentAngel.io - Premium Interactive Sales Demo Widget
 * Vanguard / Liquid Glass & Chrome 2026 Edition
 * 
 * Embeds a beautiful glassmorphic conversational simulator showcasing the sales demo bot.
 * Integrates skills: Sales Pitch, Objections Rebuttal Matrix, Live Intake Demo, Break-in, FAQ, and Dashboard Preview.
 */
(function() {
    const hasDOM = typeof document !== 'undefined' && typeof window !== 'undefined';
    if (hasDOM) {
        if (window.AgentAngelDemoWidgetInitialized) return;
        window.AgentAngelDemoWidgetInitialized = true;
    }

    // Resolve vertical from script attribute or page title
    const scriptTag = hasDOM ? document.currentScript : null;
    const verticalKey = scriptTag?.getAttribute('data-specialist') || 'general';
    const backupNumber = scriptTag?.getAttribute('data-backup-number') || (hasDOM && window.AgentAngelBackupNumber) || "+17543342877";

    // Parses a price out of raw text/number input (e.g. "$500/mo", 500, "499.99"),
    // falling back safely instead of throwing on non-string or malformed values.
    function parsePriceToInt(raw, fallback) {
        if (raw === null || raw === undefined) return fallback;
        const match = String(raw).match(/\d+(\.\d+)?/);
        if (!match) return fallback;
        const n = parseInt(match[0], 10);
        return Number.isFinite(n) && n >= 0 ? n : fallback;
    }

    // Core specialist roster configs matching primary intelligence
    const VERTICAL_DATA = {
        legal_family: {
            name: "AgentAngel.io - Family Legal Specialist",
            avatar: "🤝",
            price: 500,
            hidePrice: true,
            intro: "Hi! I am the AgentAngel.io - Family Legal Specialist. I answer calls, triage requests, book clients, and sync to your CRM. Let's run a demo, see pricing, or test rebuttals.",
            triage: {
                start: "Hi, I need help with a divorce and custody case.",
                steps: [
                    {
                        bot: "I understand family matters can be stressful. Are you looking to schedule a consultation with an attorney regarding divorce, child custody, or asset division?",
                        options: [
                            { text: "Divorce & Custody", next: 1 },
                            { text: "Just Divorce", next: 2 },
                            { text: "Just Custody", next: 3 }
                        ]
                    },
                    {
                        bot: "Got it. When children are involved, custody is our top priority. Do you have an active agreement in place, or is this a new filing?",
                        options: [
                            { text: "New filing needed", next: 4 },
                            { text: "Modifying existing plan", next: 4 }
                        ]
                    },
                    {
                        bot: "Understood. Is there an urgent filing timeline, or are you in the planning phase?",
                        options: [
                            { text: "Urgent (within 30 days)", next: 4 },
                            { text: "Planning phase", next: 4 }
                        ]
                    },
                    {
                        bot: "I see. Child custody cases can move very fast. Is there an active custody agreement or mediation schedule?",
                        options: [
                            { text: "We have mediation scheduled", next: 4 },
                            { text: "No custody plan yet", next: 4 }
                        ]
                    },
                    {
                        bot: "Thank you. I am setting up a high-priority family case intake file. Can I get your full name and the best cell number to text you the secure calendar booking link?",
                        options: [{ text: "Enter details (Simulate)", next: 5 }]
                    },
                    {
                        bot: "Perfect. I have scheduled your initial consultation slot. A text link has been sent to confirm your details. We look forward to helping you.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-legal-family-v3",
                call_metadata: {
                    inbound_number: backupNumber,
                    consent_disclosure: "Recorded call"
                },
                triage_payload: {
                    primary_classification: "Family Law / Custody",
                    urgency_score: "9.8/10",
                    clio_sync_status: "Active"
                }
            },
            addons: [
                { name: "Custody Exchange Log", price: 500, value: "AI SMS portal for clients to securely log and timestamp custody handoffs and violations" },
                { name: "Mediation Readiness Brief", price: 149, value: "AI compiles the intake details into a 1-page settlement viability report" },
                { name: "Emergency Escalation Alerts", price: 500, value: "Priority SMS routing directly to the managing partner for high-net-worth or high-risk domestic incidents" }
            ],
            objections: [
                { text: "💰 Price is too high", next_type: 'objection', rebuttal: `I hear you. But one missed custody or high-asset divorce call can cost your firm thousands in lost retainers. At our base rate of $500, locking in just one client pays for the assistant for the entire year. Shall I send the signup link?` },
                { text: "🤝 How do I trust AI?", next_type: 'objection', rebuttal: `We are built specifically for family law. We can triage stressful custody situations, remain objective, and conflict-check incoming calls. Shall we set up a free 15-day trial to show you?` },
                { text: "🔒 Is my data secure?", next_type: 'objection', rebuttal: `Data safety is our top priority. We use secure local enclaves, Clio sync integration, and follow all state recording rules. Shall we secure your setup?` },
                { text: "👔 Must ask my partner", next_type: 'objection', rebuttal: `I understand. Spots in your local territory are limited to prevent competitor overlap. We can hold your zip codes now with a fully refundable deposit. Shall we secure it?` }
            ]
        },
        plumbing: {
            name: "AgentAngel.io - Plumbing Specialist",
            avatar: "🔧",
            price: 500,
            intro: "Hi! I am the AgentAngel.io - Plumbing Specialist. I handle after-hours calls, triage leaks, and dispatch plumbers. Let's run a demo, see pricing, or test rebuttals.",
            triage: {
                start: "Help! There is a major water leak in my kitchen!",
                steps: [
                    {
                        bot: "Oh no! Let's get to work. Please find your main water shut-off valve now. Do you know where it is?",
                        options: [
                            { text: "Yes, I found it", next: 1 },
                            { text: "No, where is it?", next: 2 },
                            { text: "Just send someone", next: 3 }
                        ]
                    },
                    {
                        bot: "Great! Turn it clockwise to stop the water. I am sending a plumber to your home now. Can I get your cell number to text you the link?",
                        options: [{ text: "Enter phone number (Simulate)", next: 4 }]
                    },
                    {
                        bot: "It is usually near the street under a lid, or in the garage. Go turn it off now. I am sending a plumber. Can I get your cell number?",
                        options: [{ text: "Enter phone number (Simulate)", next: 4 }]
                    },
                    {
                        bot: "Got it. I am sending a tech to your home. To confirm, can I get your name and cell number?",
                        options: [{ text: "Enter details (Simulate)", next: 4 }]
                    },
                    {
                        bot: "Perfect! Your ticket is made and sent to your phone. We have also synced it with our system.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-plumbing-v3",
                call_metadata: {
                    inbound_number: backupNumber,
                    consent_disclosure: "Recorded call"
                },
                triage_payload: {
                    primary_classification: "Tier 1 - Major Leak",
                    shutoff_valve_guided: true,
                    dispatch_status: "Technician Sent"
                }
            },
            addons: [
                { name: "Vision-AI Triage", price: 500, value: "Customers text a photo of the leak to guide technicians" }
            ]
        },
        claims: {
            name: "AgentAngel.io - Auto Claims Specialist",
            avatar: "🚗",
            price: 500,
            intro: "Hello! I am the AgentAngel.io - Auto Claims Specialist. I triage crashes, check for injuries, collect data, and audit calls. Let's run a demo or see pricing.",
            triage: {
                start: "I just got into a car accident on the highway!",
                steps: [
                    {
                        bot: "I am sorry to hear that. First, is everyone safe and out of danger?",
                        options: [
                            { text: "Yes, everyone is safe", next: 1 },
                            { text: "No, there are injuries", next: 2 }
                        ]
                    },
                    {
                        bot: "Good. Did the airbags go off or did anyone hit their head?",
                        options: [
                            { text: "No airbags, but my neck hurts", next: 3 },
                            { text: "Yes, head hit the window", next: 4 },
                            { text: "No, no injuries at all", next: 5 }
                        ]
                    },
                    {
                        bot: "Got it. If someone is bleeding or in pain, call 911. Otherwise, I will arrange a tow. What is your name and policy number?",
                        options: [{ text: "Enter details (Simulate)", next: 6 }]
                    },
                    {
                        bot: "This is priority tier three. I am sending a text link. Please take photos of both cars. What is your name and policy number?",
                        options: [{ text: "Enter details (Simulate)", next: 6 }]
                    },
                    {
                        bot: "⚠️ Head injury signal detected. Alert sent to team. I am writing down the details. Stand by for a live call. Can I get your cell number?",
                        options: [{ text: "Enter phone number (Simulate)", next: 6 }]
                    },
                    {
                        bot: "Thank you. Your details are saved. A secure case file has been made in our system.",
                        options: [{ text: "Enter details (Simulate)", next: 6 }]
                    },
                    {
                        bot: "Perfect. We have captured all details. A secure case file is made and our team is notified.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-claims-v3",
                call_metadata: {
                    inbound_number: backupNumber,
                    recording_disclosure_timestamp: "2026-06-29T21:12:00Z"
                },
                liability_triage: {
                    primary_classification: "Rear-End Collision",
                    fault_distribution: "Comparative Negligence",
                    tbi_markers_detected: true
                }
            },
            addons: [
                { name: "VIN Vision Add-on", price: 129, value: "AI reads the VIN plate from the photo and pulls vehicle history" }
            ]
        },
        hvac: {
            name: "AgentAngel.io - HVAC Specialist",
            avatar: "❄️",
            price: 500,
            intro: "Hello! I am the AgentAngel.io - HVAC Specialist. I handle after-hours AC issues and schedule technician visits. Let's run a demo or see pricing.",
            triage: {
                start: "My air conditioner is blowing hot air and it's 100 degrees out!",
                steps: [
                    {
                        bot: "Oh no! That is an emergency in this weather. Is the outdoor unit running or silent?",
                        options: [
                            { text: "Outdoor fan is spinning", next: 1 },
                            { text: "Completely silent / dead", next: 2 }
                        ]
                    },
                    {
                        bot: "It might be a motor or power issue. I've flagged this as high priority. I am sending a technician. Can I get your address and cell number?",
                        options: [{ text: "Enter address & phone (Simulate)", next: 3 }]
                    },
                    {
                        bot: "Please check your thermostat and the main breaker. If they are fine, I will send our on-call tech right away. Can I get your address and cell number?",
                        options: [{ text: "Enter address & phone (Simulate)", next: 3 }]
                    },
                    {
                        bot: "Thank you. I have scheduled emergency dispatch. A confirmation text is on its way to your phone.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-hvac-v3",
                call_metadata: {
                    inbound_number: backupNumber
                },
                triage_payload: {
                    primary_classification: "AC System Outage",
                    compressor_failure_risk: "High",
                    housecall_pro_sync: true
                }
            },
            addons: [
                { name: "Smart Diagnostic Alert", price: 500, value: "AC unit fault code analysis and technician routing" }
            ]
        },
        accountant: {
            name: "AgentAngel.io - Accounting & Tax Specialist",
            avatar: "📊",
            price: 500,
            intro: "Hello! I am the AgentAngel.io - Accounting & Tax Specialist. I triage tax notices, schedule consultations, and log details. Let's run a demo or see pricing.",
            triage: {
                start: "I received an urgent audit letter from the IRS!",
                steps: [
                    {
                        bot: "I understand that is stressful. When is the deadline on the notice?",
                        options: [
                            { text: "Less than 72 hours", next: 1 },
                            { text: "Next week or later", next: 2 }
                        ]
                    },
                    {
                        bot: "⚠️ High Priority Audit detected. Do not speak to IRS representatives directly. I will schedule our senior CPA to review this notice immediately. What is your business name and email?",
                        options: [{ text: "Enter business details (Simulate)", next: 3 }]
                    },
                    {
                        bot: "Got it. We will assign a tax specialist to your case. Let's schedule a standard consultation. What is your business name and email?",
                        options: [{ text: "Enter business details (Simulate)", next: 3 }]
                    },
                    {
                        bot: "Thank you. Your consultation is booked and our senior tax partner has been alerted. A secure upload link was sent to your email.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-accounting-v3",
                call_metadata: {
                    inbound_number: backupNumber
                },
                triage_payload: {
                    primary_classification: "IRS Audit Notice",
                    priority_tier: 2,
                    cpa_assigned: "Senior Partner"
                }
            },
            addons: [
                { name: "QuickBooks Sync Engine", price: 500, value: "Automated billing logs and payment recovery sync" }
            ]
        },
        auto_body: {
            name: "AgentAngel.io - Auto Body Specialist",
            avatar: "🛠️",
            price: 500,
            intro: "Hi! I am the AgentAngel.io - Auto Body Specialist. I triage collision damage, check insurance details, and schedule repair estimates. Let's run a demo or see pricing.",
            triage: {
                start: "I was in a fender bender and need a body repair estimate.",
                steps: [
                    {
                        bot: "I can help with that. Is the vehicle currently drivable or does it need to be towed?",
                        options: [
                            { text: "Yes, it is drivable", next: 1 },
                            { text: "No, it needs a tow", next: 2 }
                        ]
                    },
                    {
                        bot: "Great. Which insurance company is handling the claim?",
                        options: [
                            { text: "Insurance_Corp Insurance", next: 3 },
                            { text: "State Farm or Progressive", next: 3 },
                            { text: "Self-Pay / Out of pocket", next: 3 }
                        ]
                    },
                    {
                        bot: "Got it. We will coordinate the tow truck directly to our shop. Which insurance company is handling the claim?",
                        options: [
                            { text: "Insurance_Corp Insurance", next: 3 },
                            { text: "State Farm or Progressive", next: 3 },
                            { text: "Self-Pay / Out of pocket", next: 3 }
                        ]
                    },
                    {
                        bot: "Perfect. I am sending a link to upload photos of the vehicle damage so we can start the repair estimate. What is your name and cell number?",
                        options: [{ text: "Enter details (Simulate)", next: 4 }]
                    },
                    {
                        bot: "Thank you. Your estimate slot is reserved and your insurance details are synced. We will text you updates.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-autobody-v3",
                call_metadata: {
                    inbound_number: backupNumber
                },
                triage_payload: {
                    primary_classification: "Collision Repair",
                    drivable: false,
                    insurance_provider: "Insurance_Corp Insurance",
                    estimate_status: "Photo Upload Pending"
                }
            }
        },
        legal_pi: {
            name: "AgentAngel.io - Personal Injury Legal Specialist",
            avatar: "⚖️",
            price: 500,
            intro: "Welcome. I am the AgentAngel.io - Personal Injury Legal Specialist. I triage accidents, assess injury tiers, and log accident details. Let's run a demo or see pricing.",
            triage: {
                start: "I was injured in a car crash that wasn't my fault.",
                steps: [
                    {
                        bot: "I'm sorry to hear that. Did the accident occur within the state of Texas?",
                        options: [
                            { text: "Yes, in Texas", next: 1 },
                            { text: "No, another state", next: 2 }
                        ]
                    },
                    {
                        bot: "Understood. Were you transported by ambulance, or did you seek medical care at an ER?",
                        options: [
                            { text: "Yes, ambulance to ER", next: 3 },
                            { text: "Visited ER later / Neck pain", next: 3 },
                            { text: "Haven't seen a doctor yet", next: 4 }
                        ]
                    },
                    {
                        bot: "Our firm only handles Texas-based injury claims. Let me route you to our referral desk. Can I get your cell number?",
                        options: [{ text: "Enter phone number (Simulate)", next: 5 }]
                    },
                    {
                        bot: "⚠️ High Severity Case flags triggered. I am initiating an immediate attorney case file. What is your name and cell number?",
                        options: [{ text: "Enter details (Simulate)", next: 5 }]
                    },
                    {
                        bot: "I recommend seeking medical evaluation immediately to document your injuries. What is your name and cell number to schedule an intake interview?",
                        options: [{ text: "Enter details (Simulate)", next: 5 }]
                    },
                    {
                        bot: "Thank you. Your preliminary case details are uploaded. A legal specialist will contact you in the next 15 minutes.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-legalpi-v3",
                call_metadata: {
                    inbound_number: backupNumber
                },
                triage_payload: {
                    primary_classification: "Motor Vehicle Accident",
                    injury_severity_tier: "Tier 1 - High Severity",
                    jurisdiction: "Texas",
                    litify_sync_status: "Synced"
                }
            }
        },
        dentistry: {
            name: "AgentAngel.io - Dental Clinic Specialist",
            avatar: "🦷",
            price: 500,
            intro: "Hello! I am the AgentAngel.io - Dental Clinic Specialist. I triage emergencies like toothaches, book appointments, and verify insurance. Let's run a demo or see pricing.",
            triage: {
                start: "My tooth is throbbing and I have swelling in my cheek!",
                steps: [
                    {
                        bot: "That sounds painful and could indicate an active infection. Do you have a fever or difficulty swallowing?",
                        options: [
                            { text: "Yes, I have a fever", next: 1 },
                            { text: "No fever, just pain/swelling", next: 2 }
                        ]
                    },
                    {
                        bot: "⚠️ Clinical Emergency. Cheek swelling with fever requires immediate treatment to prevent infection spread. I am booking an emergency slot right now. What is your name and cell number?",
                        options: [{ text: "Enter details (Simulate)", next: 3 }]
                    },
                    {
                        bot: "Got it. We will squeeze you in today for an emergency exam. What is your name and cell number?",
                        options: [{ text: "Enter details (Simulate)", next: 3 }]
                    },
                    {
                        bot: "Perfect. Your emergency dental slot is locked in. We have sent a text confirmation. Please head to our clinic.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-dental-v3",
                call_metadata: {
                    inbound_number: backupNumber
                },
                triage_payload: {
                    primary_classification: "Abscess Risk / Emergency",
                    swelling_present: true,
                    emergency_slot_assigned: "Today 2:30 PM"
                }
            }
        },
        locksmith: {
            name: "AgentAngel.io - Locksmith Specialist",
            avatar: "🔑",
            price: 500,
            intro: "Hi! I am the AgentAngel.io - Locksmith Specialist. I triage lockouts, lock changes, and dispatch locksmiths on ring one. Let's run a demo or see pricing.",
            triage: {
                start: "I'm locked out of my apartment and my baby is inside!",
                steps: [
                    {
                        bot: "🚨 Life Safety lockout. I am dispatching our nearest locksmith technician on emergency bypass right now. What is your apartment address?",
                        options: [{ text: "Enter address (Simulate)", next: 1 }]
                    },
                    {
                        bot: "Perfect. Locksmith is en route. Can I get your cell number to send you the real-time tracking map?",
                        options: [{ text: "Enter phone number (Simulate)", next: 2 }]
                    },
                    {
                        bot: "All set. Technician is arriving in 12 minutes. Stand by your door.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-locksmith-v3",
                call_metadata: {
                    inbound_number: backupNumber
                },
                triage_payload: {
                    primary_classification: "Emergency Lockout - Life Risk",
                    eta_minutes: 12,
                    dispatch_status: "Active Dispatch"
                }
            }
        },
        veterinary: {
            name: "AgentAngel.io - Veterinary Clinic Specialist",
            avatar: "🐶",
            price: 500,
            intro: "Hello! I am the AgentAngel.io - Veterinary Clinic Specialist. I triage pet injuries, schedule vet visits, and answer clinic questions. Let's run a demo or see pricing.",
            triage: {
                start: "My dog ate a chocolate bar and is vomiting!",
                steps: [
                    {
                        bot: "Chocolate is highly toxic to dogs. How long ago did they eat it, and what type of chocolate was it?",
                        options: [
                            { text: "Dark chocolate, 30 mins ago", next: 1 },
                            { text: "Milk chocolate, 2 hours ago", next: 2 }
                        ]
                    },
                    {
                        bot: "⚠️ High Toxicity Risk. Dark chocolate contains high levels of theobromine. I am flagging this as an emergency triage case. What is your name and cell number?",
                        options: [{ text: "Enter details (Simulate)", next: 3 }]
                    },
                    {
                        bot: "Milk chocolate has lower toxicity, but since they are vomiting, they need a professional check. What is your name and cell number?",
                        options: [{ text: "Enter details (Simulate)", next: 3 }]
                    },
                    {
                        bot: "Perfect. Our emergency vet team is ready for your arrival. We sent a text link with directions to the hospital.",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-vet-v3",
                call_metadata: {
                    inbound_number: backupNumber
                },
                triage_payload: {
                    primary_classification: "Toxin Ingestion - Emergency",
                    patient_species: "Canine",
                    toxin_type: "Dark Chocolate",
                    clinic_notification: "Sent"
                }
            },
            addons: [
                { name: "Pet Symptom Checker", price: 500, value: "AI-driven emergency toxicity and injury triage" }
            ]
        },
        general: {
            name: "AgentAngel.io - Your 24/7 Front Desk",
            avatar: "😇",
            price: 0,
            hidePrice: true,
            intro: "Hi! I'm your AgentAngel.io front desk. I answer every call 24/7, book appointments, follow up automatically, quality-check every intake, and re-contact customers who've gone quiet. Ask what I do, or jump straight to booking a call.",
            triage: {
                start: "What does AgentAngel actually do for my business?",
                steps: [
                    {
                        bot: "Great question — I'm your always-on front desk. I do five things: answer every call day or night, book appointments straight onto your calendar, follow up automatically so no lead goes cold, quality-check every intake before it reaches your team, and re-contact customers who've gone quiet. Want the walkthrough, or should we jump straight to booking a call with the team?",
                        options: [
                            { text: "Walk me through it", next: 1 },
                            { text: "Just book me a call", next: 4 }
                        ]
                    },
                    {
                        bot: "24/7 triage: every call or message gets answered on the first ring — nights, weekends, holidays included. I ask the right qualifying questions and flag anything urgent right away, so nothing sits in a voicemail box.",
                        options: [
                            { text: "What about appointments?", next: 2 }
                        ]
                    },
                    {
                        bot: "Appointment setting: I book straight onto your live calendar in real time. Then I follow up automatically — a same-day check-in, a status update, a reminder before the visit — so leads don't go cold.",
                        options: [
                            { text: "What about quality control?", next: 3 }
                        ]
                    },
                    {
                        bot: "Every intake gets checked against your own rules before it reaches your team — I don't make the final call, I flag anything that looks off and your team confirms it. And if a customer goes quiet, like a missed callback or an unanswered quote, I re-contact them automatically so you're not the one chasing people down.",
                        options: [
                            { text: "Show me how booking works", next: 4 }
                        ]
                    },
                    {
                        bot: "Let's set up a quick call so you can hear it running on your own line. Can I get your name and the best number to text you a scheduling link?",
                        options: [
                            { text: "Provide details (Simulate)", next: 5 }
                        ]
                    },
                    {
                        bot: "Perfect — I've sent a text with a link to book your call. You'll also get a same-day follow-up if you haven't picked a time yet. Talk soon!",
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: "agentangel-generalist-core",
                call_metadata: {
                    inbound_number: backupNumber,
                    consent_disclosure: "Recorded call"
                },
                triage_payload: {
                    primary_classification: "General Inbound — Triage & Booking",
                    follow_up_scheduled: true,
                    audit_status: "Passed automated QA",
                    crm_sync: "Active"
                }
            }
        }
    };

    // Auto-detect specialist key from DOM details
    let activeKey = null;
    if (verticalKey && (VERTICAL_DATA[verticalKey] || verticalKey !== 'general')) {
        activeKey = verticalKey;
    } else if (hasDOM && (!verticalKey || verticalKey === 'general')) {
        const title = document.title.toLowerCase();
        if (title.includes('plumbing')) activeKey = 'plumbing';
        else if (title.includes('claims') || title.includes('fnol')) activeKey = 'claims';
        else if (title.includes('hvac')) activeKey = 'hvac';
        else if (title.includes('accounting')) activeKey = 'accountant';
        else if (title.includes('auto body') || title.includes('autobody')) activeKey = 'auto_body';
        else if (title.includes('personal injury') || title.includes('legal pi') || title.includes('legal__pi_')) activeKey = 'legal_pi';
        else if (title.includes('dental')) activeKey = 'dentistry';
        else if (title.includes('locksmith')) activeKey = 'locksmith';
        else if (title.includes('veterinary') || title.includes('vet')) activeKey = 'veterinary';
        else if (title.includes('family')) activeKey = 'legal_family';
    }

    let activeData = activeKey ? VERTICAL_DATA[activeKey] : null;
    if (!activeData && verticalKey && verticalKey !== 'general') {
        // Build custom vertical config dynamically from page details
        let cleanName = verticalKey.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        if (cleanName.toLowerCase() === 'legal pi') cleanName = 'Personal Injury Legal';
        
        let foundPrice = 500;
        if (hasDOM) {
            const priceEl = document.querySelector('.text-6xl') || document.querySelector('.text-5xl') || document.querySelector('#pricing .text-6xl');
            if (priceEl) {
                foundPrice = parsePriceToInt(priceEl.textContent, 500);
            }
        }

        activeData = {
            name: `AgentAngel.io - ${cleanName} Specialist`,
            avatar: "😇",
            price: foundPrice,
            intro: `Hi! I am the AgentAngel.io - ${cleanName} Specialist. I answer calls, triage requests, book clients, and sync to your CRM. Let's run a demo, see pricing, or test rebuttals.`,
            triage: {
                start: `Hi, I'd like to see how the ${cleanName} bot handles an intake call.`,
                steps: [
                    {
                        bot: `Welcome to our ${cleanName} automated line. Are you a new client or an existing customer?`,
                        options: [
                            { text: "New client onboarding", next: 1 },
                            { text: "Existing client inquiry", next: 2 }
                        ]
                    },
                    {
                        bot: `Great. I can guide you through our intake. What service do you need?`,
                        options: [
                            { text: "Urgent consultation", next: 3 },
                            { text: "Routine inquiry", next: 4 }
                        ]
                    },
                    {
                        bot: `Got it. Please enter your name and phone number so I can send you a text link.`,
                        options: [{ text: "Provide details (Simulate)", next: 5 }]
                    },
                    {
                        bot: `Please enter your name and phone number. I will notify our team right away.`,
                        options: [{ text: "Provide details (Simulate)", next: 5 }]
                    },
                    {
                        bot: `Thank you. We have saved your details and scheduled your spot. A text is on its way.`,
                        isEnd: true
                    }
                ]
            },
            dashboard: {
                specialist_id: `agentangel-${verticalKey}-v3`,
                call_metadata: {
                    inbound_number: backupNumber,
                    consent_disclosure: "Recorded call"
                },
                triage_payload: {
                    primary_classification: `${cleanName} Inbound`,
                    crm_lead_sync: true,
                    territory_license: "Active"
                }
            }
        };
    }

    if (!activeData) {
        activeData = VERTICAL_DATA['general'];
    }
    let currentStepIdx = null;

    if (!hasDOM) {
        if (typeof module !== 'undefined' && module.exports) {
            module.exports = { VERTICAL_DATA, parsePriceToInt, hasDOM, activeData };
        }
        return;
    }

    // Inject Widget CSS
    const style = document.createElement('style');
    style.innerHTML = `
        .aa-demo-widget {
            --aa-trust-navy: #172554;
            --aa-trust-sapphire: #3b82f6;
            --aa-trust-surface: #eef0f4;
            position: fixed;
            bottom: 24px;
            right: 24px;
            z-index: 999999;
            font-family: var(--font-body, 'Public Sans', 'Public Sans Fallback', Arial, sans-serif);
            display: flex;
            flex-direction: column;
            align-items: flex-end;
        }
        .aa-demo-trigger {
            width: 64px;
            height: 64px;
            border-radius: 32px;
            background: linear-gradient(135deg, #0020C2, #2563eb);
            box-shadow: 0 8px 25px rgba(0, 32, 194, 0.45);
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
            border: 1px solid rgba(255, 255, 255, 0.2);
            color: #fff;
            font-size: 28px;
        }
        .aa-demo-trigger:hover {
            transform: scale(1.08) rotate(5deg);
            box-shadow: 0 12px 35px rgba(0, 32, 194, 0.6);
        }
        .aa-demo-panel {
            width: 380px;
            height: 580px;
            background: rgba(9, 13, 22, 0.95);
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 24px;
            box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
            display: none;
            flex-direction: column;
            overflow: hidden;
            transition: opacity 0.3s ease, transform 0.3s ease;
            transform-origin: bottom right;
            transform: scale(0.9);
            opacity: 0;
            position: fixed;
            bottom: 104px;
            right: 24px;
            z-index: 1000000;
        }
        .aa-demo-panel.aa-show {
            display: flex;
            transform: scale(1);
            opacity: 1;
        }
        .aa-demo-header {
            padding: 16px 20px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);
            background: rgba(255, 255, 255, 0.02);
            display: flex;
            align-items: center;
            justify-content: space-between;
            cursor: move;
            user-select: none;
        }
        .aa-demo-resize-se {
            width: 16px;
            height: 16px;
            position: absolute;
            right: 0;
            bottom: 0;
            cursor: se-resize;
            z-index: 1000001;
            background: linear-gradient(135deg, transparent 50%, rgba(255, 255, 255, 0.15) 50%);
            border-bottom-right-radius: 24px;
        }
        .aa-demo-resize-sw {
            width: 16px;
            height: 16px;
            position: absolute;
            left: 0;
            bottom: 0;
            cursor: sw-resize;
            z-index: 1000001;
            background: linear-gradient(225deg, transparent 50%, rgba(255, 255, 255, 0.15) 50%);
            border-bottom-left-radius: 24px;
        }
        .aa-demo-header-info {
            display: flex;
            align-items: center;
            gap: 12px;
        }
        .aa-demo-avatar {
            width: 40px;
            height: 40px;
            border-radius: 50%;
            background: rgba(59, 130, 246, 0.1);
            border: 1px solid rgba(59, 130, 246, 0.3);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 20px;
        }
        .aa-demo-status-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: #10b981;
            box-shadow: 0 3px 8px #10b981;
            display: inline-block;
            margin-left: 6px;
        }
        .aa-demo-trust-badge {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            margin-top: 4px;
            padding: 2px 8px;
            border-radius: 10px;
            background: var(--aa-trust-surface);
            color: var(--aa-trust-navy);
            border: 1px solid var(--aa-trust-sapphire);
            font-size: 9.5px;
            font-weight: 700;
            letter-spacing: 0.02em;
        }
        @media (max-width: 480px) {
            .aa-demo-widget {
                right: 12px !important;
                bottom: calc(12px + env(safe-area-inset-bottom)) !important;
                left: 12px !important;
                align-items: stretch !important;
            }
            .aa-demo-panel {
                width: calc(100vw - 24px) !important;
                height: calc(100vh - 120px) !important;
                max-height: 520px !important;
                bottom: 80px !important;
                right: 12px !important;
                left: 12px !important;
                top: auto !important;
                margin-bottom: 0 !important;
                border-radius: 16px !important;
            }
            .aa-demo-resize-se, .aa-demo-resize-sw {
                display: none !important;
            }
        }
        .aa-demo-title {
            color: #fff;
            font-weight: 700;
            font-size: 15px;
            margin: 0;
            font-family: var(--font-display, 'Barlow', 'Barlow Fallback', Arial, sans-serif);
        }
        .aa-demo-subtitle {
            color: #94a3b8;
            font-size: 11px;
            margin: 2px 0 0;
        }
        .aa-demo-body {
            flex: 1;
            overflow-y: auto;
            padding: 20px;
            display: flex;
            flex-direction: column;
            gap: 14px;
            scrollbar-width: thin;
        }
        .aa-demo-msg {
            max-width: 85%;
            padding: 12px 16px;
            border-radius: 16px;
            font-size: 13px;
            line-height: 1.5;
        }
        .aa-demo-msg-bot {
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(255, 255, 255, 0.05);
            color: #cbd5e1;
            align-self: flex-start;
            border-top-left-radius: 4px;
        }
        .aa-demo-msg-user {
            background: linear-gradient(135deg, #0020C2, #2563eb);
            color: #fff;
            align-self: flex-end;
            border-top-right-radius: 4px;
            border: 1px solid rgba(255, 255, 255, 0.1);
        }
        .aa-demo-actions-grid {
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 12px 16px;
            border-top: 1px solid rgba(255, 255, 255, 0.06);
            background: rgba(0, 0, 0, 0.3);
        }
        .aa-demo-options {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 8px;
        }
        .aa-demo-option-btn {
            background: rgba(59, 130, 246, 0.08);
            border: 1px solid rgba(59, 130, 246, 0.25);
            color: #60a5fa;
            padding: 6px 12px;
            border-radius: 20px;
            font-size: 11.5px;
            cursor: pointer;
            transition: all 0.2s;
            font-weight: 650;
        }
        .aa-demo-option-btn:hover {
            background: rgba(59, 130, 246, 0.18);
            border-color: #3b82f6;
            transform: translateY(-1px);
        }
        .aa-demo-action-btn {
            background: rgba(255, 255, 255, 0.02);
            border: 1px solid rgba(255, 255, 255, 0.06);
            color: #94a3b8;
            padding: 8px 12px;
            border-radius: 10px;
            font-size: 12px;
            cursor: pointer;
            transition: all 0.2s;
            text-align: left;
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-weight: 500;
        }
        .aa-demo-action-btn:hover {
            background: rgba(255, 255, 255, 0.05);
            border-color: rgba(59, 130, 246, 0.25);
            color: #fff;
        }
        
        /* Dashboard visual drawer overrides */
        .aa-demo-dashboard-drawer {
            position: absolute;
            top: 60px;
            left: 0;
            right: 0;
            bottom: 0;
            background: #030712;
            border-top: 1px solid rgba(255, 255, 255, 0.1);
            transform: translateY(100%);
            transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1);
            z-index: 10;
            padding: 16px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .aa-demo-dashboard-drawer.aa-drawer-open {
            transform: translateY(0);
        }
        
        .aa-device-selector {
            display: flex;
            background: rgba(255, 255, 255, 0.05);
            border-radius: 8px;
            padding: 2px;
            gap: 2px;
            margin-bottom: 8px;
        }
        .aa-device-tab {
            flex: 1;
            background: none;
            border: none;
            color: #94a3b8;
            padding: 6px;
            font-size: 11px;
            font-weight: bold;
            cursor: pointer;
            border-radius: 6px;
            transition: all 0.2s;
        }
        .aa-device-tab.active {
            background: #0020C2;
            color: white;
        }
        
        /* Interactive Telemetry Mockup Styling */
        .aa-mockup-laptop {
            border: 1px solid rgba(255, 255, 255, 0.1);
            background: #090d16;
            border-radius: 12px;
            padding: 12px;
            font-size: 11px;
            display: flex;
            flex-direction: column;
            gap: 8px;
        }
        .aa-mockup-mobile {
            border: 4px solid #334155;
            background: #090d16;
            border-radius: 20px;
            padding: 12px;
            font-size: 11px;
            width: 240px;
            margin: 0 auto;
            display: flex;
            flex-direction: column;
            gap: 8px;
            box-shadow: 0 10px 25px rgba(0,0,0,0.5);
        }
        .aa-mockup-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            padding-bottom: 6px;
            color: #fff;
            font-weight: 700;
        }
        .aa-mockup-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 6px;
        }
        .aa-mockup-card {
            background: rgba(255,255,255,0.03);
            border: 1px solid rgba(255,255,255,0.05);
            padding: 8px;
            border-radius: 6px;
        }
        .aa-mockup-label {
            color: #64748b;
            font-size: 9px;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        .aa-mockup-val {
            color: #e2e8f0;
            font-weight: bold;
            font-size: 12px;
            margin-top: 2px;
        }
        .aa-mockup-pre {
            background: #000;
            color: #10b981;
            padding: 6px;
            border-radius: 4px;
            font-family: monospace;
            font-size: 9.5px;
            white-space: pre-wrap;
            border: 1px solid rgba(255,255,255,0.03);
        }
        
        .aa-demo-alert {
            background: rgba(244, 63, 94, 0.1);
            border: 1px solid rgba(244, 63, 94, 0.2);
            color: #f43f5e;
            padding: 10px 14px;
            border-radius: 10px;
            font-size: 11.5px;
            text-align: center;
            font-weight: 600;
        }
    `;
    document.head.appendChild(style);

    // Inject Widget HTML
    const widgetContainer = document.createElement('div');
    widgetContainer.className = 'aa-demo-widget';
    widgetContainer.innerHTML = `
        <div class="aa-demo-panel" id="aa-demo-panel">
            <div class="aa-demo-header">
                <div class="aa-demo-header-info">
                    <div class="aa-demo-avatar" id="aa-demo-avatar">${activeData.avatar}</div>
                    <div>
                        <h4 class="aa-demo-title" id="aa-demo-title">${activeData.name} <span class="aa-demo-status-dot"></span></h4>
                        <p class="aa-demo-subtitle" id="aa-demo-subtitle">Sales Demo Bot</p>
                        <span class="aa-demo-trust-badge">🔒 Secure &amp; Verified</span>
                    </div>
                </div>
                <button style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:18px;display:flex;align-items:center;justify-content:center;width:24px;height:24px;" id="aa-demo-close" title="Minimize Chat">&minus;</button>
            </div>
            
            <div class="aa-demo-body" id="aa-demo-body">
                <!-- Chat stream injected here -->
            </div>

            <div class="aa-demo-dashboard-drawer" id="aa-demo-drawer">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                    <span style="font-size:11px;font-weight:700;color:#fff;text-transform:uppercase;letter-spacing:0.05em;">Interactive Dashboard Preview</span>
                    <button style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:11px;" id="aa-demo-close-drawer">Close [x]</button>
                </div>
                <div class="aa-device-selector">
                    <button class="aa-device-tab active" id="aa-device-laptop-tab">💻 Laptop View</button>
                    <button class="aa-device-tab" id="aa-device-mobile-tab">📱 Mobile View</button>
                </div>
                <div id="aa-dashboard-mockup-container">
                    <!-- Dynamic Dashboard Mockup HTML -->
                </div>
                <div style="margin-top:8px;">
                    <span style="font-size:9px;color:#4b5563;text-transform:uppercase;font-weight:bold;">Raw Telemetry Payload</span>
                    <pre class="aa-mockup-pre" id="aa-demo-raw-payload"></pre>
                </div>
            </div>

            <div class="aa-demo-actions-grid" id="aa-demo-actions">
                <button class="aa-demo-action-btn" id="aa-btn-run-demo">
                    <span>🌟 Start Live Triage Demo</span>
                    <span style="color:#3b82f6;font-size:11px;">Interactive →</span>
                </button>
                <button class="aa-demo-action-btn" id="aa-btn-faq">
                    <span>🙋 Answer Owner FAQ</span>
                    <span style="color:#10b981;font-size:11px;">Setup & Specs →</span>
                </button>
                <button class="aa-demo-action-btn" id="aa-btn-objections">
                    <span>🛡️ Test Objections & Rebuttals</span>
                    <span style="color:#60a5fa;font-size:11px;">Matrix →</span>
                </button>
                <button class="aa-demo-action-btn" id="aa-btn-dashboard">
                    <span>💻 Show Telemetry Dashboard</span>
                    <span style="color:#a855f7;font-size:11px;">Desktop & Mobile →</span>
                </button>
                <button class="aa-demo-action-btn" id="aa-btn-breakin">
                    <span>⚡ Human Agent Break-In</span>
                    <span style="color:#f43f5e;font-size:11px;">Takeover →</span>
                </button>
            </div>
            
            <!-- Resize Handles -->
            <div class="aa-demo-resize-se"></div>
            <div class="aa-demo-resize-sw"></div>
        </div>
        <div class="aa-demo-trigger" id="aa-demo-trigger">💬</div>
    `;
    document.body.appendChild(widgetContainer);

    // Dom elements
    const trigger = document.getElementById('aa-demo-trigger');
    const panel = document.getElementById('aa-demo-panel');
    const closeBtn = document.getElementById('aa-demo-close');
    const chatBody = document.getElementById('aa-demo-body');
    const drawer = document.getElementById('aa-demo-drawer');
    const closeDrawer = document.getElementById('aa-demo-close-drawer');
    const rawPayloadBlock = document.getElementById('aa-demo-raw-payload');
    const mockupContainer = document.getElementById('aa-dashboard-mockup-container');
    
    const laptopTab = document.getElementById('aa-device-laptop-tab');
    const mobileTab = document.getElementById('aa-device-mobile-tab');

    // Action buttons
    const btnRunDemo = document.getElementById('aa-btn-run-demo');
    const btnFaq = document.getElementById('aa-btn-faq');
    const btnObjections = document.getElementById('aa-btn-objections');
    const btnDashboard = document.getElementById('aa-btn-dashboard');
    const btnBreakin = document.getElementById('aa-btn-breakin');

    let isOpen = false;
    let activeDevice = 'laptop';

    // Toggle Chat Panel
    trigger.addEventListener('click', () => {
        togglePanel();
    });

    closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePanel(false);
    });

    closeDrawer.addEventListener('click', () => {
        drawer.classList.remove('aa-drawer-open');
    });

    laptopTab.addEventListener('click', () => {
        activeDevice = 'laptop';
        laptopTab.classList.add('active');
        mobileTab.classList.remove('active');
        renderDashboardMockup();
    });

    mobileTab.addEventListener('click', () => {
        activeDevice = 'mobile';
        mobileTab.classList.add('active');
        laptopTab.classList.remove('active');
        renderDashboardMockup();
    });

    function togglePanel(show) {
        isOpen = show !== undefined ? show : !isOpen;
        if (isOpen) {
            panel.classList.add('aa-show');
            trigger.style.display = 'none';
            if (chatBody.children.length === 0) {
                resetChat();
            }
        } else {
            panel.classList.remove('aa-show');
            trigger.style.display = 'flex';
            trigger.innerText = '💬';
        }
    }

    // Header Double-Click to Minimize
    const panelHeader = panel.querySelector('.aa-demo-header');
    panelHeader.addEventListener('dblclick', (e) => {
        if (e.target.closest('button')) return;
        togglePanel(false);
    });

    // Make Panel Draggable
    let isDragging = false;
    let dragStartX, dragStartY;
    let dragStartLeft, dragStartTop;

    panelHeader.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        if (window.innerWidth <= 480) return;

        isDragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;

        const rect = panel.getBoundingClientRect();
        dragStartLeft = rect.left;
        dragStartTop = rect.top;

        panel.style.transition = 'none';
        e.preventDefault();
    });

    // Make Panel Resizable
    let isResizing = false;
    let resizeStartX, resizeStartY;
    let resizeStartWidth, resizeStartHeight;
    let resizeDirection = '';

    const handleSE = panel.querySelector('.aa-demo-resize-se');
    const handleSW = panel.querySelector('.aa-demo-resize-sw');

    const startResize = (e, dir) => {
        if (e.button !== 0) return;
        if (window.innerWidth <= 480) return;

        isResizing = true;
        resizeDirection = dir;
        resizeStartX = e.clientX;
        resizeStartY = e.clientY;

        const rect = panel.getBoundingClientRect();
        resizeStartWidth = rect.width;
        resizeStartHeight = rect.height;
        dragStartLeft = rect.left;
        dragStartTop = rect.top;

        panel.style.transition = 'none';
        e.preventDefault();
        e.stopPropagation();
    };

    handleSE.addEventListener('mousedown', (e) => startResize(e, 'se'));
    handleSW.addEventListener('mousedown', (e) => startResize(e, 'sw'));

    document.addEventListener('mousemove', (e) => {
        if (isDragging) {
            const dx = e.clientX - dragStartX;
            const dy = e.clientY - dragStartY;

            let newLeft = dragStartLeft + dx;
            let newTop = dragStartTop + dy;

            const rect = panel.getBoundingClientRect();
            const pad = 10;
            newLeft = Math.max(pad, Math.min(newLeft, window.innerWidth - rect.width - pad));
            newTop = Math.max(pad, Math.min(newTop, window.innerHeight - rect.height - pad));

            panel.style.bottom = 'auto';
            panel.style.right = 'auto';
            panel.style.left = newLeft + 'px';
            panel.style.top = newTop + 'px';
        }

        if (isResizing) {
            const dx = e.clientX - resizeStartX;
            const dy = e.clientY - resizeStartY;

            let newWidth = resizeStartWidth;
            let newHeight = resizeStartHeight;

            if (resizeDirection === 'se') {
                newWidth = resizeStartWidth + dx;
                newHeight = resizeStartHeight + dy;
            } else if (resizeDirection === 'sw') {
                newWidth = resizeStartWidth - dx;
                newHeight = resizeStartHeight + dy;
            }

            newWidth = Math.max(280, Math.min(newWidth, 600));
            newHeight = Math.max(350, Math.min(newHeight, 800));

            panel.style.width = newWidth + 'px';
            panel.style.height = newHeight + 'px';

            if (resizeDirection === 'sw') {
                let newLeft = dragStartLeft + (resizeStartWidth - newWidth);
                newLeft = Math.max(10, Math.min(newLeft, window.innerWidth - newWidth - 10));
                panel.style.left = newLeft + 'px';
            }
        }
    });

    document.addEventListener('mouseup', () => {
        if (isDragging || isResizing) {
            isDragging = false;
            isResizing = false;
            panel.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
        }
    });

    function resetChat() {
        chatBody.innerHTML = '';
        currentStepIdx = null;
        addBotMessage(activeData.intro);
    }

    function appendMessage(text, isUser = false) {
        const msg = document.createElement('div');
        msg.className = `aa-demo-msg ${isUser ? 'aa-demo-msg-user' : 'aa-demo-msg-bot'}`;
        msg.innerText = text;
        chatBody.appendChild(msg);
        chatBody.scrollTop = chatBody.scrollHeight;
    }

    function addBotMessage(text, options = []) {
        const typing = document.createElement('div');
        typing.className = 'aa-demo-msg aa-demo-msg-bot';
        typing.innerText = '...';
        chatBody.appendChild(typing);
        chatBody.scrollTop = chatBody.scrollHeight;

        setTimeout(() => {
            typing.remove();
            appendMessage(text, false);

            if (options.length > 0) {
                const optContainer = document.createElement('div');
                optContainer.className = 'aa-demo-options';
                options.forEach(opt => {
                    const btn = document.createElement('button');
                    btn.className = 'aa-demo-option-btn';
                    btn.innerText = opt.text;
                    btn.addEventListener('click', () => {
                        optContainer.remove();
                        handleUserOption(opt);
                    });
                    optContainer.appendChild(btn);
                });
                chatBody.appendChild(optContainer);
                chatBody.scrollTop = chatBody.scrollHeight;
            }
        }, 800);
    }

    function handleUserOption(opt) {
        appendMessage(opt.text, true);

        if (opt.next_type === 'objection') {
            let declineText = "No, still too expensive / decline";
            let declineNextType = "decline_price";
            
            const lowerText = opt.text.toLowerCase();
            if (lowerText.includes("price") || lowerText.includes("expensive") || lowerText.includes("💰")) {
                declineText = "No, still too expensive";
                declineNextType = "decline_price";
            } else if (lowerText.includes("trust") || lowerText.includes("ai") || lowerText.includes("🤝")) {
                declineText = "No, still skeptical";
                declineNextType = "decline_trust";
            } else if (lowerText.includes("secure") || lowerText.includes("data") || lowerText.includes("🔒")) {
                declineText = "No, I decline based on security";
                declineNextType = "decline_security";
            } else if (lowerText.includes("partner") || lowerText.includes("boss") || lowerText.includes("👔")) {
                declineText = "No, I need to talk to my partner first";
                declineNextType = "decline_partner";
            }

            addBotMessage(opt.rebuttal, [
                { text: "Yes, send the link", next_type: 'close', reply: "Secure link sent. Launching setup now..." },
                { text: declineText, next_type: declineNextType }
            ]);
            return;
        }

        if (opt.next_type === 'decline_price') {
            let addonName = "Revenue Recovery Add-on";
            let addonPrice = 500;
            let addonDesc = "AI automated follow-ups to rescue missed calls";
            if (activeData.addons && activeData.addons.length > 0) {
                addonName = activeData.addons[0].name;
                addonPrice = activeData.addons[0].price;
                addonDesc = activeData.addons[0].value;
            }
            
            const replyMsg = `I understand budgets are tight. To make this an absolute no-brainer, what if we throw in our premium ${addonName} (regularly $${addonPrice}/mo) completely free for your first 3 months? This directly addresses the main revenue leaks. Would you like to lock in this special bundle?`;
            
            addBotMessage(replyMsg, [
                { text: "Yes, accept bundle offer!", next_type: 'close', reply: `Excellent choice! We have added the free ${addonName} to your bundle. Secure checkout link sent to your email.` },
                { text: "No, still decline", next_type: 'close', reply: "No problem. Feel free to explore other specialists or let me know if you change your mind!" }
            ]);
            return;
        }

        if (opt.next_type === 'decline_trust') {
            let addonName = "Revenue Recovery Add-on";
            if (activeData.addons && activeData.addons.length > 0) {
                addonName = activeData.addons[0].name;
            }
            const replyMsg = `Trust is earned, not given. Let's do this: we will run a 15-day risk-free test system on your live lines, AND we'll throw in our ${addonName} free of charge. No credit card required. If you aren't completely wowed by Monday, we'll turn it off. Shall we proceed with the test?`;
            
            addBotMessage(replyMsg, [
                { text: "Yes, start risk-free test", next_type: 'close', reply: "Wonderful! We are provisioning your test line. Expect a confirmation text in 5 minutes." },
                { text: "No, not today", next_type: 'close', reply: "No problem. Let me know what other questions I can resolve for you!" }
            ]);
            return;
        }

        if (opt.next_type === 'decline_security') {
            let addonName = "Revenue Recovery Add-on";
            if (activeData.addons && activeData.addons.length > 0) {
                addonName = activeData.addons[0].name;
            }
            const replyMsg = `Security is paramount. We can sign a custom compliance agreement, and bundle our ${addonName} to monitor compliance logs in real-time. Would you like us to send the agreement and terms?`;
            
            addBotMessage(replyMsg, [
                { text: "Yes, send compliance terms", next_type: 'close', reply: "Agreement sent to your email. Let us know when you've reviewed it!" },
                { text: "No, I'm not ready", next_type: 'close', reply: "Understood. We are here if your security team needs any logs or audits." }
            ]);
            return;
        }

        if (opt.next_type === 'decline_partner') {
            let addonName = "Revenue Recovery Add-on";
            if (activeData.addons && activeData.addons.length > 0) {
                addonName = activeData.addons[0].name;
            }
            const replyMsg = `Understood. We can set up a trial configuration for your area with a free ${addonName} included, so you can see the benefit before any commitment. Would that help?`;
            
            addBotMessage(replyMsg, [
                { text: "Yes, hold my territory", next_type: 'close', reply: "Territory hold confirmed! We've sent a calendar link to coordinate a partner demo." },
                { text: "No, don't hold it", next_type: 'close', reply: "No problem. If the territory remains open, we'll be ready whenever you are!" }
            ]);
            return;
        }

        if (opt.next_type === 'close') {
            addBotMessage(opt.reply);
            return;
        }

        if (typeof opt.next === 'string' && opt.next.startsWith('switch_')) {
            const nextKey = opt.next.replace('switch_', '');
            switchSpecialist(nextKey);
            return;
        }

        // Advance triage step
        currentStepIdx = opt.next;
        const step = activeData.triage.steps[currentStepIdx];
        if (step) {
            addBotMessage(step.bot, step.options || []);
        }
    }

    function switchSpecialist(key) {
        if (VERTICAL_DATA[key]) {
            activeKey = key;
            activeData = VERTICAL_DATA[activeKey];
        } else {
            // Dynamically construct a valid config
            let cleanName = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
            if (cleanName.toLowerCase() === 'legal pi') cleanName = 'Personal Injury Legal';
            
            // Try to find details from the SPECIALISTS array if defined on the page
            let specName = `${cleanName} Specialist`;
            let specAvatar = "😇";
            let specPrice = 500;
            
            if (typeof SPECIALISTS !== 'undefined') {
                const foundSpec = SPECIALISTS.find(s => s.id === key);
                if (foundSpec) {
                    specName = foundSpec.name;
                    specAvatar = foundSpec.emoji;
                    specPrice = parsePriceToInt(foundSpec.price, 500);
                }
            }
            
            activeKey = key;
            activeData = {
                name: specName,
                avatar: specAvatar,
                price: specPrice,
                intro: `Hi! I am the ${specName} AI. I answer calls, triage requests, book clients, and sync to your CRM. Let's run a demo, see pricing, or test rebuttals.`,
                triage: {
                    start: `Hi, I'd like to see how the ${specName} bot handles an intake call.`,
                    steps: [
                        {
                            bot: `Welcome to our ${specName} automated line. Are you a new client or an existing customer?`,
                            options: [
                                { text: "New client onboarding", next: 1 },
                                { text: "Existing client inquiry", next: 2 }
                            ]
                        },
                        {
                            bot: `Great. I can guide you through our intake. What service do you need?`,
                            options: [
                                { text: "Urgent consultation", next: 3 },
                                { text: "Routine inquiry", next: 4 }
                            ]
                        },
                        {
                            bot: `Got it. Please enter your name and phone number so I can send you a text link.`,
                            options: [{ text: "Provide details (Simulate)", next: 5 }]
                        },
                        {
                            bot: `Please enter your name and phone number. I will notify our team right away.`,
                            options: [{ text: "Provide details (Simulate)", next: 5 }]
                        },
                        {
                            bot: `Thank you. We have saved your details and scheduled your spot. A text is on its way.`,
                            isEnd: true
                        }
                    ]
                },
                dashboard: {
                    specialist_id: `agentangel-${key}-v3`,
                    call_metadata: {
                        inbound_number: backupNumber,
                        consent_disclosure: "Recorded call"
                    },
                    triage_payload: {
                        primary_classification: `${cleanName} Inbound`,
                        crm_lead_sync: true,
                        territory_license: "Active"
                    }
                }
            };
        }
        
        document.getElementById('aa-demo-avatar').innerText = activeData.avatar;
        document.getElementById('aa-demo-title').innerHTML = `${activeData.name} <span class="aa-demo-status-dot"></span>`;
        document.getElementById('aa-demo-subtitle').innerText = 'Sales Demo Bot';
        resetChat();
    }

    function renderDashboardMockup() {
        const payload = activeData.dashboard;
        rawPayloadBlock.innerText = JSON.stringify(payload, null, 2);

        if (activeDevice === 'laptop') {
            mockupContainer.innerHTML = `
                <div class="aa-mockup-laptop">
                    <div class="aa-mockup-header">
                        <span>💻 ${activeData.name.toUpperCase()} COMMAND PORTAL</span>
                        <span style="color:#10b981;font-size:9px;">● LIVE STATUS</span>
                    </div>
                    <div class="aa-mockup-grid">
                        <div class="aa-mockup-card">
                            <div class="aa-mockup-label">Active Triage Class</div>
                            <div class="aa-mockup-val" style="font-size:10.5px;">${payload.triage_payload?.primary_classification || payload.liability_triage?.primary_classification || 'Inbound Routing'}</div>
                        </div>
                        <div class="aa-mockup-card">
                            <div class="aa-mockup-label">Provisioned Line</div>
                            <div class="aa-mockup-val">${payload.call_metadata?.inbound_number || backupNumber}</div>
                        </div>
                    </div>
                    <div class="aa-mockup-card">
                        <div class="aa-mockup-label">Ecosystem Target CRM</div>
                        <div class="aa-mockup-val" style="color:#3b82f6;font-size:10px;">
                            ${payload.triage_payload?.housecall_pro_sync ? 'Housecall Pro (CONNECTED)' : 
                              payload.triage_payload?.crm_lead_sync ? 'CRM HubSync (CONNECTED)' :
                              payload.liability_triage?.litify_sync_status ? 'Salesforce / Litify (CONNECTED)' : 'Guidewire Cloud (CONNECTED)'}
                        </div>
                    </div>
                </div>
            `;
        } else {
            mockupContainer.innerHTML = `
                <div class="aa-mockup-mobile">
                    <div class="aa-mockup-header">
                        <span>📱 Telemetry Hub</span>
                        <span style="color:#60a5fa;font-size:9px;">${activeData.avatar}</span>
                    </div>
                    <div class="aa-mockup-card" style="margin-bottom:4px;">
                        <div class="aa-mockup-label">Class</div>
                        <div class="aa-mockup-val" style="font-size:10.5px;">${payload.triage_payload?.primary_classification || payload.liability_triage?.primary_classification || 'General Onboarding'}</div>
                    </div>
                    <div class="aa-mockup-card" style="margin-bottom:4px;">
                        <div class="aa-mockup-label">Dispatcher Status</div>
                        <div class="aa-mockup-val" style="color:#10b981;">Technician Dispatched</div>
                    </div>
                    <div class="aa-mockup-card">
                        <div class="aa-mockup-label">Lead Details</div>
                        <div class="aa-mockup-val" style="font-size:10px;color:#94a3b8;">Twilio Call: Synced</div>
                    </div>
                </div>
            `;
        }
    }

    // Trigger triage sequence
    btnRunDemo.addEventListener('click', () => {
        resetChat();
        setTimeout(() => {
            appendMessage(activeData.triage.start, true);
            const step = activeData.triage.steps[0];
            addBotMessage(step.bot, step.options);
        }, 400);
    });

    // Owner FAQ button actions
    btnFaq.addEventListener('click', () => {
        resetChat();
        addBotMessage("🙋 Common Owner Questions & Setup Specs. Pick a query to explore details:", [
            { text: "📞 How does call forwarding work?", next_type: 'objection', rebuttal: `We set you up with a dedicated AgentAngel.io number. You dial *72 followed by that number to forward calls. When you want to take your lines back, just dial *73.` },
            { text: "🛠️ Can I customize the triage logic?", next_type: 'objection', rebuttal: `Absolutely. You can edit the triage tables, questions, and priority classifications in your local configuration files at any time.` },
            { text: "📊 How do we view transcripts?", next_type: 'objection', rebuttal: `All transcripts, recordings, and extracted lead parameters sync to your secure dashboard in real time. They also sync straight to your CRM (QuickBooks, Jobber, Litify, etc.).` }
        ]);
    });

    // Objections matrix selector
    btnObjections.addEventListener('click', () => {
        resetChat();
        let options = [];
        if (activeData.objections) {
            options = activeData.objections;
        } else {
            options = [
                { text: "💰 Price is too high", next_type: 'objection', rebuttal: `I hear you. One missed call can cost more than the monthly price, and the system is built to capture those. We can set up a trial so you see the benefit before any commitment.` },
                { text: "🤝 How do I trust AI?", next_type: 'objection', rebuttal: `The assistant gives consistent call coverage and captures caller details systematically, to support your team rather than replace it. We can set up a free test in 24 hours so you can check it yourself.` },
                { text: "🔒 Is my data secure?", next_type: 'objection', rebuttal: `We use local enclaves, encrypted transport, and follow state call-recording rules. For sensitive setups we can isolate your data in a single-tenant structure. Happy to walk through your specific requirements.` },
                { text: "👔 Must ask my boss/partner", next_type: 'objection', rebuttal: `That makes sense. We can prepare a demo link with your setup so your team can test it directly, with no commitment. Would that help?` }
            ];
        }
        addBotMessage("Choose an objection to see how our sales rebuttals handle the prospect:", options);
    });

    // Dashboard preview drawer
    btnDashboard.addEventListener('click', () => {
        renderDashboardMockup();
        drawer.classList.add('aa-drawer-open');
    });

    // Human Break-in / Takeover simulation
    btnBreakin.addEventListener('click', () => {
        const alertBox = document.createElement('div');
        alertBox.className = 'aa-demo-alert';
        alertBox.innerText = '🚨 HUMAN BREAK-IN DETECTED: Operator #04 has intercepted the chat.';
        chatBody.appendChild(alertBox);
        chatBody.scrollTop = chatBody.scrollHeight;

        setTimeout(() => {
            appendMessage("Hi, this is JD from operations. I see we are discussing the specialist capabilities. Would you like me to take over this onboarding package manually?", false);
        }, 1500);
    });

    // Expose global interface for homepage interaction
    window.AgentAngelDemoWidget = {
        setSpecialist: function(key) {
            switchSpecialist(key);
            togglePanel(true);
        }
    };

})();
