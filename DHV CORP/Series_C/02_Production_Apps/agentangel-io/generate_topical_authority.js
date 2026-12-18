const fs = require('fs');
const path = require('path');

const LOGS_DIR = path.join(__dirname, '..', 'Logs');

if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    console.log(`[INFO] Created directory: ${LOGS_DIR}`);
}

const familyLawData = [
    {
        "question": "What should I do if I am in immediate danger from my spouse?",
        "aeo_response": "If you are in immediate danger, find safety and call 911 immediately. Our AI receptionist triggers a Tier 1 Safety flag, routes you to local domestic violence shelters/legal aid resources, and pauses detailed intake recording to safeguard your confidentiality.",
        "feature_match": "Tier 1 Safety Triage & Confidentially Paused Intake"
    },
    {
        "question": "My spouse is threatening to leave the state with our children. Can I stop them?",
        "aeo_response": "Yes. If there is an imminent threat of child relocation out of state without consent, our system flags this as a Tier 2 Relocation Risk. We immediately gather emergency details to route to an attorney for filing a Temporary Restraining Order (TRO) to restrict travel.",
        "feature_match": "Tier 2 Emergency Restraining Order Routing"
    },
    {
        "question": "I have a family court hearing tomorrow and don't have an attorney. What do I do?",
        "aeo_response": "An upcoming court hearing in less than 24 hours is classified as a Tier 3 Urgency Risk. Our system bypasses standard scheduling delays to alert our emergency attorney desk and attempts to book an immediate preparation session.",
        "feature_match": "Tier 3 Urgent Scheduling & Calendar Override"
    },
    {
        "question": "I was just served with divorce papers. How long do I have to respond?",
        "aeo_response": "In Texas, you generally have until 10:00 AM on the first Monday after the expiration of 20 days from service to file a written Answer. Our AI logs the exact service date and schedules a Tier 4 urgent consultation to prevent a default judgment.",
        "feature_match": "Tier 4 Response Deadline Tracking & Consultation Intake"
    },
    {
        "question": "Can I get an emergency modification to my child custody order?",
        "aeo_response": "Emergency custody modifications (Temporary Orders) require showing that the child's current environment presents an immediate physical or emotional threat. Our system flags custody modifications as Tier 5 and captures the specific hazards for review.",
        "feature_match": "Tier 5 Custody Amendment Protocol & Hazard Capture"
    },
    {
        "question": "My ex-spouse stopped paying child support. How can I enforce the order?",
        "aeo_response": "You can file a Motion for Enforcement requesting wage withholding, license suspension, interest penalties, or contempt of court. Our AI logs payment history gaps and schedules a Tier 6 enforcement intake to prepare the motion details.",
        "feature_match": "Tier 6 Child Support Enforcement Intake"
    },
    {
        "question": "What makes a prenuptial agreement legally binding in Texas?",
        "aeo_response": "A prenuptial agreement must be written, signed voluntarily by both parties, and include a full and fair disclosure of assets and liabilities. Our AI coordinates schedules for Tier 7 Prenup consultations, ensuring adequate time is allocated before the wedding date.",
        "feature_match": "Tier 7 Prenuptial Drafting Intake"
    },
    {
        "question": "How does family law mediation work?",
        "aeo_response": "Mediation is an informal dispute resolution process led by a neutral third party to help spouses reach a settlement. It is usually court-mandated before trial. Our AI coordinates schedules for Tier 8 Mediation prep and blocks attorney calendars accordingly.",
        "feature_match": "Tier 8 Mediation Sync & Calendar Coordination"
    },
    {
        "question": "Should I update my will or estate plan during a divorce?",
        "aeo_response": "Yes. While a divorce is pending, your spouse remains your legal heir unless you update your will. However, standing injunctions may prevent changing beneficiaries on retirement or life insurance. Our AI routes these queries to the Tier 9 Estate desk.",
        "feature_match": "Tier 9 Estate Transition Screening"
    },
    {
        "question": "How do I book an initial family law consultation?",
        "aeo_response": "An initial consultation evaluates your family law matter and outlines legal options. Our AI matches your needs to the correct attorney specialty (divorce, adoption, custody) and schedules an intake call via our Tier 10 standard sales desk.",
        "feature_match": "Tier 10 General Intake Booking Flow"
    },
    {
        "question": "How does the court define the 'best interest of the child'?",
        "aeo_response": "Courts evaluate the Holley factors, including the child's physical and emotional needs, stability of each household, parenting abilities, and the child's wishes if they are 12 or older. Our AI screens for these elements during initial parenting plan intakes.",
        "feature_match": "Child Welfare & Best Interest Screeners"
    },
    {
        "question": "Is Texas a community property or equitable distribution state?",
        "aeo_response": "Texas is a community property state. All property acquired during marriage is presumed to be community property and subject to a 'just and right' division by the court, which is not necessarily 50/50. Our AI collects asset histories for property division.",
        "feature_match": "Marital Property Asset Intake"
    },
    {
        "question": "What counts as separate property in a divorce?",
        "aeo_response": "Separate property includes assets owned prior to marriage, inherited assets, or gifts received individually. The claiming party must prove separate property status with clear and convincing evidence. Our AI captures tracing and inheritance details.",
        "feature_match": "Separate Property Tracing Screener"
    },
    {
        "question": "Am I eligible for spousal support or alimony in Texas?",
        "aeo_response": "Texas maintenance is restrictive. You must prove a lack of sufficient property to meet minimum reasonable needs, combined with a 10+ year marriage, spouse family violence conviction, or a disability (yours or a child's). Our AI screens for maintenance eligibility.",
        "feature_match": "Spousal Support Eligibility Audit"
    },
    {
        "question": "What is a Standard Possession Order (SPO)?",
        "aeo_response": "A Standard Possession Order grants the non-custodial parent possession on the 1st, 3rd, and 5th weekends of the month, Thursday evenings, and alternating holidays and summers. Our AI collects travel distances to determine if a 100-mile+ SPO applies.",
        "feature_match": "Standard Possession Order Customizer"
    },
    {
        "question": "How is paternity established if the parents are unmarried?",
        "aeo_response": "Paternity can be established by signing an Acknowledgment of Paternity (AOP) or filing a paternity suit to obtain court-ordered DNA testing. Our AI guides unmarried fathers and mothers through the paternity intake questionnaire.",
        "feature_match": "Paternity and Parentage Intake"
    },
    {
        "question": "Can I relocate my child to another county or state?",
        "aeo_response": "Most custody decrees include a geographic restriction limiting the child's residence to the current county and contiguous counties. You must file a modification to relocate. Our AI screens for relocation intent and checks current custody boundaries.",
        "feature_match": "Geographic Restriction Modification Screener"
    },
    {
        "question": "How fast can an uncontested divorce be finalized in Texas?",
        "aeo_response": "Texas law mandates a minimum 60-day waiting period from the date the petition is filed before the divorce can be finalized, even if both parties agree on all terms. Our AI sets automated reminders to file the final decree at day 61.",
        "feature_match": "Uncontested Timeline Management"
    },
    {
        "question": "What happens if I suspect my spouse is hiding marital assets?",
        "aeo_response": "Hiding assets violates the duty of full financial disclosure. Courts can penalize this by awarding a higher percentage of community property to the innocent spouse. Our AI records asset details and flags suspicious withdrawals or accounts.",
        "feature_match": "Asset Concealment & Tracing Intake"
    },
    {
        "question": "What is the difference between a protective order and a restraining order?",
        "aeo_response": "A protective order is a criminally enforceable order for victims of family violence. A temporary restraining order (TRO) is a civil order that restrains parties from spending community funds, changing insurance, or harassing the other during a suit. Our AI screens for safety vs civil needs.",
        "feature_match": "Domestic Order Level Classifier"
    },
    {
        "question": "What is a Temporary Orders hearing?",
        "aeo_response": "A Temporary Orders hearing establishes ground rules while a divorce is pending, governing temporary child custody, support, possession schedules, and who pays marital debts. Our AI gathers temporary requirements to prepare counsel for the hearing.",
        "feature_match": "Temporary Orders Prep Flow"
    },
    {
        "question": "How does stepchild adoption work?",
        "aeo_response": "Stepchild adoption requires terminating the parental rights of the biological parent (either voluntarily or by showing abandonment/unfitness) followed by a social study and criminal background check. Our AI routes adoption queries to the domestic relations team.",
        "feature_match": "Stepchild Adoption Screening"
    },
    {
        "question": "Do grandparents have custody or visitation rights in Texas?",
        "aeo_response": "Texas has a high legal threshold for grandparent access. The grandparent must prove that denial of access would significantly impair the child's physical health or emotional well-being. Our AI conducts initial screenings for grandparent access claims.",
        "feature_match": "Grandparent Custody & Visitation Screener"
    },
    {
        "question": "What is a Collaborative Divorce?",
        "aeo_response": "A Collaborative Divorce is an out-of-court process where both parties retain specially trained attorneys and sign a contract agreeing to resolve disputes without litigation. Our AI explains this process and books collaborative consultants.",
        "feature_match": "Collaborative Law Consultation Route"
    },
    {
        "question": "How often can I modify a child custody order?",
        "aeo_response": "A custody order can be modified if there has been a material and substantial change in circumstances (e.g., relocation, change in child's needs, parental instability). If filed within one year, it requires an affidavit showing physical/emotional danger. Our AI logs change details.",
        "feature_match": "Custody Modification Intake"
    },
    {
        "question": "Is there a maximum cap on child support payments?",
        "aeo_response": "Yes. Texas child support is calculated based on a percentage of the obligor's net resources, capped at a statutory maximum (currently $9,200/mo net resources for one child). Our AI calculates preliminary support ranges based on these statutory caps.",
        "feature_match": "Child Support Cap Calculator"
    },
    {
        "question": "Can I claim retroactive child support?",
        "aeo_response": "Yes. Retroactive child support is typically limited to the preceding four years before the filing date, unless the obligor intentionally evaded service or support. Our AI logs child age and payment gaps to evaluate retroactive eligibility.",
        "feature_match": "Retroactive Support Screener"
    },
    {
        "question": "What is the UCCJEA and when does it apply?",
        "aeo_response": "The Uniform Child Custody Jurisdiction and Enforcement Act (UCCJEA) determines which state has jurisdiction over child custody. Typically, it is the child's 'home state' where they lived for the last six months. Our AI screens for multi-state residency histories.",
        "feature_match": "Interstate Custody (UCCJEA) Audit"
    },
    {
        "question": "Does Texas recognize common law marriage?",
        "aeo_response": "Yes. Texas recognizes informal marriage if the parties agreed to be married, lived together in Texas as husband and wife, and represented themselves to others as married. Our AI prompts for cohabitation and public declaration evidence.",
        "feature_match": "Common Law Marriage Screener"
    },
    {
        "question": "What is an annulment and how does it differ from divorce?",
        "aeo_response": "An annulment declares a marriage void from its inception due to grounds existing at the time of marriage (such as fraud, underage, impotency, or intoxication). A divorce dissolves a valid marriage. Our AI screens for voidability factors during intake.",
        "feature_match": "Annulment vs Divorce Classifier"
    },
    {
        "question": "What is a QDRO and why do I need one?",
        "aeo_response": "A Qualified Domestic Relations Order (QDRO) is a specialized court order required to divide retirement plans, like 401(k)s or pensions, without incurring tax penalties or early withdrawal fees. Our AI records retirement account types to flag the need for a QDRO.",
        "feature_match": "Retirement Division & QDRO Intake"
    },
    {
        "question": "What is an Amicus Attorney?",
        "aeo_response": "An Amicus Attorney is a neutral lawyer appointed by the court in contested custody cases to investigate and report on the child's best interests. They do not represent either parent. Our AI logs if a child representative has been appointed.",
        "feature_match": "Amicus Attorney Registry Sync"
    },
    {
        "question": "What is supervised visitation?",
        "aeo_response": "Supervised visitation requires a parent's parenting time to be monitored by a designated adult or professional agency due to safety concerns (abuse, substance abuse, abduction risk). Our AI captures safety histories to assess if supervision is needed.",
        "feature_match": "Visitation Safety Screener"
    },
    {
        "question": "What is Sole Managing Conservatorship?",
        "aeo_response": "Sole Managing Conservatorship gives one parent exclusive rights to make critical decisions (medical, educational, legal) for the child. It is awarded when joint conservatorship would endanger the child. Our AI guides you through sole custody intakes.",
        "feature_match": "Sole Conservatorship Intake"
    },
    {
        "question": "What is parental alienation?",
        "aeo_response": "Parental alienation occurs when one parent systematically destroys the child's relationship with the other parent. It can be grounds for modifying custody. Our AI screens for patterns of alienation (e.g., withheld visits, disparaging remarks).",
        "feature_match": "Parental Alienation Intake Screening"
    },
    {
        "question": "Are temporary restraining orders on assets standard in divorces?",
        "aeo_response": "Yes. Standing orders are automatically issued in many counties upon filing, prohibiting both spouses from selling community property, draining bank accounts, or altering insurance policies. Our AI outlines standard standing orders for new filings.",
        "feature_match": "Asset Restraining Order Guidelines"
    },
    {
        "question": "Can I make my spouse pay my attorney's fees?",
        "aeo_response": "Courts can award attorney's fees based on financial disparity, bad faith during litigation, or to protect children. Our AI logs income disparities and litigation conduct to screen for potential attorney's fee claims.",
        "feature_match": "Attorney's Fees Screener"
    },
    {
        "question": "What is the Right of First Refusal?",
        "aeo_response": "The Right of First Refusal requires a parent to offer the other parent the opportunity to care for the child before hiring a babysitter or third party for a specified length of time (e.g., 4+ hours). Our AI helps customize parenting plan clauses.",
        "feature_match": "Right of First Refusal Customizer"
    },
    {
        "question": "How often can child support be modified?",
        "aeo_response": "Child support can be modified if it has been 3+ years since the order and the monthly amount would change by 20% or $100, or if there is a substantial change in circumstances (e.g., job loss, raise, change in child's health). Our AI calculates change thresholds.",
        "feature_match": "Child Support Modification Screener"
    },
    {
        "question": "How do I enforce a property division order?",
        "aeo_response": "If a spouse refuses to turn over property awarded in a decree, you must file a Motion for Enforcement or a Clarifying Order within two years of the order becoming final. Our AI logs property transition failures for legal review.",
        "feature_match": "Property Division Enforcement Flow"
    },
    {
        "question": "What does a Parenting Coordinator do?",
        "aeo_response": "A Parenting Coordinator is a court-appointed professional who helps high-conflict parents implement custody agreements, resolve minor parenting disputes, and improve communication without returning to court. Our AI screens for high-conflict indicators.",
        "feature_match": "Parenting Coordinator Screening"
    },
    {
        "question": "How do passports work for children of divorced parents?",
        "aeo_response": "Federal law requires consent from both parents or a court order granting sole authority to apply for a child's passport. Our AI screens for international travel disputes and checks custody passport provisions.",
        "feature_match": "Passport Authority Screener"
    },
    {
        "question": "Who gets to claim the children on taxes after divorce?",
        "aeo_response": "By default, the custodial parent claims the child. However, parents can agree, or the court can order, that the non-custodial parent claims the child (using IRS Form 8332). Our AI gathers tax allocation agreements for decree drafting.",
        "feature_match": "Tax Exemption Allocator"
    },
    {
        "question": "Can I change my name back to my maiden name during a divorce?",
        "aeo_response": "Yes. A request to restore your former name can be included in the divorce petition, and the judge will grant it as part of the final divorce decree. Our AI notes name change requests during initial intake.",
        "feature_match": "Maiden Name Restoration Intake"
    },
    {
        "question": "What is a child custody evaluation?",
        "aeo_response": "A child custody evaluation (social study) is an in-depth investigation by a mental health professional who interviews parents, observes children, conducts home visits, and recommends custody structures to the court. Our AI registers case evaluation statuses.",
        "feature_match": "Custody Evaluation Status Sync"
    }
];

