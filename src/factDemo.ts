import type { FactSource } from './factSearch.ts';

// Synthetic examples for exercising the prototype. Never mixed with the CWS index.
export const demoSources: FactSource[] = [
  { id: 'demo-survey', name: 'Demo survey summary', approved: true, date: '2025-01-15',
    link: '/samples/fact-demo/survey.txt', text: 'The demo Bandipur survey recorded 12 camera stations.' },
  { id: 'demo-draft', name: 'Demo draft', approved: false, date: '2025-01-16',
    link: '/samples/fact-demo/draft.txt', text: 'The demo Bandipur survey recorded 99 camera stations.' },
];
