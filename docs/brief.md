# Product Brief — Job Application Assistant

**Document Type:** Initial Product Definition  
**Product Stage:** Discovery Completed  
**Product Strategy:** Personal-first, SaaS-ready  
**Platform:** Responsive Web Application  
**Primary Integration:** Gmail  
**Automation Strategy:** High automation with human approval

---

## 1. Product Vision

Build a personal AI-powered Job Application Assistant that automates repetitive job application activities, from capturing job vacancies across multiple sources to generating personalized application emails and managing recruiter communications.

The primary goal is to reduce the time and effort required to apply for relevant job opportunities.

### Core Value Proposition

- Capture job vacancies from multiple sources.
- Automatically understand job requirements.
- Reuse candidate information intelligently.
- Generate personalized application content.
- Prepare Gmail drafts automatically.
- Allow users to review and approve before sending.
- Track application progress and recruiter communications.

## 2. Target User

Primary persona: Working professional actively looking for new career opportunities.

The initial product is designed for personal usage. However, the architecture should not prevent future multi-user and SaaS expansion.

## 3. Core User Problems

1. Job vacancies are distributed across different platforms and formats.
2. Users manually transfer vacancy information to AI tools.
3. Candidate context must repeatedly be provided to AI.
4. Email subjects and cover letters require repetitive customization.
5. Users manually transfer generated content to email applications.
6. CV and supporting documents must be selected repeatedly.
7. Application history and recruiter communications are difficult to manage consistently.

## 4. Product Solution

Develop a centralized workspace consisting of six core capabilities:

### A. Job Acquisition

Support:
- Plain text input.
- URL input.
- Screenshot/image upload.
- PDF upload.

Future integrations:
- Browser extension.
- Email forwarding.
- Supported job source monitoring.

### B. Candidate Intelligence

Master Candidate Profile:
- Personal information.
- Education.
- Work experience.
- Technical skills.
- Projects.
- Certifications.
- Organization experience.

CV Repository:
- Multiple CV versions.
- CV categorization.
- AI-based CV recommendation.
- Candidate experience matching.

The master profile must act as the source of truth for candidate information.

### C. AI Job Intelligence

- Extract vacancy information.
- Normalize job descriptions.
- Identify company and job position.
- Extract recruiter email and application instructions.
- Detect duplicate vacancies.
- Analyze skill and experience matching.
- Identify requirement gaps.
- Recommend application priority.

Duplicate detection must ask for user confirmation before merging.

### D. AI Application Generation

Automatically generate:
- Email subject.
- Email body.
- Cover letter.
- Recommended CV.
- Supporting attachment recommendations.

Generation rules:
- Language follows vacancy language by default.
- Default tone is professional and concise.
- User can override language and tone.
- Follow recruiter-specific instructions.
- AI selects relevant experience and projects.
- Never fabricate candidate information.
- Produce one recommended draft by default.
- Allow manual editing and regeneration.

The system must distinguish between email body and a separate cover letter attachment when appropriate.

### E. Gmail Integration

Support:
- OAuth authentication.
- Create Gmail Draft.
- Send email after explicit approval.
- Attach recommended CV.
- Preview all email components before sending.

The user must be able to:
- Edit recipient.
- Edit subject.
- Edit email body.
- Review cover letter.
- Replace or add attachments.
- Choose between Gmail Draft and sending through the application.

No automatic sending or mass application.

### F. Career Management

- Application pipeline.
- Application history.
- Application status.
- Recruiter communication history.
- Follow-up reminders.
- Interview tracking.
- Recruiter response classification.
- AI next-action recommendations.
- Application analytics.

## 5. Main User Workflow

Capture Job → Analyze Job → Check Duplicate → Match Candidate → Select CV → Generate Application → Review → Create Gmail Draft / Send → Track Application.

AI should automatically process the vacancy and generate a draft after successful capture.

The user should not need to initiate every generation step manually.

## 6. MVP Scope

