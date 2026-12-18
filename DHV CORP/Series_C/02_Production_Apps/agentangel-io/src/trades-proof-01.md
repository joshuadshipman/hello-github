# TRADES-PROOF-01 [P0] End-to-end fulfillment probe

## Objective
Prove end-to-end fulfillment for a fake plumber signup through lead capture and visibility.

## Scope
1. Fake plumber signup
2. DID configuration
3. Bot answers with business info
4. Test call
5. Lead captured and visible

## Receipt
- Transcript
- Capture JSON
- Gap list

## Validator
Mistral W1

## Verify-by
2026-08-31 EOD

## Status
REOPENED-BY-GATE 2026-09-30T23:12:48.653Z

## Gate Note
ROW_UNPARSEABLE

## Required Evidence
- Signup confirmation for the fake plumber account
- DID configuration record showing the assigned number and routing
- Bot response transcript containing the configured business information
- Test call transcript
- Lead capture JSON
- UI or API evidence that the captured lead is visible
- Gap list with owner, severity, and remediation status

## Acceptance Criteria
- Fake plumber signup completes successfully
- DID is configured and associated with the fake plumber account
- Bot answers with the configured business information during the test call
- Test call completes and produces a transcript
- Lead is captured in JSON format
- Captured lead is visible in the system
- Gap list is produced and attached to the receipt

## Reopen Resolution Requirements
- Re-parse the row so it is machine-readable
- Re-run the end-to-end probe
- Attach fresh transcript, capture JSON, and gap list
- Obtain Mistral W1 validation
- Close only after all acceptance criteria are met