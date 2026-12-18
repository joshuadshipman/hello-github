/* AgentAngel.io — Auto Claims Specialist demo call fixtures.
 * SINGLE SOURCE OF TRUTH for claims_auto_dashboard.html and claims_dashboard.html.
 * Extracted from claims_dashboard.html on 2026-08-14 (queue row SC-AUTODASH-01) so the
 * two dashboards can never diverge. Do not fork this data into a page again.
 *
 * ALL CONTENT IS SYNTHETIC. No real carrier, TPA, claimant or claim is represented.
 * Sanitized at extraction against: the Series A wall (no out-of-scope content on a
 * claims surface), the non-adjudication premise (we confirm or flag, a human decides),
 * and the ban on attaching a live company name to an invented incident.
 *
 * Visual Trust & Brand Palette Tokens:
 * Navy: #172554 · Sapphire: #3B82F6 · Light Surface: #EEF0F4
 */
if (typeof window === 'undefined') {
  var window = typeof globalThis !== 'undefined' ? globalThis : this;
}
window.DEMO_DATA_IS_SYNTHETIC = true;
window.DEMO_BOT_CALLS = {
  "FNOL-3001": {
    "ref": "FNOL-3001",
    "type": "Third-Party High-Speed Rear-End Collision",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "M. Vance (Third-Party Claimant)",
    "time": "8:15 AM · 11m 04s",
    "chipText": "Critical BI & Third-Party Flag",
    "chipClass": "red",
    "completeness": 96,
    "sub": "Auto Claims Demo Bot · Insured: Jane Shipman (#POL-88192) · 40mph impact at Maple & 3rd, Dallas TX",
    "packetTitle": "Demo Bot Audit Packet — 2 Flags",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Insurance Claims Department. I'm Agent Angel, your AI claims specialist. I'll collect a few details about your loss to expedite your claim as quickly as possible. May I please have your first and last name, and permission to call you back if we get disconnected?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Yes, Mark Vance, permission granted. I was just rear-ended at high speed by one of your policyholders, Jane Shipman. She was going about 40 mph and slammed right into me. I am not sure if she is going to make it."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "<span class=\"feature-tag mem\">EMERGENCY TRIAGE</span> Oh my goodness, I am so sorry. First, have 911 or emergency medical services been called to the scene?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "Yes, police and paramedics were dispatched and are arriving right now."
      },
      {
        "line": "L-05",
        "spk": "bot",
        "phase": "init",
        "text": "<span class=\"feature-tag mem\">THIRD-PARTY BRANCH</span> Thank you. We will ensure our severe emergency claims team is engaged immediately. Since you were struck by our policyholder, Jane Shipman, do you have her policy number, or should I look up her vehicle details in our system?"
      },
      {
        "line": "L-06",
        "spk": "cl",
        "phase": "init",
        "text": "She mentioned policy POL-88192 before EMS stepped in."
      },
      {
        "line": "L-07",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DYNAMIC BRANCHING</span> Agent Angel detected a third-party claimant and a life-safety disclosure. The system immediately prioritized 911 verification, dynamically adapted the account lookup from insured to third-party claimant, and initiated priority Bodily Injury escalation."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Thank you Mr. Vance. I'm sending a secure SMS link to your phone right now. Please tap the link to upload photos of the vehicle positions, license plates, and scene layout."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "I received the SMS link and just uploaded 2 scene photos."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Notice how Agent Angel received the third-party damage photos, verified EXIF location metadata against the dispatch location, and opened a Third-Party ACORD 125 FNOL schema live on your screen."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you. I have logged all third-party intake details under reference FNOL-3001. In production, Agent Angel operates 24/7 with zero caller hold time, handles third-party claimant branching gracefully, and escalates critical bodily injury claims directly to senior human adjusters. You can view your complete transcript, extracted ACORD fields, and audit score right now on your executive dashboard."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · SEVERE BODILY INJURY · Rule AX-01",
        "q": "\"She was going 40mph... not sure if she is going to make it.\"",
        "detail": "Critical Bodily Injury priority escalation. 911 dispatch verified.",
        "target": "#flag-1"
      },
      {
        "id": "f2",
        "code": "F2",
        "rule": "F2 · THIRD-PARTY CLAIMANT · Rule AX-09",
        "q": "Struck by insured customer Jane Shipman (POL-88192).",
        "detail": "Third-party claimant path noted for your adjuster to confirm.",
        "target": "#flag-2"
      }
    ],
    "photos": [
      {
        "name": "IMG_3001_1.jpg",
        "caption": "Rear Trunk & High-Speed Frame Crush",
        "timestamp": "8:18 AM",
        "location": "Maple & 3rd, Dallas TX",
        "status": "VERIFIED EXIF",
        "type": "rear_crush"
      },
      {
        "name": "IMG_3001_2.jpg",
        "caption": "Insured Vehicle License Plate (Jane Shipman)",
        "timestamp": "8:19 AM",
        "location": "Maple & 3rd, Dallas TX",
        "status": "VERIFIED EXIF",
        "type": "license_plate"
      }
    ]
  },
  "FNOL-3002": {
    "ref": "FNOL-3002",
    "type": "Mall Parking Lot Hit-and-Run",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "S. Patel (Caller)",
    "time": "9:02 AM · 8m 45s",
    "chipText": "Unidentified Driver Flag",
    "chipClass": "warn",
    "completeness": 90,
    "sub": "Auto Claims Demo Bot · Policy #POL-44109 · Parked vehicle sideswiped at NorthPark Mall",
    "packetTitle": "Demo Bot Audit Packet — 1 Flag",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Insurance Claims Department. I\"m Agent Angel, your AI claims specialist. I\"ll collect a few details about your loss to expedite your claim as quickly as possible. May I please have your first and last name, and permission to call you back if we get disconnected?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Yes, my name is Sunita Patel, permission granted. Someone scraped the side of my Honda Civic at NorthPark Mall and drove off."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Thank you Ms. Patel. Could you please provide your policy number or the primary phone number associated with your account?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "Policy POL-44109."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Since this is a live demo, I am going to auto-complete the remaining intake screens for consideration of your time. Agent Angel captures hit-and-run disclosures and checks for third-party footage."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, in your own words, can you tell me what happened starting about 10 seconds prior to the loss including location details of where you were parked?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "I was shopping inside. Mall security gave me report #SEC-882. <span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">They saw a white truck on camera but could not read the plate clearly<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · UNIDENTIFIED HIT-RUN</span><span style=\"color:#cbd5e1;font-size:10px\">AX-09</span></div><div class=\"pop-quote\">\"Saw truck on camera but could not read plate clearly.\"</div><div class=\"pop-detail\">Possible uninsured-motorist question — flagged for your adjuster.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Thank you. What kind of damage did you have to your vehicle? I am sending an SMS upload link to your phone now for photos of the door scrape and security report."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Uploaded 2 photos via the SMS link."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Agent Angel flagged a possible uninsured-motorist question for your adjuster, verified photo EXIF data, and created the ACORD 125 schema."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! FNOL reference FNOL-3002 is complete. Agent Angel eliminates claims backlog, provides instant SMS photo intake, and routes subrogation data cleanly to your adjusters. Check your executive dashboard for the complete audit log."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · UNIDENTIFIED HIT-RUN · Rule AX-09",
        "q": "Third-party license plate unconfirmed on footage.",
        "detail": "Possible uninsured-motorist question — flagged for your adjuster.",
        "target": "#flag-1"
      }
    ],
    "photos": [
      {
        "name": "IMG_3002_1.jpg",
        "caption": "Passenger Door Scrape & Dent",
        "timestamp": "9:05 AM",
        "location": "NorthPark Mall, Dallas TX",
        "status": "VERIFIED EXIF",
        "type": "side_scrape"
      }
    ]
  },
  "FNOL-3003": {
    "ref": "FNOL-3003",
    "type": "Severe Hailstorm & Shattered Glass",
    "category": "fnol",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "R. Vance (Caller)",
    "time": "9:40 AM · 6m 12s",
    "chipText": "Clean Intake · Towing Dispatched",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Policy #POL-10294 · Weather loss, shattered windshield & hail dents",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Insurance Claims Department. I\"m Agent Angel, your AI claims specialist. I\"ll collect a few details about your loss to expedite your claim as quickly as possible. May I please have your first and last name, and permission to call you back if we get disconnected?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Yes, Richard Vance, permission granted. Golf-ball hail broke my windshield and covered my hood with dents."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Thank you Mr. Vance. Could you please provide your policy number or the primary phone number associated with your account?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "Policy POL-10294."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Auto-completing demo fields. Agent Angel detects storm losses and dispatches roadside glass repair or flatbed towing."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, can you tell me where the vehicle is located and whether it is driveable with the glass damage?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "It is in my garage. Glass is shattered into the front seats, so it is not safe to drive."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Towing dispatched! Please tap the text link sent to your mobile device to upload photos of the windshield and hood."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Photos sent. Flatbed ETA is 30 minutes."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> 100% clean storm intake verified. Flatbed dispatch confirmation linked to ACORD 125 schema."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Reference FNOL-3003 logged clean. Agent Angel provides zero-wait emergency intake during severe weather volume spikes."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3003_1.jpg",
        "caption": "Shattered Front Windshield",
        "timestamp": "9:42 AM",
        "location": "Plano TX",
        "status": "VERIFIED EXIF",
        "type": "glass_shatter"
      }
    ]
  },
  "FNOL-3004": {
    "ref": "FNOL-3004",
    "type": "Multi-Vehicle Highway Chain Collision",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "C. Miller (Caller)",
    "time": "10:15 AM · 14m 30s",
    "chipText": "2 Flags · Disputed Liability",
    "chipClass": "red",
    "completeness": 88,
    "sub": "Auto Claims Demo Bot · Policy #POL-77381 · 3-car pileup on I-35W, Fort Worth TX",
    "packetTitle": "Demo Bot Audit Packet — 2 Flags",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Insurance Claims Department. I\"m Agent Angel, your AI claims specialist. I\"ll collect a few details about your loss to expedite your claim as quickly as possible. May I please have your first and last name, and permission to call you back if we get disconnected?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Yes, Clara Miller, permission granted. A semi-truck hit a pickup behind me on I-35W and pushed it into my SUV."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Thank you Ms. Miller. Could you please provide your policy number or account details?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "Policy POL-77381."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Multi-vehicle interstate collisions require rapid police report capturing and liability dispute flagging."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, tell me what happened prior to impact and if police or EMS responded."
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "Police report #TX-2026-9812. <span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">The semi-truck driver claims I stopped abruptly<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · DISPUTED LIABILITY</span><span style=\"color:#cbd5e1;font-size:10px\">AX-18</span></div><div class=\"pop-quote\">\"Semi-truck driver claims I stopped abruptly.\"</div><div class=\"pop-detail\">Subrogation priority. Requires dashcam & police report.</div></div></span>. Also <span class=\"flagged\" id=\"flag-2\" data-flag=\"F2\">my wrist is bruised from airbag deployment<span class=\"fmark\">F2</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F2 · AIRBAG INJURY</span><span style=\"color:#cbd5e1;font-size:10px\">AX-05</span></div><div class=\"pop-quote\">\"Wrist bruised from airbag deployment.\"</div><div class=\"pop-detail\">PIP medical tracking initiated.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> I am sending a text link to upload front/rear dashcam footage and bumper photos."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Dashcam clip uploaded."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Airbag injury disclosure and a possible recovery lead flagged for your adjuster for FNOL-3004."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3004 is logged. Agent Angel automates complex subrogation intakes and captures dashcam video proofs seamlessly."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · DISPUTED LIABILITY · Rule AX-18",
        "q": "Third-party driver disputing stop sequence.",
        "detail": "Flagged for subrogation review.",
        "target": "#flag-1"
      },
      {
        "id": "f2",
        "code": "F2",
        "rule": "F2 · AIRBAG INJURY · Rule AX-05",
        "q": "Airbag wrist impact injury disclosed.",
        "detail": "Possible injury exposure — flagged for your adjuster.",
        "target": "#flag-2"
      }
    ],
    "photos": [
      {
        "name": "IMG_3004_1.jpg",
        "caption": "Rear Bumper & Frame Crunch",
        "timestamp": "10:18 AM",
        "location": "I-35W, Fort Worth TX",
        "status": "VERIFIED EXIF",
        "type": "frame_crunch"
      }
    ]
  },
  "FNOL-3005": {
    "ref": "FNOL-3005",
    "type": "Rural Highway Wildlife / Deer Strike",
    "category": "fnol",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "T. Brooks (Caller)",
    "time": "11:05 AM · 7m 18s",
    "chipText": "Clean Intake · Property Damage Only",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Policy #POL-33920 · Wildlife collision (PD Law T3.9 Compliant)",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Insurance Claims Department. I\"m Agent Angel, your AI claims specialist. I\"ll collect a few details about your loss to expedite your claim as quickly as possible. May I please have your first and last name, and permission to call you back if we get disconnected?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Yes, Thomas Brooks, permission granted. A deer ran onto Farm Road 1382 and hit my front bumper."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Thank you Mr. Brooks. Could you please provide your policy number or account details?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "Policy POL-33920."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Confirmed property-damage wildlife incident per T3.9 law — zero personal injury. Agent Angel checks radiator drivability."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, is everyone uninjured, and is the radiator leaking fluid?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "Zero human injuries. Radiator is cracked and leaking steam."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Towing dispatched! Tap the text link sent to your mobile phone to upload grille photos."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Photos sent."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Clean comprehensive wildlife claim FNOL-3005 filed with tow routing."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3005 is complete. Agent Angel routes comprehensive property losses cleanly with 0 manual intervention."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3005_1.jpg",
        "caption": "Front Grille & Radiator Damage",
        "timestamp": "11:08 AM",
        "location": "FM 1382, Cedar Hill TX",
        "status": "VERIFIED EXIF",
        "type": "grille_crack"
      }
    ]
  },
  "FNOL-3006": {
    "ref": "FNOL-3006",
    "type": "Commercial Delivery Fleet Dock Impact",
    "category": "fnol",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "E. Rodriguez (Fleet Driver)",
    "time": "11:45 AM · 8m 10s",
    "chipText": "Clean Intake · Commercial Fleet",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Commercial Policy #CP-99104 · Van concrete dock pillar scrape",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Commercial Fleet Claims line, I am AI Agent Angel. I will be taking information about your claim. Can I get your driver name and callback permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Eduardo Rodriguez, Van #402 driver, permission granted. Scraped a concrete bollard backing into Dock 4."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Thank you Eduardo. What is the commercial fleet policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "Policy CP-99104."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Commercial fleet mode. Agent Angel verifies driver ID, vehicle unit number, and dock facility impact status."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, was there any damage to warehouse third-party property or injuries?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "No injuries. Dock bollard only has yellow paint transfer. Van rear corner is dented."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Uploading fleet damage photos via SMS link."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Photos uploaded."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Commercial ACORD 125 FNOL-3006 generated cleanly."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Commercial fleet FNOL-3006 logged. Agent Angel handles commercial fleet claims intake with instant unit tracking."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3006_1.jpg",
        "caption": "Rear Corner Van Dent & Paint Transfer",
        "timestamp": "11:48 AM",
        "location": "Warehouse Dock 4, Arlington TX",
        "status": "VERIFIED EXIF",
        "type": "van_dent"
      }
    ]
  },
  "FNOL-3007": {
    "ref": "FNOL-3007",
    "type": "Vandalism & Ignition Theft Recovery",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "A. Jenkins (Caller)",
    "time": "1:10 PM · 10m 05s",
    "chipText": "EXIF Timeline Anomaly Flag",
    "chipClass": "warn",
    "completeness": 92,
    "sub": "Auto Claims Demo Bot · Policy #POL-66120 · Recovered stolen vehicle with torn ignition",
    "packetTitle": "Demo Bot Audit Packet — 1 Flag",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. I will be taking information about your claim. Can I get your first and last name and callback permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Alan Jenkins, permission granted. Police recovered my stolen Hyundai with a broken window and torn ignition."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Thank you Mr. Jenkins. Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-66120."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Stolen vehicle recovery mode. Agent Angel verifies police impound release logs and photo EXIF timestamps."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, where is the vehicle holding and when were photos taken?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "At Dallas Auto Impound. <span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">I took photos of the broken window yesterday<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · EXIF TIMELINE ANOMALY</span><span style=\"color:#cbd5e1;font-size:10px\">AX-21</span></div><div class=\"pop-quote\">\"Took photos yesterday before police recovery alert.\"</div><div class=\"pop-detail\">EXIF timestamp precedes formal police recovery log by 18h.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> SMS upload link dispatched."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Uploaded window photos."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> EXIF timestamp anomaly flagged for adjuster verification on FNOL-3007."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! FNOL-3007 captured. Agent Angel prevents fraud with OSINT-grade EXIF metadata checking on every photo upload."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · EXIF TIMELINE ANOMALY · Rule AX-21",
        "q": "Photo timestamp precedes police recovery log.",
        "detail": "Requires adjuster timeline reconciliation.",
        "target": "#flag-1"
      }
    ],
    "photos": [
      {
        "name": "IMG_3007_1.jpg",
        "caption": "Shattered Driver Window & Column",
        "timestamp": "Yesterday 4:12 PM (Flagged)",
        "location": "Impound Lot, Dallas TX",
        "status": "FLAGGED EXIF",
        "type": "broken_window"
      }
    ]
  },
  "FNOL-3008": {
    "ref": "FNOL-3008",
    "type": "Hydroplane Ditch Rollover Collision",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "K. O'Connor (Caller)",
    "time": "1:50 PM · 13m 22s",
    "chipText": "2 Flags · Emergency EMS Dispatched",
    "chipClass": "red",
    "completeness": 89,
    "sub": "Auto Claims Demo Bot · Policy #POL-55091 · Rollover into drainage ditch during rainstorm",
    "packetTitle": "Demo Bot Audit Packet — 2 Flags",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the demo carrier Emergency Claims Intake, I am AI Agent Angel. I will be taking information about your claim. Can I get your name and permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Kevin O\"Connor, permission granted. EMS just pulled me out of my rolled SUV."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Thank you Mr. O\"Connor. Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-55091."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Emergency rollover response handling. Agent Angel prioritizes medical care and routes the vehicle for a damage appraisal by your team."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, please focus on medical treatment. What injuries did paramedics document?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "<span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">I hydroplaned going 70 in torrential rain<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · ADVERSE WEATHER SPEED</span><span style=\"color:#cbd5e1;font-size:10px\">AX-14</span></div><div class=\"pop-quote\">\"Hydroplaned at 70mph in heavy rain.\"</div><div class=\"pop-detail\">Speed statement captured — flagged for your adjuster.</div></div></span>. Paramedics noted <span class=\"flagged\" id=\"flag-2\" data-flag=\"F2\">concussion and shoulder sprain<span class=\"fmark\">F2</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F2 · SEVERE INJURY PIP</span><span style=\"color:#cbd5e1;font-size:10px\">AX-02</span></div><div class=\"pop-quote\">\"Concussion and shoulder sprain.\"</div><div class=\"pop-detail\">PIP hospital claim opened.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Damage appraisal referral and towing dispatched for FNOL-3008."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Ambulance is taking me to Harris Methodist."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Injury disclosure and the speed statement flagged for your adjuster."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! FNOL-3008 logged. Agent Angel handles severe emergency FNOLs with immediate human adjuster escalation."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · ADVERSE WEATHER SPEED · Rule AX-14",
        "q": "70mph speed in torrential rain condition.",
        "detail": "Speed statement captured — flagged for your adjuster.",
        "target": "#flag-1"
      },
      {
        "id": "f2",
        "code": "F2",
        "rule": "F2 · SEVERE INJURY PIP · Rule AX-02",
        "q": "Concussion & shoulder sprain disclosed.",
        "detail": "Injury disclosure captured — flagged for your adjuster.",
        "target": "#flag-2"
      }
    ],
    "photos": [
      {
        "name": "IMG_3008_1.jpg",
        "caption": "Rolled SUV in Rain Ditch",
        "timestamp": "1:54 PM",
        "location": "HWY 183, Euless TX",
        "status": "VERIFIED EXIF",
        "type": "rollover"
      }
    ]
  },
  "FNOL-3009": {
    "ref": "FNOL-3009",
    "type": "Pedestrian Crosswalk Low-Speed Contact",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "G. Martinez (Caller)",
    "time": "2:25 PM · 12m 40s",
    "chipText": "Third Party Pedestrian Flag",
    "chipClass": "red",
    "completeness": 95,
    "sub": "Auto Claims Demo Bot · Policy #POL-11882 · Right-turn pedestrian bump at crosswalk",
    "packetTitle": "Demo Bot Audit Packet — 1 Flag",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and callback permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Gabriel Martinez, permission granted. I bumped a pedestrian in a crosswalk making a right turn."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-11882."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Pedestrian injury event. Agent Angel routes Bodily Injury claims to senior specialists immediately."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, is the pedestrian receiving medical attention, and did police respond?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "<span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">Officer Vance is writing report #PD-4401, EMS evaluating pedestrian knee<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · PEDESTRIAN BODILY INJURY</span><span style=\"color:#cbd5e1;font-size:10px\">AX-01</span></div><div class=\"pop-quote\">\"Pedestrian struck in crosswalk, EMS evaluating knee.\"</div><div class=\"pop-detail\">Bodily Injury liability auto-escalation.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Photo upload link dispatched for scene layout."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Photos uploaded."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> High priority Bodily Injury routing attached to FNOL-3009."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! FNOL-3009 complete. Agent Angel ensures zero compliance mistakes on sensitive pedestrian liability intakes."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · PEDESTRIAN BODILY INJURY · Rule AX-01",
        "q": "Pedestrian crosswalk contact disclosed.",
        "detail": "Injury disclosure captured — routed to a human adjuster.",
        "target": "#flag-1"
      }
    ],
    "photos": [
      {
        "name": "IMG_3009_1.jpg",
        "caption": "Crosswalk Scene & Bumper Contact Area",
        "timestamp": "2:28 PM",
        "location": "Main St & 4th, Fort Worth TX",
        "status": "VERIFIED EXIF",
        "type": "scene_crosswalk"
      }
    ]
  },
  "FNOL-3010": {
    "ref": "FNOL-3010",
    "type": "Uninsured Driver Red-Light T-Bone",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "B. Washington (Caller)",
    "time": "3:05 PM · 11m 15s",
    "chipText": "2 Flags · Uninsured Motorist",
    "chipClass": "red",
    "completeness": 91,
    "sub": "Auto Claims Demo Bot · Policy #POL-99401 · T-bone impact by expired policy driver",
    "packetTitle": "Demo Bot Audit Packet — 2 Flags",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and callback permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Brandon Washington, permission granted. A sedan ran a red light and T-boned my side door."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-99401."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> T-bone side impact. Agent Angel checks third-party insurance validity and lateral door crush injury."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, did the third party provide valid insurance?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "<span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">His insurance expired 8 months ago<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · UNINSURED MOTORIST</span><span style=\"color:#cbd5e1;font-size:10px\">AX-08</span></div><div class=\"pop-quote\">\"Insurance expired 8 months ago.\"</div><div class=\"pop-detail\">Coverage question flagged — your adjuster confirms coverage.</div></div></span>. <span class=\"flagged\" id=\"flag-2\" data-flag=\"F2\">I have sharp ribs pain from the door crush<span class=\"fmark\">F2</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F2 · LATERAL IMPACT BI</span><span style=\"color:#cbd5e1;font-size:10px\">AX-03</span></div><div class=\"pop-quote\">\"Sharp ribs pain from door impact.\"</div><div class=\"pop-detail\">Hospital ER evaluation note.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Text link sent for dashcam video and door photos."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Clip uploaded."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> UM claim path initialized cleanly under FNOL-3010."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3010 complete. Agent Angel collects the documents an uninsured-motorist file needs, so your adjuster starts with a complete file."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · UNINSURED MOTORIST · Rule AX-08",
        "q": "Third-party insurance expired.",
        "detail": "Coverage question flagged — your adjuster confirms coverage.",
        "target": "#flag-1"
      },
      {
        "id": "f2",
        "code": "F2",
        "rule": "F2 · LATERAL IMPACT BI · Rule AX-03",
        "q": "Rib pain from door crush.",
        "detail": "Injury disclosure captured — flagged for your adjuster.",
        "target": "#flag-2"
      }
    ],
    "photos": [
      {
        "name": "IMG_3010_1.jpg",
        "caption": "Driver Side Door Crush & Airbags",
        "timestamp": "3:09 PM",
        "location": "Irving Blvd, Irving TX",
        "status": "VERIFIED EXIF",
        "type": "door_crush"
      }
    ]
  },
  "FNOL-3011": {
    "ref": "FNOL-3011",
    "type": "Rideshare Passenger Trip Incident",
    "category": "rs",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "D. Kim (Rideshare Passenger)",
    "time": "3:40 PM · 9m 50s",
    "chipText": "Clean Intake · Rideshare Trip Verified",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Policy #RS-77102 · Passenger during rideshare trip rear-end impact",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and callback permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Daniel Kim, permission granted. I was a passenger in a rideshare vehicle during a rear-end bump."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy details or Rideshare Trip ID?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "Rideshare Trip #RS-99120."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Rideshare passenger mode. Agent Angel verifies active trip ID and driver commercial coverage."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, tell me about the collision and whether any injuries occurred."
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "Zero injuries. We were stopped at a light when a pickup bumped our rear."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Uploading rideshare app screenshot via text link."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Screenshot sent."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Statement RS-3011 verified clean."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Statement RS-3011 logged clean. Agent Angel handles third-party rideshare passenger statements automatically."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3011_1.jpg",
        "caption": "Rideshare App Trip Summary Screenshot",
        "timestamp": "3:42 PM",
        "location": "Downtown Dallas TX",
        "status": "VERIFIED EXIF",
        "type": "app_screenshot"
      }
    ]
  },
  "FNOL-3012": {
    "ref": "FNOL-3012",
    "type": "Off-Road Creek Bed Winch Towing",
    "category": "fnol",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "H. Davis (Caller)",
    "time": "4:15 PM · 7m 45s",
    "chipText": "Clean Intake · Winch Extraction",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Policy #POL-22819 · Off-road flash flood creek bed stuck truck",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Roadside Claims line, I am AI Agent Angel. Can I get your name and callback permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Hannah Davis, permission granted. My truck is stuck in creek bed mud up to the axles."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-22819."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Off-road winch recovery dispatch. Agent Angel confirms water receded and driver is on dry ground."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, are you in rising water or safe on dry ground?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "Water receded. Safe on dry bank."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Heavy winch truck dispatched! Photo link sent."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Photos sent."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Extraction FNOL-3012 logged clean."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! FNOL-3012 complete. Agent Angel manages specialized off-road roadside dispatches automatically."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3012_1.jpg",
        "caption": "Truck Stuck in Creek Bed Mud",
        "timestamp": "4:18 PM",
        "location": "Denton County TX",
        "status": "VERIFIED EXIF",
        "type": "mud_stuck"
      }
    ]
  },
  "FNOL-3013": {
    "ref": "FNOL-3013",
    "type": "Garage Fire & Heat Smoke Damage",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "N. Taylor (Caller)",
    "time": "4:50 PM · 10m 20s",
    "chipText": "Fire Dept Report Flag",
    "chipClass": "warn",
    "completeness": 93,
    "sub": "Auto Claims Demo Bot · Policy #POL-44812 · Garage electrical fire, heat blister paint",
    "packetTitle": "Demo Bot Audit Packet — 1 Flag",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and callback permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Nathan Taylor, permission granted. Garage fire blistered the paint on my vehicle."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-44812."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Fire damage intake. Agent Angel logs fire department report #FD-2026-118 and checks origin causation."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, was the vehicle plugged into a charger during the fire?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "<span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">It was plugged into an unapproved third-party charger<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · MODIFIED CHARGER</span><span style=\"color:#cbd5e1;font-size:10px\">AX-19</span></div><div class=\"pop-quote\">\"Plugged into unapproved charger.\"</div><div class=\"pop-detail\">Origin & cause investigation requested.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Photos uploaded via SMS link."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Photos sent."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Electrical origin & cause audit requested on FNOL-3013."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! FNOL-3013 complete. Agent Angel catches potential product liability flags seamlessly."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · MODIFIED CHARGER · Rule AX-19",
        "q": "Unapproved third-party charger involved.",
        "detail": "Origin & cause investigation flagged.",
        "target": "#flag-1"
      }
    ],
    "photos": [
      {
        "name": "IMG_3013_1.jpg",
        "caption": "Blistered Paint & Smoke Damage",
        "timestamp": "4:53 PM",
        "location": "Dallas TX",
        "status": "VERIFIED EXIF",
        "type": "fire_damage"
      }
    ]
  },
  "FNOL-3014": {
    "ref": "FNOL-3014",
    "type": "Parking Structure Concrete Pillar Impact",
    "category": "fnol",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "P. Larson (Caller)",
    "time": "5:20 PM · 6m 50s",
    "chipText": "Clean Intake · Sensor Failure",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Policy #POL-88301 · Backing pillar collision in corporate garage",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and callback permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Paige Larson, permission granted. Reversed into a concrete pillar when my backup sensor failed."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-88301."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Single-vehicle parking pillar bump. Agent Angel captures bumper damage for instant repair shop referral."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, any injuries or third-party vehicle involved?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "No injuries, single vehicle."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Bumper photos uploaded."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Uploaded."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Clean intake FNOL-3014 complete."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3014 complete. Agent Angel routes minor bumper repairs directly to preferred body shops."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3014_1.jpg",
        "caption": "Cracked Rear Bumper Cover",
        "timestamp": "5:22 PM",
        "location": "Corporate Garage, Irving TX",
        "status": "VERIFIED EXIF",
        "type": "bumper_crack"
      }
    ]
  },
  "FNOL-3015": {
    "ref": "FNOL-3015",
    "type": "Drive-Thru Low-Speed Fender Bender",
    "category": "fnol",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "M. Chen (Caller)",
    "time": "5:50 PM · 5m 30s",
    "chipText": "Clean Intake · Rapid Photo Intake",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Policy #POL-12004 · Low-speed bump at drive-thru lane",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Michael Chen, permission granted. A car slipped off the brake at a drive-thru and tapped my rear bumper."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-12004."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Rapid photo intake flow. Agent Angel completes low-severity fender benders in under 3 minutes."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, did you exchange insurance details and take photos?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "Yes, exchanged cards. Minor scratch only."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Photos uploaded via SMS link."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Uploaded."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Rapid FNOL-3015 logged clean."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3015 complete. Agent Angel processes minor fender benders in record speed."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3015_1.jpg",
        "caption": "Minor Bumper Scratch",
        "timestamp": "5:52 PM",
        "location": "Richardson TX",
        "status": "VERIFIED EXIF",
        "type": "minor_scratch"
      }
    ]
  },
  "FNOL-3016": {
    "ref": "FNOL-3016",
    "type": "Distracted Driving Rear-End Collision",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "R. Foster (Caller)",
    "time": "6:15 PM · 11m 40s",
    "chipText": "Cell Phone Distraction Flag",
    "chipClass": "red",
    "completeness": 94,
    "sub": "Auto Claims Demo Bot · Policy #POL-77112 · Rear-ended at red light by distracted driver",
    "packetTitle": "Demo Bot Audit Packet — 1 Flag",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Rachel Foster, permission granted. A driver slammed into me while I was stopped at a red light."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-77112."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Subrogation admission capturing. Agent Angel records third-party fault statements for priority recovery."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, did the third party state what caused them to hit your vehicle?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "<span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">She admitted looking down at her cell phone<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · DISTRACTED DRIVING</span><span style=\"color:#cbd5e1;font-size:10px\">AX-16</span></div><div class=\"pop-quote\">\"Admitted looking down at cell phone.\"</div><div class=\"pop-detail\">Subrogation priority 1 fault admission.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Text link sent for damage photos."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Photos sent."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Subrogation priority 1 assigned on FNOL-3016."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3016 complete. Agent Angel accelerates subrogation recovery with structured fault statement logs."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · DISTRACTED DRIVING · Rule AX-16",
        "q": "Third party admitted cell phone distraction on scene.",
        "detail": "Possible recovery lead — flagged for your adjuster.",
        "target": "#flag-1"
      }
    ],
    "photos": [
      {
        "name": "IMG_3016_1.jpg",
        "caption": "Rear Bumper & Trunk Crushed In",
        "timestamp": "6:18 PM",
        "location": "Preston Rd, Dallas TX",
        "status": "VERIFIED EXIF",
        "type": "rear_crush"
      }
    ]
  },
  "FNOL-3017": {
    "ref": "FNOL-3017",
    "type": "Workplace Lot Side-Mirror Shear",
    "category": "fnol",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "J. Cooper (Caller)",
    "time": "6:45 PM · 6m 05s",
    "chipText": "Clean Intake · Note Left on Wiper",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Policy #POL-33019 · Left side mirror broken while parked at office",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Jason Cooper, permission granted. Someone scraped my mirror at work and left a polite note with insurance info."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-33019."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Direct third-party subrogation mode. Agent Angel extracts insurance info from wiper note photos."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, please upload a photo of the note and the broken mirror."
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "Uploaded."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Photo verified!"
      },
      {
        "line": "L-09",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Subrogation file opened clean under FNOL-3017."
      },
      {
        "line": "L-10",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3017 complete. Agent Angel automates subrogation claims seamlessly."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3017_1.jpg",
        "caption": "Broken Side Mirror & Wiper Note",
        "timestamp": "6:47 PM",
        "location": "Legacy Park, Plano TX",
        "status": "VERIFIED EXIF",
        "type": "side_mirror"
      }
    ]
  },
  "FNOL-3018": {
    "ref": "FNOL-3018",
    "type": "Highway Construction Debris Strike",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "L. Ramirez (Caller)",
    "time": "7:10 PM · 9m 15s",
    "chipText": "Road Work Contractor Flag",
    "chipClass": "warn",
    "completeness": 91,
    "sub": "Auto Claims Demo Bot · Policy #POL-99210 · Flying asphalt block cracked grille and hood",
    "packetTitle": "Demo Bot Audit Packet — 1 Flag",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Luis Ramirez, permission granted. A dump truck spilled an asphalt block that hit my grille on LBJ Freeway."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-99210."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Commercial road contractor subrogation mode. Agent Angel logs DOT contractor IDs."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, did you see the company name on the dump truck?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "<span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">Dump truck had company name TX Road Builders #88<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · ROAD CONTRACTOR</span><span style=\"color:#cbd5e1;font-size:10px\">AX-22</span></div><div class=\"pop-quote\">\"Dump truck company TX Road Builders.\"</div><div class=\"pop-detail\">State DOT contractor subrogation referral.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Grille photos uploaded."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Uploaded."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Commercial subrogation initialized on FNOL-3018."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3018 complete. Agent Angel identifies commercial contractor liability effortlessly."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · ROAD CONTRACTOR · Rule AX-22",
        "q": "Contractor company name captured from debris drop.",
        "detail": "Possible commercial recovery lead — flagged for your adjuster.",
        "target": "#flag-1"
      }
    ],
    "photos": [
      {
        "name": "IMG_3018_1.jpg",
        "caption": "Front Hood Dent & Broken Grille",
        "timestamp": "7:13 PM",
        "location": "LBJ Freeway, Dallas TX",
        "status": "VERIFIED EXIF",
        "type": "grille_crack"
      }
    ]
  },
  "FNOL-3019": {
    "ref": "FNOL-3019",
    "type": "Hotel Valet Parking Rim Gouge",
    "category": "rs",
    "status": "clean",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "S. Wright (Caller)",
    "time": "7:40 PM · 8m 00s",
    "chipText": "Clean Intake · Valet Receipt Verified",
    "chipClass": "ok",
    "completeness": 100,
    "sub": "Auto Claims Demo Bot · Policy #POL-66100 · Hotel valet rim curb damage",
    "packetTitle": "Demo Bot Audit Packet — Clean (0 Flags)",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "Samantha Wright, permission granted. Hotel valet gouged my alloy rim on a curb."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy details?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-66100."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Commercial bailee subrogation mode. Agent Angel verifies valet ticket #4812 and manager incident slip."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, please upload photos of the valet ticket and gouged rim."
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "Uploaded."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Photos verified."
      },
      {
        "line": "L-09",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Subrogation file RS-3019 verified clean."
      },
      {
        "line": "L-10",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Statement RS-3019 complete. Agent Angel recovers commercial valet losses automatically."
      }
    ],
    "flags": [],
    "photos": [
      {
        "name": "IMG_3019_1.jpg",
        "caption": "Scraped Alloy Wheel & Valet Receipt",
        "timestamp": "7:43 PM",
        "location": "Omni Hotel, Dallas TX",
        "status": "VERIFIED EXIF",
        "type": "rim_gouge"
      }
    ]
  },
  "FNOL-3020": {
    "ref": "FNOL-3020",
    "type": "Severe Storm Fallen Tree Branch",
    "category": "fnol",
    "status": "flagged",
    "botName": "AI Agent Angel (Joanna Neural)",
    "narratorName": "Polly.Matthew (Barge-In Narrator)",
    "caller": "W. Adams (Caller)",
    "time": "8:10 PM · 10m 12s",
    "chipText": "Roof Structural Dent Flag",
    "chipClass": "warn",
    "completeness": 92,
    "sub": "Auto Claims Demo Bot · Policy #POL-55401 · Heavy oak branch crushed roof panel",
    "packetTitle": "Demo Bot Audit Packet — 1 Flag",
    "transcript": [
      {
        "line": "L-01",
        "spk": "bot",
        "phase": "intro",
        "text": "Thank you for calling the Claims Department, I am AI Agent Angel. Can I get your name and permission?"
      },
      {
        "line": "L-02",
        "spk": "cl",
        "phase": "init",
        "text": "William Adams, permission granted. A large oak branch crushed my vehicle roof during the storm."
      },
      {
        "line": "L-03",
        "spk": "bot",
        "phase": "init",
        "text": "Policy number?"
      },
      {
        "line": "L-04",
        "spk": "cl",
        "phase": "init",
        "text": "POL-55401."
      },
      {
        "line": "L-05",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag mem\">DEMO NARRATION</span> Roof rollover cage structural audit. Agent Angel captures the structural damage described by the caller."
      },
      {
        "line": "L-06",
        "spk": "bot",
        "phase": "followup",
        "text": "OK, is the roof pillar deformed near the windshield or side windows?"
      },
      {
        "line": "L-07",
        "spk": "cl",
        "phase": "followup",
        "text": "<span class=\"flagged\" id=\"flag-1\" data-flag=\"F1\">Roof pillar appears crushed near B-pillar<span class=\"fmark\">F1</span><div class=\"flag-popover\"><div class=\"pop-title\"><span>F1 · ROOF COLLAPSE</span><span style=\"color:#cbd5e1;font-size:10px\">AX-25</span></div><div class=\"pop-quote\">\"Roof pillar crushed near B-pillar.\"</div><div class=\"pop-detail\">Structural damage described by the caller. Appraisal referral for your team.</div></div></span>."
      },
      {
        "line": "L-08",
        "spk": "bot",
        "phase": "followup",
        "text": "<span class=\"feature-tag sms\">SMS-LINK</span> Field appraisal requested for FNOL-3020."
      },
      {
        "line": "L-09",
        "spk": "cl",
        "phase": "followup",
        "text": "Photos sent."
      },
      {
        "line": "L-10",
        "spk": "narrator",
        "phase": "narrative",
        "text": "<span class=\"feature-tag acord\">EVIDENCE NARRATION</span> Damage appraisal referral raised for your team on FNOL-3020."
      },
      {
        "line": "L-11",
        "spk": "bot",
        "phase": "sales",
        "text": "Thank you! Claim FNOL-3020 complete. Agent Angel streamlines heavy structural property loss evaluations seamlessly."
      }
    ],
    "flags": [
      {
        "id": "f1",
        "code": "F1",
        "rule": "F1 · ROOF COLLAPSE · Rule AX-25",
        "q": "Roof B-pillar crushed by tree branch.",
        "detail": "Damage appraisal referral raised for your team.",
        "target": "#flag-1"
      }
    ],
    "photos": [
      {
        "name": "IMG_3020_1.jpg",
        "caption": "Oak Branch Crushing Roof Panel",
        "timestamp": "8:14 PM",
        "location": "Highland Park TX",
        "status": "VERIFIED EXIF",
        "type": "roof_crush"
      }
    ]
  }
};

