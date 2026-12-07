/**
 * Synthetic demo content for the fictional company Kestrel Works.
 * All people, documents and events are invented for this project.
 */
import type { Role, TransitionAction } from '../../shared/domain/model.ts';
import type { DocumentContentInput, User } from '../../shared/documents.ts';

export const SEED_USERS: readonly User[] = [
  { id: 'u-ada', name: 'Ada Okafor', title: 'Policy Writer', roles: ['author'] },
  { id: 'u-leo', name: 'Leo Brandt', title: 'Operations Analyst', roles: ['author'] },
  // Starts as author only; the admin grants the reviewer role during seeding.
  { id: 'u-tom', name: 'Tom Hale', title: 'Engineering Lead', roles: ['author'] },
  { id: 'u-sofia', name: 'Sofia Marín', title: 'Compliance Lead', roles: ['reviewer'] },
  { id: 'u-kenji', name: 'Kenji Mori', title: 'Security Reviewer', roles: ['reviewer'] },
  { id: 'u-priya', name: 'Priya Nair', title: 'Communications Manager', roles: ['publisher'] },
  { id: 'u-elif', name: 'Elif Demir', title: 'Platform Administrator', roles: ['admin'] },
  { id: 'u-nora', name: 'Nora Lind', title: 'Contractor (read-only)', roles: [] },
];

export const DEFAULT_USER_ID = 'u-ada';

export type SeedStep =
  | {
      readonly by: string;
      readonly transition: TransitionAction;
      readonly comment?: string;
    }
  | { readonly by: string; readonly edit: Partial<DocumentContentInput> }
  | { readonly by: string; readonly comment: string };

export interface SeedDocument {
  readonly author: string;
  /** How long before "now" the document was created. */
  readonly daysAgo: number;
  readonly content: DocumentContentInput;
  readonly steps: readonly SeedStep[];
}

/** Submit, approve and publish: the straight path. */
function published(author: string, reviewer: string): SeedStep[] {
  return [
    { by: author, transition: 'submit' },
    { by: reviewer, transition: 'approve', comment: 'Clear and complete. Approved.' },
    { by: 'u-priya', transition: 'publish' },
  ];
}

export interface SeedRoleChange {
  readonly by: string;
  readonly daysAgo: number;
  readonly userId: string;
  readonly roles: readonly Role[];
}

export const SEED_ROLE_CHANGES: readonly SeedRoleChange[] = [
  { by: 'u-elif', daysAgo: 50, userId: 'u-tom', roles: ['author', 'reviewer'] },
];

