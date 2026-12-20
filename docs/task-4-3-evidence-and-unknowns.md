# Task 4.3 - Show Evidence and Handle Unknowns

## Objective
Display the source document, date and original link
for supported facts. Return an explicit unknown response
when evidence is insufficient.

## Implementation
CWS Finder displays citations in Fact Answers.
The backend checks approved sources, dates and links.
Missing or conflicting evidence returns an unknown.

## Supported Example
Question: How many camera stations are in the demo
Bandipur survey?

Answer: The demo Bandipur survey recorded 12 camera stations.

Source: Demo survey summary
Date: 2025-01-15
Link: https://cws-finder.onrender.com/samples/fact-demo/survey.txt

This is a synthetic demonstration, not CWS research.

## Unsupported Example
Question: How many elephants live in Bandipur?

Response: I do not know. No approved source found.

## Verification
- Unapproved documents are excluded.
- Missing dates and links are rejected.
- Conflicting matching statements return unknown.
- Automated fact tests passed.

## Relevant Files
- src/factSearch.ts
- src/server/facts.ts
- src/components/FactAnswersView.tsx
- tests/facts.test.ts

## Prototype
https://cws-finder.onrender.com

## Remaining Limit
Real CWS-approved document evidence requires
confirmation from the authorized CWS contact.