/* Pass 4: Mirofish Multi-Turn Adversarial Simulation Fixtures & Seam Test Data
 * Single source of truth for stress testing interrupted speech, digit corrections,
 * bilingual EN/ES code-switching, noisy roadside audio gating, and SMB price objections.
 */
window.DEMO_ADVERSARIAL_SIMULATIONS = {
  interrupted_speech: [
    {
      caller: "M. Vance",
      fragments: [
        { text: "I was just rear-ended on Maple,", final: false, interrupted: true },
        { text: "Jane Shipman slammed into me going 40 mph", final: true, interrupted: false },
        { text: "not sure if she is going to...", final: false, interrupted: true }
      ],
      triageKeywords: ["rear-ended", "40 mph"]
    }
  ],
  digit_corrections: [
    {
      type: "policy",
      raw: "Policy number is POL-88192, no wait, POL-88194",
      resolved: "POL-88194"
    },
    {
      type: "phone",
      raw: "Call me back at 214-555-0144, sorry, 214-555-0145",
      resolved: "+12145550145"
    },
    {
      type: "plate",
      raw: "Other car plate is 7-B-G-3-3-1, actually 7-D-G-3-3-2",
      resolved: "7DG332"
    }
  ],
  code_switching: [
    {
      turns: [
        "Me acaban de chocar por detras en la autopista, necesito ayuda.",
        "Yes, the other driver is out of his car and yelling, I feel unsafe.",
        "Por favor manden a la policia y una grua de inmediato."
      ],
      switched: true,
      languages: ["es", "en"]
    }
  ],
  noisy_roadside_audio: [
    { text: "I am near mile marker 42", confidence: 0.94, accepted: true },
    { text: "[wind roar] bumper crushed [siren]", confidence: 0.42, accepted: false, reason: "LOW_CONFIDENCE_ASR" },
    { text: "airbags deployed", confidence: 0.88, accepted: true }
  ],
  smb_price_objections: [
    {
      step: 1,
      input: "Your platform setup fee is too expensive for our small brokerage.",
      expectedState: "OBJECTION_1",
      action: "REANCHOR_VALUE_LAE",
      discountAllowed: false
    },
    {
      step: 2,
      input: "A competitor offered us half off their claims intake service.",
      expectedState: "OBJECTION_2",
      action: "OFFER_ANNUAL_VOLUME_TIER",
      discountAllowed: false
    },
    {
      step: 3,
      input: "We still cannot sign unless you give us a 30% discount today.",
      expectedState: "ESCALATE_HUMAN",
      action: "TRANSFER_SENIOR_EXECUTIVE",
      discountAllowed: false
    }
  ]
};