### Must Have

1. Candidate Master Profile.
2. Multiple CV Repository.
3. Job Capture (Text, URL, Image, PDF).
4. Job Information Extraction.
5. Duplicate Detection.
6. Job Fit Analysis.
7. AI CV Selection.
8. Experience and Skill Matching.
9. Email Subject Generator.
10. Email Body Generator.
11. Cover Letter Generator.
12. Application Editor.
13. Gmail OAuth Integration.
14. Gmail Draft Creation.
15. Explicit Send Approval.
16. Application History.

### Should Have

1. Application Pipeline.
2. Application Analytics.
3. Follow-up Reminders.
4. Supporting Attachment Recommendations.
5. Application Quality Check.
6. Application Notes.

### Future Enhancements

1. Recruiter Reply Intelligence.
2. Gmail Communication Monitoring.
3. Interview Tracking.
4. Browser Extension.
5. Email Forwarding.
6. Passive Job Monitoring.
7. Multi-provider AI Configuration.
8. Multi-user SaaS Support.

## 7. AI Strategy

Adopt a hybrid AI architecture.

Requirements:
- One primary provider for MVP.
- Provider abstraction for future integrations.
- Configurable model.
- API usage tracking.
- Budget limits.
- Cost monitoring.
- Structured AI output.
- Validation of generated candidate claims.

Do not implement multiple providers unless there is a validated requirement.

## 8. Technical Constraints

### Platform
Responsive Web Application.

### Infrastructure
Local-only deployment for initial product.

### Data
- Local database.
- Local document storage.
- Manual deletion.
- Backup and export capability.
- Secure credential storage.

### Gmail
- OAuth 2.0.
- Minimum necessary scopes.
- Draft creation and approved sending.
- Separate permission decision for reading recruiter replies.

### Privacy
- Candidate information must remain under user control.
- Never expose API keys in frontend code.
- Do not store Gmail credentials in plaintext.
- Avoid unnecessary transmission of candidate data to AI providers.

## 9. Product Principles

1. Automation should reduce repetitive work.
2. User retains control of external actions.
3. Candidate data must be truthful.
4. Recruiter instructions take priority.
5. AI decisions should be explainable.
6. Duplicate detection must preserve original information.
7. Privacy and security are first-class requirements.
8. Build only what is necessary for validated MVP requirements.

## 10. Required Product Agent Deliverables

Based on this brief, produce the following artifacts:

1. Product Requirements Document (PRD).
2. Product Decision Log (PDL).
3. Functional Requirements.
4. Non-functional Requirements.
5. User Personas and JTBD.
6. User Journey and Workflow Diagrams.
7. MVP Scope and Release Roadmap.
8. Information Architecture.
9. Domain Model and Entity Relationships.
10. Technical Architecture Proposal.
11. AI Workflow and Prompt Architecture.
12. Integration Architecture for Gmail.
13. Security and Privacy Requirements.
14. Epic Breakdown.
15. User Stories with Given-When-Then Acceptance Criteria.
16. Initial Implementation Backlog with MoSCoW priorities and estimates.

## 11. Product Agent Instructions

Do not immediately begin implementation.

First:

1. Review this Product Brief.
2. Identify ambiguous requirements and conflicting decisions.
3. Separate confirmed decisions from recommendations.
4. Identify technical risks and dependencies.
5. Evaluate the feasibility of local-only deployment with Gmail OAuth.
6. Propose a practical architecture.
7. Challenge unnecessary features.
8. Identify MVP dependencies and critical paths.

Do not silently change confirmed product decisions.

If a critical decision remains unresolved, present the alternatives and trade-offs for user approval.

The initial architecture should prioritize simplicity, maintainability, privacy, and extensibility.

The final proposal must explain how the product achieves the following outcome:

**A user captures a job vacancy, the AI automatically prepares a personalized application, the user reviews everything in one workspace, and the application can be sent through Gmail with minimal manual effort.**