export const SEED_DOCUMENTS: readonly SeedDocument[] = [
  {
    author: 'u-ada',
    daysAgo: 58,
    content: {
      title: 'Remote Work Policy',
      summary: 'Who can work remotely, how to agree on a schedule, and what the company provides.',
      category: 'policy',
      tags: ['remote', 'hr', 'equipment'],
      body: [
        'Kestrel Works supports remote work for roles that do not require on-site presence. Team leads agree on a weekly pattern with each team member and record it in the team calendar.',
        'Remote employees receive a laptop, a monitor and a one-time home office allowance. Equipment remains company property and is returned when employment ends.',
        'Core collaboration hours are 10:00 to 15:00 in the team’s primary time zone. Outside these hours, people choose when they work.',
      ].join('\n\n'),
    },
    steps: published('u-ada', 'u-sofia'),
  },
  {
    author: 'u-leo',
    daysAgo: 52,
    content: {
      title: 'Expense Reimbursement Procedure',
      summary: 'How to submit expenses, which receipts are needed and when you are paid back.',
      category: 'procedure',
      tags: ['finance', 'expenses'],
      body: [
        'Submit expenses within 30 days through the finance portal. Attach a receipt for every item.',
        'Expenses are reviewed weekly and reimbursed with the next payroll run.',
      ].join('\n\n'),
    },
    steps: [
      { by: 'u-leo', transition: 'submit' },
      {
        by: 'u-sofia',
        transition: 'request_changes',
        comment: 'Please state the approval limit for team leads and what happens to late claims.',
      },
      {
        by: 'u-leo',
        edit: {
          body: [
            'Submit expenses within 30 days through the finance portal. Attach a receipt for every item over 10 EUR.',
            'Team leads approve claims up to 500 EUR; larger claims also need approval from finance.',
            'Expenses are reviewed weekly and reimbursed with the next payroll run. Claims submitted after 30 days need a short written reason.',
          ].join('\n\n'),
        },
      },
      { by: 'u-leo', transition: 'resubmit', comment: 'Added the approval limit and late claims.' },
      { by: 'u-sofia', transition: 'approve' },
      { by: 'u-priya', transition: 'publish' },
    ],
  },
  {
    author: 'u-tom',
    daysAgo: 46,
    content: {
      title: 'Password and Multi-Factor Authentication Guideline',
      summary: 'Minimum password rules and where multi-factor authentication is required.',
      category: 'guideline',
      tags: ['security', 'accounts'],
      body: [
        'Use a password manager and a unique passphrase of at least 14 characters for every company account.',
        'Multi-factor authentication is required for email, source control, the cloud console and the finance portal. Prefer a hardware key or an authenticator app over text messages.',
        'Never share one-time codes. The security team will never ask for them.',
      ].join('\n\n'),
    },
    steps: [
      ...published('u-tom', 'u-kenji'),
      { by: 'u-leo', comment: 'Does this apply to contractor accounts too?' },
      { by: 'u-tom', comment: 'Yes — every account with access to company systems.' },
    ],
  },
  {
    author: 'u-ada',
    daysAgo: 40,
    content: {
      title: 'Q3 Town Hall Announcement',
      summary: 'Date, agenda and how to submit questions for the Q3 town hall.',
      category: 'announcement',
      tags: ['events'],
      body: 'The Q3 town hall takes place in the main hall and online. Submit questions in advance through the internal Q&A board; the most upvoted questions are answered first.',
    },
    steps: [...published('u-ada', 'u-sofia'), { by: 'u-elif', transition: 'archive' }],
  },
  {
    author: 'u-tom',
    daysAgo: 33,
    content: {
      title: 'Vendor Security Assessment Procedure',
      summary: 'Steps to assess a new software vendor before it handles company data.',
      category: 'procedure',
      tags: ['security', 'vendors', 'procurement'],
      body: [
        'Before a vendor processes company or customer data, the requesting team completes the vendor questionnaire and attaches the vendor’s latest security report.',
        'The security team classifies the vendor as low, medium or high risk. High-risk vendors need a review call and sign-off from the compliance lead.',
        'Assessments are repeated every year and whenever the vendor’s scope changes.',
      ].join('\n\n'),
    },
    steps: published('u-tom', 'u-sofia'),
  },
  {
    author: 'u-ada',
    daysAgo: 26,
    content: {
      title: 'Holiday Schedule Announcement',
      summary: 'Office closure days for the end of the year.',
      category: 'announcement',
      tags: ['holidays', 'office'],
      body: 'The offices are closed from 24 December to 1 January. Support rotations are published by each team lead by 1 December.',
    },
    steps: published('u-ada', 'u-kenji'),
  },
  {
    author: 'u-tom',
    daysAgo: 18,
    content: {
      title: 'Incident Response Runbook',
      summary: 'First steps when a production incident is detected, and who to notify.',
      category: 'procedure',
      tags: ['incidents', 'on-call', 'security'],
      body: [
        '1. Acknowledge the alert and open an incident channel.',
        '2. Assign an incident lead and a communications lead.',
        '3. Assess severity using the severity table. For severity 1, notify the on-call engineering manager immediately.',
        '4. Post a status update at least every 30 minutes until the incident is resolved.',
        '5. Hold a blameless review within five working days.',
      ].join('\n'),
    },
    steps: [
      { by: 'u-tom', transition: 'submit' },
      { by: 'u-kenji', comment: 'Should step 3 link to the severity table?' },
      { by: 'u-tom', comment: 'It will once the table is published as its own document.' },
      { by: 'u-kenji', transition: 'approve' },
    ],
  },
  {
    author: 'u-ada',
    daysAgo: 15,
    content: {
      title: 'Accessibility Standards for Internal Tools',
      summary: 'The accessibility level internal tools must meet and how it is checked.',
      category: 'guideline',
      tags: ['accessibility', 'engineering'],
      body: [
        'Internal tools meet WCAG 2.1 level AA. Every interactive element is reachable and usable with a keyboard, has a visible focus indicator and an accessible name.',
        'Automated accessibility checks run in continuous integration. Each release also gets a short manual check with a screen reader.',
      ].join('\n\n'),
    },
    steps: [
      { by: 'u-ada', transition: 'submit' },
      { by: 'u-tom', transition: 'approve', comment: 'Good baseline for our tools.' },
    ],
  },
  {
    author: 'u-leo',
    daysAgo: 12,
    content: {
      title: 'Parental Leave Policy',
      summary: 'Length of parental leave, how to request it and how to return.',
      category: 'policy',
      tags: ['hr', 'leave'],
      body: [
        'All employees may take up to 16 weeks of paid parental leave in the first year after a birth or adoption.',
        'Request leave at least eight weeks in advance where possible.',
      ].join('\n\n'),
    },
    steps: [
      { by: 'u-leo', transition: 'submit' },
      {
        by: 'u-sofia',
        transition: 'request_changes',
        comment: 'Please explain whether leave can be split into several periods.',
      },
      {
        by: 'u-leo',
        edit: {
          body: [
            'All employees may take up to 16 weeks of paid parental leave in the first year after a birth or adoption.',
            'Leave can be taken in up to three separate periods of at least two weeks each.',
            'Request leave at least eight weeks in advance where possible. Returning employees may work reduced hours for the first four weeks.',
          ].join('\n\n'),
        },
      },
      { by: 'u-leo', transition: 'resubmit', comment: 'Added split periods and the return phase.' },
    ],
  },
  {
    author: 'u-leo',
    daysAgo: 9,
    content: {
      title: 'Data Retention Policy',
      summary: 'How long each type of business record is kept and how it is deleted.',
      category: 'policy',
      tags: ['data', 'compliance'],
      body: [
        'Business records are kept only as long as they are needed. Contracts are kept for ten years after they end; support tickets for two years.',
        'Records past their retention period are deleted every quarter.',
      ].join('\n\n'),
    },
    steps: [
      { by: 'u-leo', transition: 'submit' },
      {
        by: 'u-sofia',
        transition: 'request_changes',
        comment:
          'Add the retention period for job applications and name who confirms the quarterly deletion.',
      },
    ],
  },
  {
    author: 'u-ada',
    daysAgo: 6,
    content: {
      title: 'Office Visitor Procedure',
      summary: 'How to register visitors and what hosts are responsible for.',
      category: 'procedure',
      tags: ['office', 'security'],
      body: [
        'Register visitors at least one working day in advance through the reception portal.',
        'Hosts meet their visitors at reception, accompany them at all times and sign them out when they leave.',
      ].join('\n\n'),
    },
    steps: [{ by: 'u-ada', transition: 'submit' }],
  },
  {
    author: 'u-tom',
    daysAgo: 4,
    content: {
      title: 'Open Source Contribution Guideline',
      summary: 'When engineers may contribute to open source projects on company time.',
      category: 'guideline',
      tags: ['engineering', 'open-source', 'licensing'],
      body: [
        'Engineers may contribute fixes and features to open source projects the company depends on.',
        'Before the first contribution to a new project, check its license and contributor agreement with the legal team.',
        'Never publish company code, credentials or customer data in a contribution.',
      ].join('\n\n'),
    },
    steps: [{ by: 'u-tom', transition: 'submit' }],
  },
  {
    author: 'u-ada',
    daysAgo: 2,
    content: {
      title: 'Travel Booking Guideline',
      summary: 'Preferred ways to book business travel and the accommodation budget.',
      category: 'guideline',
      tags: ['travel', 'finance'],
      body: 'Book flights and trains through the travel portal at least two weeks before the trip. Choose economy class for trips under six hours.',
    },
    steps: [],
  },
  {
    author: 'u-leo',
    daysAgo: 1,
    content: {
      title: 'Laptop Refresh Procedure',
      summary: 'When laptops are replaced and how to hand back the old device.',
      category: 'procedure',
      tags: ['equipment', 'it'],
      body: 'Laptops are replaced every four years. IT contacts you a month before your refresh date to schedule the swap.',
    },
    steps: [{ by: 'u-leo', comment: 'Draft — still checking the warranty terms with IT.' }],
  },
];