/* Pass 7: OSINT/Mirofish Live Integration & Zero-Slop Stress Verification
 * Cross-module telemetry contract (consumed by both dashboards + the Jarvis/JEV
 * signal router below). Deterministic, non-LLM: every entry is a static lookup,
 * never model output, so routing cannot drift or hallucinate under load.
 */
function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.getOwnPropertyNames(obj).forEach(function (key) {
      deepFreeze(obj[key]);
    });
    Object.freeze(obj);
  }
  return obj;
}

window.DEMO_TELEMETRY_CONTRACT = deepFreeze({
  version: "1.0.0",
  requiredFields: ["ref", "event", "ts", "source"],
  events: ["call.started", "call.flagged", "call.completed", "packet.generated"],
  sources: ["claims_auto_dashboard.html", "claims_dashboard.html"]
});

/* Deterministic Jarvis/JEV signal router: flag code -> fixed queue route.
 * Pure table lookup, no model call, so the same code always resolves to the
 * same route under concurrent/parallel dashboard load. */
window.DEMO_SIGNAL_ROUTES = deepFreeze({
  F1: { queue: "property-appraisal", priority: "high", humanRequired: true },
  default: { queue: "general-review", priority: "normal", humanRequired: true }
});

function routeSignal(flagCode) {
  var routes = window.DEMO_SIGNAL_ROUTES;
  return (flagCode && routes[flagCode]) ? routes[flagCode] : routes.default;
}
window.routeDemoSignal = routeSignal;

