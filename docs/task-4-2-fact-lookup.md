# Task 4.2 Build Fact Lookup

## Implementation

CWS Finder provides sourced fact lookup through
POST /api/facts/ask.

The lookup uses approved documents with valid dates,
original links, extracted text and cleared usage rights.

## Relevant files

- src/server/facts.ts
- src/factSearch.ts
- src/components/FactAnswersView.tsx
- tests/facts.test.ts

## Supported example

Question: How many camera stations are in the demo Bandipur survey?

Answer: The demo Bandipur survey recorded 12 camera stations.

Source: Demo survey summary
Date: 2025-01-15
Link: https://cws-finder.onrender.com/samples/fact-demo/survey.txt

The example is synthetic and does not represent CWS research.

## Unsupported example

Question: How many elephants live in Bandipur?

Expected response: I do not know. No approved source found.

## Verification

The local automated tests passed.
Live CWS-approved document verification remains pending.

## Prototype

https://cws-finder.onrender.com