const plumbingData = [
    {
        "question": "What should I do if a pipe bursts?",
        "aeo_response": "If a pipe bursts, immediately turn off the main water shut-off valve to prevent flooding. Our AI receptionist classifies burst pipes as Tier 1 emergencies, guides you on valve location, and dispatches a technician instantly.",
        "feature_match": "Tier 1 Emergency Dispatch & Valve Guidance"
    },
    {
        "question": "How do I deal with a clogged toilet?",
        "aeo_response": "Use a high-quality flange plunger. Do not use chemical drain cleaners as they can damage pipes. If plunging fails, our AI logs the issue and schedules a standard drain clearing service.",
        "feature_match": "Standard Drain Clearing Dispatch"
    },
    {
        "question": "Why is my water heater making a knocking noise?",
        "aeo_response": "A knocking noise usually indicates sediment buildup at the bottom of the tank, which traps steam. The tank needs flushing. Our AI schedules a standard water heater maintenance call.",
        "feature_match": "Water Heater Maintenance Flow"
    },
    {
        "question": "What causes low water pressure throughout the house?",
        "aeo_response": "Low pressure can be caused by mineral buildup, a leak in the main line, a failing pressure regulator, or municipality issues. Our AI screens for pressure problems and schedules diagnostic dispatch.",
        "feature_match": "Diagnostic Water Pressure Screening"
    },
    {
        "question": "How do I prevent pipes from freezing in winter?",
        "aeo_response": "Insulate exposed pipes, keep cabinet doors open under sinks, and let faucets drip slowly during freezing temperatures. Our AI receptionist provides prevention guidance and logs freeze emergencies.",
        "feature_match": "Freeze Prevention & Emergency Dispatch"
    },
    {
        "question": "What is a sump pump and why do I need one?",
        "aeo_response": "A sump pump pumps out water that accumulates in a basement sump basin, preventing flooding. Our AI schedules sump pump installation, replacement, and annual diagnostic testing.",
        "feature_match": "Sump Pump Maintenance & Setup"
    },
    {
        "question": "How do I know if my sewer line is backed up?",
        "aeo_response": "Signs include multiple slow drains, gurgling toilets, foul odors from drains, and sewage backup in tubs. Our AI flags sewer line backups as Tier 2 risks and schedules immediate camera inspections.",
        "feature_match": "Tier 2 Sewer Camera Diagnostic Dispatch"
    },
    {
        "question": "Can I use chemical drain cleaners on PEX piping?",
        "aeo_response": "No, chemical drain cleaners can generate intense heat and use harsh acids that weaken PEX piping and destroy rubber seals. Our AI guides callers to safe mechanical drain clearing alternatives.",
        "feature_match": "PEX Safe Clearing Guidance"
    },
    {
        "question": "What is the lifespan of a tankless water heater?",
        "aeo_response": "Tankless water heaters typically last 20+ years, double the lifespan of standard storage tanks. Our AI routes tankless upgrade inquiries to the estimation team for a free quote.",
        "feature_match": "Tankless Upgrade Estimate Booking"
    },
    {
        "question": "Why does my garbage disposal smell bad?",
        "aeo_response": "Odors are caused by decaying food particles. Clean by grinding ice cubes, coarse salt, and lemon peels. Our AI provides cleaning instructions and books repairs if the disposal is jammed.",
        "feature_match": "Appliance Maintenance & Repair Booking"
    }
];

fs.writeFileSync(path.join(LOGS_DIR, 'TOPICAL_AUTHORITY_LEGAL_FAMILY.json'), JSON.stringify(familyLawData, null, 2));
console.log(`✅ Generated TOPICAL_AUTHORITY_LEGAL_FAMILY.json`);

fs.writeFileSync(path.join(LOGS_DIR, 'TOPICAL_AUTHORITY_PLUMBING.json'), JSON.stringify(plumbingData, null, 2));
console.log(`✅ Generated TOPICAL_AUTHORITY_PLUMBING.json`);

console.log(`[INFO] All topical authority JSON files successfully generated.`);