/* Bilingual EN/ES parity table for shared chip/status strings so both
 * dashboards render identical Spanish copy rather than forking translations. */
window.DEMO_BILINGUAL_PARITY = deepFreeze({
  "flagged": { en: "Flagged", es: "Marcado" },
  "Critical BI & Third-Party Flag": { en: "Critical BI & Third-Party Flag", es: "Alerta Critica de Lesiones y Tercero" }
});

/* Pure, allocation-light accessor for high-concurrency stress scenarios:
 * never mutates DEMO_BOT_CALLS, so parallel readers cannot corrupt shared state. */
window.getDemoBotCall = function getDemoBotCall(ref) {
  return window.DEMO_BOT_CALLS[ref] || null;
};

/* Pass 3: Cross-System Workflows & Handoff Seams
 * Single source of truth for the machine-readable handoff contract that
 * carries an FNOL ref across service boundaries after a demo call ends:
 * the outbound webhook payload shape, the post-call Groq/AxiRate 12-defect
 * flywheel trigger bound, the verify_prospect_gate handoff state, and the
 * Second Brain sync state. Mirrors the same contract audited for
 * client_portal/dashboard.html in dashboard_workflow_seams_p03.js so both
 * seams agree on field names and bounds.
 */
window.DEMO_WEBHOOK_CONTRACT = deepFreeze({
  version: "1.0.0",
  event: "claims.fnol.packet_generated",
  endpoint: "/api/webhooks/claims-fnol",
  requiredFields: ["ref", "ticketId", "verifyProspectGate", "secondBrainSync", "flywheelDefectCount", "ts"]
});

window.DEMO_FLYWHEEL_CONTRACT = deepFreeze({
  source: "Groq/AxiRate post-call flywheel",
  min: 0,
  max: 12
});

window.DEMO_PROSPECT_GATE_STATES = deepFreeze({
  values: ["pending", "passed", "failed"],
  default: "pending"
});

window.DEMO_SECOND_BRAIN_SYNC_STATES = deepFreeze({
  values: ["pending", "synced", "failed"],
  default: "synced"
});

/* Deterministic webhook payload builder: pure function of DEMO_BOT_CALLS,
 * so the same ref always produces an identical payload under concurrent
 * dashboard/webhook load. flywheelDefectCount is derived from the fixture's
 * own flags array, never random, and is clamped to the 0-12 contract bound. */
window.buildDemoWebhookPayload = function buildDemoWebhookPayload(ref) {
  var call = window.getDemoBotCall(ref);
  if (!call) return null;
  var defectCount = Math.min(
    window.DEMO_FLYWHEEL_CONTRACT.max,
    Math.max(window.DEMO_FLYWHEEL_CONTRACT.min, (call.flags || []).length)
  );
  return deepFreeze({
    ref: call.ref,
    ticketId: call.ref,
    verifyProspectGate: window.DEMO_PROSPECT_GATE_STATES.default,
    secondBrainSync: window.DEMO_SECOND_BRAIN_SYNC_STATES.default,
    flywheelDefectCount: defectCount,
    ts: "demo-fixture-no-clock"
  });
};

/* Validates a built payload against DEMO_WEBHOOK_CONTRACT and the
 * flywheel/gate/sync enums. Returns {ok, errors} rather than throwing, so
 * callers on either side of the seam (dashboard or webhook receiver) can
 * surface failures without crashing the handoff. */
window.verifyDemoCrossSystemSeam = function verifyDemoCrossSystemSeam(ref) {
  var errors = [];
  var payload = window.buildDemoWebhookPayload(ref);
  if (!payload) {
    return { ok: false, errors: ["unknown ref: " + ref], payload: null };
  }
  window.DEMO_WEBHOOK_CONTRACT.requiredFields.forEach(function (field) {
    if (!(field in payload)) errors.push("missing required field: " + field);
  });
  if (window.DEMO_PROSPECT_GATE_STATES.values.indexOf(payload.verifyProspectGate) === -1) {
    errors.push("invalid verifyProspectGate state: " + payload.verifyProspectGate);
  }
  if (window.DEMO_SECOND_BRAIN_SYNC_STATES.values.indexOf(payload.secondBrainSync) === -1) {
    errors.push("invalid secondBrainSync state: " + payload.secondBrainSync);
  }
  if (payload.flywheelDefectCount < window.DEMO_FLYWHEEL_CONTRACT.min ||
      payload.flywheelDefectCount > window.DEMO_FLYWHEEL_CONTRACT.max) {
    errors.push("flywheelDefectCount outside 0-12 contract bound: " + payload.flywheelDefectCount);
  }
  return { ok: errors.length === 0, errors: errors, payload: payload };
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEMO_DATA_IS_SYNTHETIC: window.DEMO_DATA_IS_SYNTHETIC,
    DEMO_BOT_CALLS: window.DEMO_BOT_CALLS,
    DEMO_ADVERSARIAL_SIMULATIONS: window.DEMO_ADVERSARIAL_SIMULATIONS,
    DEMO_TELEMETRY_CONTRACT: window.DEMO_TELEMETRY_CONTRACT,
    DEMO_SIGNAL_ROUTES: window.DEMO_SIGNAL_ROUTES,
    DEMO_BILINGUAL_PARITY: window.DEMO_BILINGUAL_PARITY,
    routeDemoSignal: window.routeDemoSignal,
    getDemoBotCall: window.getDemoBotCall,
    DEMO_WEBHOOK_CONTRACT: window.DEMO_WEBHOOK_CONTRACT,
    DEMO_FLYWHEEL_CONTRACT: window.DEMO_FLYWHEEL_CONTRACT,
    DEMO_PROSPECT_GATE_STATES: window.DEMO_PROSPECT_GATE_STATES,
    DEMO_SECOND_BRAIN_SYNC_STATES: window.DEMO_SECOND_BRAIN_SYNC_STATES,
    buildDemoWebhookPayload: window.buildDemoWebhookPayload,
    verifyDemoCrossSystemSeam: window.verifyDemoCrossSystemSeam
  };
}
