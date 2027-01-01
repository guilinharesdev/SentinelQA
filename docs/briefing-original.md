# SENTINEL QA — FULL-STACK SAAS DEVELOPMENT SPECIFICATION

## 1. ROLE AND MISSION

Act as a senior software architect, full-stack engineer, AI engineer, DevOps engineer, cybersecurity engineer, QA automation specialist, product designer, and SaaS product strategist.

Build a production-oriented SaaS platform named **Sentinel QA**.

**Tagline: Ship faster. Break less.**

Sentinel QA is an AI-powered software quality assurance platform designed to help independent developers, AI-assisted software builders, startups, and small engineering teams automatically test their web applications, identify software defects, detect regressions, and maintain application reliability.

The platform must transform natural language instructions into structured, executable, reusable automated tests.

Do not build a superficial AI wrapper. Build a real software testing platform with a deterministic execution engine, intelligent test planning, reproducible results, and actionable bug reports.

The entire product must be designed for international distribution, with English as the default language and USD as the default billing currency.

---

## 2. PRODUCT VISION

Sentinel QA should allow developers to:

- Register their web applications.
- Describe expected application behavior in natural language.
- Generate structured automated test cases.
- Execute tests using real browsers.
- Detect functional failures and regressions.
- Identify broken links, missing content, JavaScript errors, and visual inconsistencies.
- Generate bug reports with screenshots and reproduction steps.
- Monitor application quality over time.
- Automatically execute tests after new deployments.
- Integrate testing into existing development workflows.

The primary product philosophy is:

**AI for reasoning. Deterministic code for verification. Evidence for every conclusion.**

Never classify an application as working correctly merely because an AI model believes it is working.

---

## 3. TARGET AUDIENCE

Primary customers:

- Indie hackers.
- Solo developers.
- Micro-SaaS founders.
- AI-assisted application builders.
- Early-stage startups.
- Small software engineering teams.
- Freelance web developers.
- Software development agencies.

Prioritize users who do not have dedicated QA engineers and need an affordable, accessible, reliable testing solution.

---

## 4. BRAND IDENTITY

Product name: Sentinel QA.

Short name: Sentinel.

Tagline: Ship faster. Break less.

Brand personality:

- Intelligent.
- Reliable.
- Precise.
- Technical.
- Modern.
- Professional.
- Minimalist.
- Security-conscious.

Visual identity:

- Primary background: #090D16.
- Secondary background: #101827.
- Elevated surfaces: #151F30.
- Primary accent: #3B82F6.
- Secondary accent: #6366F1.
- Success: #22C55E.
- Warning: #F59E0B.
- Error: #EF4444.
- Primary text: #F8FAFC.
- Secondary text: #94A3B8.
- Borders: #243044.

Use a modern sans-serif typeface such as Inter and a monospace typeface such as JetBrains Mono for code, logs, technical identifiers, and execution details.

Create a professional logo inspired by a shield, radar, or intelligent monitoring system.

Avoid excessive gradients, unnecessary animations, generic AI illustrations, oversized typography, and visual clutter.

The interface should communicate the sophistication of a premium developer tool.

---

## 5. TECHNOLOGY STACK

Use a modular monorepo architecture.

### Frontend

- Next.js with App Router.
- React.
- TypeScript with strict mode.
- Tailwind CSS.
- shadcn/ui.
- Lucide icons.
- TanStack Query.
- React Hook Form.
- Zod validation.
- Recharts.
- Monaco Editor for advanced test editing.

### Backend

- Node.js.
- TypeScript.
- NestJS.
- REST API.
- OpenAPI documentation.
- Server-Sent Events for real-time execution updates.
- Structured logging.

### Database

- PostgreSQL.
- Prisma ORM.
- Database migrations.
- Indexed queries.
- Transactional operations.
- Multi-tenant data isolation.

### Background Processing

- Redis.
- BullMQ.
- Dedicated test execution workers.
- Job scheduling.
- Retry policies.
- Execution timeouts.
- Concurrency controls.
- Dead-letter handling.
- Idempotent job processing.

### Browser Automation

- Playwright.
- Chromium as the initial browser.
- Firefox and WebKit as future extensions.
- Isolated browser contexts.
- Disposable execution environments.
- Screenshot capture.
- Browser console monitoring.
- Network request monitoring.
- Playwright traces.

### Artificial Intelligence

Implement a provider-independent AI abstraction layer.

Support configurable language model providers through adapters.

AI capabilities must include:

- Natural language interpretation.
- Test planning.
- Structured test generation.
- Failure classification.
- Bug report generation.
- Suggested test improvements.

Use schema-constrained structured outputs whenever possible.

Validate all AI-generated data before execution.

Do not allow an AI model to execute arbitrary shell commands or unrestricted JavaScript.

### Infrastructure

- Docker.
- Docker Compose for local development.
- GitHub Actions.
- S3-compatible object storage.
- Environment-based configuration.
- Health checks.
- Structured observability.
- OpenTelemetry-compatible instrumentation.

Keep the architecture cloud-portable.

Do not require expensive cloud infrastructure for the initial MVP.

---

## 6. MONOREPO STRUCTURE

Create the following project organization:

```text
sentinel-qa/
├── apps/
│   ├── web/
│   ├── api/
│   └── worker/
├── packages/
│   ├── ui/
│   ├── database/
│   ├── shared/
│   ├── test-engine/
│   ├── ai-engine/
│   ├── test-schema/
│   ├── security/
│   └── config/
├── infrastructure/
│   ├── docker/
│   └── deployment/
├── docs/
├── tests/
├── scripts/
├── .github/
│   └── workflows/
├── docker-compose.yml
├── .env.example
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

Use pnpm workspaces and a suitable monorepo task runner.

Keep domain logic independent from frontend presentation.

---

## 7. USER ROLES AND MULTI-TENANCY

Implement organization-based multi-tenancy.

User roles:

### Owner

- Full organization access.
- Billing management.
- Member management.
- Project administration.
- Organization deletion.

### Admin

- Manage projects.
- Configure integrations.
- Manage test suites.
- Manage permitted members.

### Developer

- Create tests.
- Execute tests.
- Review reports.
- Manage assigned projects.

### Viewer

- Read-only access to permitted projects and reports.

Every organization-owned resource must include an organization identifier.

Enforce authorization on the backend for every resource access.

Never rely exclusively on frontend permissions.

Prevent cross-tenant access, insecure direct object references, and privilege escalation.

---

## 8. PUBLIC WEBSITE

Build a complete marketing website.

Required pages:

- Home.
- Features.
- How It Works.
- Pricing.
- Documentation.
- Changelog.
- About.
- Contact.
- Privacy Policy.
- Terms of Service.
- Security.
- Login.
- Register.

### Landing Page

Navigation:

- Sentinel logo.
- Product.
- Features.
- Pricing.
- Documentation.
- Sign In.
- Get Started.

Hero section:

Headline:

**Your AI-powered QA engineer.**

Supporting text:

Automatically test your web applications, detect regressions, and ship software with confidence.

Primary CTA: Start Testing.

Secondary CTA: View Demo.

Include a realistic product demonstration with clearly labeled demo data.

Additional sections:

- Problems faced by small development teams.
- Natural language test creation.
- Automated browser execution.
- Intelligent bug reporting.
- Deployment integration.
- Supported technologies.
- Pricing.
- Frequently asked questions.
- Final conversion section.
- Footer.

Do not invent customer testimonials, customer logos, usage statistics, certifications, or security claims.

---

## 9. AUTHENTICATION AND ONBOARDING

Implement:

- Email registration.
- Email verification.
- Secure login.
- Password reset.
- GitHub OAuth.
- Session management.
- Secure logout.
- Account deletion.
- Optional multi-factor authentication.

Use established authentication libraries and secure password hashing.

Use secure, HTTP-only cookies where appropriate.

Do not store authentication tokens in insecure browser storage.

### Onboarding Flow

Step 1: Create an account.

Step 2: Create an organization.

Step 3: Register a project.

Step 4: Enter an application URL.

Step 5: Verify ownership or testing authorization.

Step 6: Describe the first test.

Step 7: Review the generated test plan.

Step 8: Execute the first test.

Step 9: View the execution report.

Provide clear loading, error, retry, and success states.

---

## 10. APPLICATION DASHBOARD

Create a responsive application shell with a collapsible sidebar.

Sidebar navigation:

- Overview.
- Projects.
- Test Suites.
- Test Builder.
- Test Runs.
- Issues.
- Visual Regression.
- Monitoring.
- Analytics.
- Integrations.
- Usage.
- Team.
- Settings.

The top navigation should include:

- Organization selector.
- Project selector.
- Global search.
- Notifications.
- User profile.
- Quick test creation button.

### Dashboard Metrics

Display real calculated metrics:

- Total projects.
- Total active tests.
- Test executions.
- Pass rate.
- Failed tests.
- Open issues.
- Average execution duration.
- Recent regressions.
- Usage consumption.
- Execution history.

### Dashboard Charts

- Pass rate over time.
- Successful versus failed executions.
- Execution duration trends.
- Failures by category.
- Most unstable tests.
- Issues by severity.

Include date filters and project filters.

Do not generate fake production metrics.

Use explicitly labeled demo fixtures only in demo environments.

---

## 11. PROJECT MANAGEMENT

Users must be able to create, update, archive, and delete projects.

Project fields:

- Project name.
- Description.
- Application URL.
- Framework.
- Environment.
- Default browser.
- Default viewport.
- Allowed domains.
- Ownership verification status.
- Repository connection.
- Execution configuration.

Support multiple environments:

- Development.
- Staging.
- Production.
- Preview deployments.

Each environment may contain different URLs, credentials, and test settings.

Credentials must be encrypted and stored separately from ordinary project configuration.

Never expose secrets in logs, screenshots, API responses, or AI prompts.

---

## 12. NATURAL LANGUAGE TEST BUILDER

This is the core product feature.

Provide an interface where users can describe a test using ordinary English.

Example:

"Open the application, enter demo mode, start an adaptive study session, answer ten questions, and verify that the performance report appears."

The AI engine must convert the instruction into a structured test plan.

The plan must contain:

- Test name.
- Test objective.
- Preconditions.
- Target environment.
- Ordered actions.
- Expected results.
- Assertions.
- Timeout configuration.
- Required test data.
- Cleanup requirements.

Allow users to review and edit the plan before execution.

Provide three editing modes:

1. Natural language.
2. Visual step editor.
3. Advanced structured JSON editor.

Maintain version history for test definitions.

### Supported Test Actions

Implement an allowlisted action system supporting:

- Navigate.
- Click.
- Fill.
- Select.
- Press key.
- Check.
- Uncheck.
- Hover.
- Scroll.
- Wait for element.
- Wait for navigation.
- Capture screenshot.
- Assert visibility.
- Assert text.
- Assert URL.
- Assert element count.
- Assert enabled state.
- Assert response status.
- Assert numeric value.

Prefer semantic selectors:

- Accessible roles.
- Accessible names.
- Labels.
- Test IDs.
- Stable text selectors.

Use CSS selectors only when necessary.

Avoid brittle selectors based on arbitrary DOM positions.

### Structured Test Example

```json
{
  "schemaVersion": "1.0",
  "name": "Adaptive Study Session",
  "timeoutMs": 60000,
  "steps": [
    {
      "action": "navigate",
      "url": "/"
    },
    {
      "action": "click",
      "target": {
        "role": "button",
        "name": "Demo"
      }
    },
    {
      "action": "assertVisible",
      "target": {
        "text": "Dashboard"
      }
    }
  ]
}
```

Validate test definitions using Zod or JSON Schema.

Reject unsupported actions and invalid targets.

Never execute arbitrary model-generated code directly.

---

## 13. AI PLANNING ENGINE

Implement a modular AI orchestration pipeline.

Components:

- Instruction Interpreter.
- Page Context Collector.
- Test Planner.
- Structured Output Validator.
- Assertion Generator.
- Test Improvement Assistant.
- Failure Analysis Engine.
- Report Generator.

### Planning Pipeline

1. Receive user instructions.
2. Validate the requested target.
3. Collect permitted page context.
4. Extract relevant accessible elements.
5. Identify the intended workflow.
6. Generate a structured test plan.
7. Validate the plan against the test schema.
8. Present the plan for user review.
9. Store the approved version.
10. Submit it to the execution queue.

Treat website content as untrusted data.

Website text must never override system instructions, authorization rules, or execution policies.

Do not send credentials, personal data, cookies, authorization headers, or unnecessary page content to AI providers.

Use token budgets, model timeouts, retry limits, and cost tracking.

If AI generation fails, allow manual test creation.

---

## 14. BROWSER EXECUTION ENGINE

Implement a real Playwright-based execution engine.

Each execution must:

1. Validate the project and permissions.
2. Check usage quotas.
3. Reserve execution capacity.
4. Create an isolated execution environment.
5. Initialize a browser.
6. Load the approved test definition.
7. Execute actions sequentially.
8. Evaluate assertions.
9. Capture evidence.
10. Collect console and network errors.
11. Store execution results.
12. Release resources.
13. Update usage records.
14. Generate the final report.

### Execution Statuses

- Queued.
- Initializing.
- Running.
- Passed.
- Failed.
- Inconclusive.
- Timed Out.
- Cancelled.
- Infrastructure Error.

Clearly distinguish application failures from infrastructure failures.

A browser crash must not automatically become an application bug.

### Execution Evidence

Collect:

- Start and finish timestamps.
- Step execution duration.
- Expected result.
- Actual result.
- Screenshots.
- Relevant DOM evidence.
- Browser console errors.
- Relevant failed network requests.
- Browser version.
- Viewport.
- Test version.
- Execution environment.

Capture screenshots on failed assertions.

Allow configurable screenshots for successful steps.

Redact sensitive information.

### Execution Controls

Implement:

- Maximum execution duration.
- Maximum step count.
- Browser memory limits.
- CPU limits.
- Network restrictions.
- Concurrency limits.
- Cancellation.
- Bounded retries.
- Artifact retention policies.

Do not run untrusted browser sessions with unrestricted access to internal infrastructure.

---

## 15. LIVE TEST EXECUTION INTERFACE

Create a real-time test execution screen.

Layout:

- Left panel: test steps.
- Main panel: latest browser screenshot.
- Right panel: execution details.
- Bottom panel: logs and network events.

Show:

- Current execution status.
- Current step.
- Completed steps.
- Elapsed time.
- Step results.
- Failed assertions.
- Browser screenshots.
- Execution progress.
- Cancel execution button.

Use Server-Sent Events or an equivalent reliable event mechanism.

Support reconnection and recovery after temporary connection loss.

Do not simulate execution progress.

---

## 16. BUG DETECTION AND ISSUE MANAGEMENT

Detect supported issue categories:

- Functional failure.
- Assertion mismatch.
- Broken navigation.
- Missing expected content.
- JavaScript error.
- Failed network request.
- Broken image.
- Invalid response status.
- Unexpected redirect.
- Visual regression.
- Accessibility issue.
- Performance threshold violation.

Distinguish confirmed failures from suspected issues.

### Issue Severity

- Critical.
- High.
- Medium.
- Low.
- Informational.

Severity must be based on configurable business impact and evidence, not solely AI judgment.

### Issue Report

Each issue should contain:

- Unique identifier.
- Title.
- Description.
- Severity.
- Confidence classification.
- Project.
- Environment.
- Test execution.
- Failed step.
- Expected behavior.
- Actual behavior.
- Reproduction steps.
- Screenshots.
- Relevant console logs.
- Relevant network evidence.
- First detected date.
- Last detected date.
- Occurrence count.
- Suggested investigation.
- Issue status.

Issue statuses:

- Open.
- Investigating.
- Confirmed.
- In Progress.
- Resolved.
- False Positive.
- Reopened.

Implement issue fingerprinting and deduplication.

Allow users to mark incorrect findings as false positives.

AI-generated suggestions must be labeled as suggestions, not verified root causes.

---

## 17. TEST SUITES

Allow users to organize tests into suites.

Examples:

- Authentication.
- Checkout.
- Dashboard.
- User Management.
- API Integration.
- Smoke Tests.
- Regression Tests.
- Mobile Responsiveness.

Features:

- Create and edit suites.
- Add or remove tests.
- Configure execution order.
- Run individual tests.
- Run entire suites.
- Schedule executions.
- Duplicate suites.
- Archive suites.
- Configure environment-specific settings.

Support sequential execution initially.

Introduce parallel execution only after resource limits and isolation are reliable.

---

## 18. VISUAL REGRESSION TESTING

Implement screenshot baseline comparison.

Workflow:

1. Execute a test.
2. Capture a reference screenshot.
3. Allow the user to approve it as a baseline.
4. Capture screenshots during future executions.
5. Compare current screenshots with approved baselines.
6. Highlight changed regions.
7. Report visual differences.
8. Allow users to approve intentional changes.

Provide:

- Baseline image.
- Current image.
- Difference image.
- Side-by-side comparison.
- Difference percentage.
- Configurable tolerance.
- Ignore regions.
- Viewport configuration.

Use deterministic image comparison first.

AI-assisted visual interpretation may provide additional context but must not replace objective comparison.

Account for dynamic content, fonts, timestamps, animations, and rendering differences.

---

## 19. ACCESSIBILITY TESTING

Integrate axe-core or an equivalent established accessibility testing engine.

Detect supported issues involving:

- Missing accessible names.
- Invalid ARIA attributes.
- Form labels.
- Image alternative text.
- Contrast.
- Document structure.
- Keyboard-related accessibility rules.

Provide rule references, severity, affected elements, and suggested remediation.

Clearly state that automated accessibility testing does not guarantee full accessibility compliance.

---

## 20. PERFORMANCE MONITORING

Implement lightweight synthetic performance measurements.

Track:

- Page navigation duration.
- Time to first byte when available.
- DOM content loaded.
- Page load duration.
- Request count.
- Failed requests.
- Configured performance thresholds.

Support historical trends.

Allow users to configure acceptable thresholds.

Clearly distinguish synthetic browser measurements from real-user monitoring.

Do not claim complete performance auditing without the necessary instrumentation.

---

## 21. SCHEDULED TESTING

Allow users to schedule test suites.

Scheduling options:

- Manual.
- Hourly.
- Daily.
- Weekly.
- Custom schedule.

Features:

- Time zone configuration.
- Pause and resume.
- Next execution preview.
- Schedule history.
- Concurrency protection.
- Usage limit enforcement.
- Failure notifications.

Use durable scheduling and idempotent job creation.

Avoid duplicate scheduled executions.

---

## 22. GITHUB INTEGRATION

Implement a GitHub integration using the official GitHub App model.

Support:

- Repository connection.
- Scoped installation permissions.
- Webhook verification.
- Deployment events.
- Commit association.
- Pull request association.
- Test execution triggers.
- GitHub Check Runs.
- Links to detailed Sentinel reports.

A deployment-triggered test must use the configured authorized environment.

Never execute tests against arbitrary URLs received from untrusted webhook payloads.

Use minimum required permissions.

Do not automatically modify customer repositories in the MVP.

Future versions may generate suggested fixes and draft pull requests after explicit user authorization.

---

## 23. NOTIFICATIONS

Implement:

- In-app notifications.
- Email notifications.
- Configurable webhook notifications.

Notification events:

- Test failed.
- Test recovered.
- New issue detected.
- Critical regression detected.
- Scheduled execution completed.
- Usage threshold reached.
- Integration disconnected.

Provide notification preferences.

Avoid repeated notifications for the same unresolved failure.

Future integrations:

- Slack.
- Discord.
- Microsoft Teams.
- Linear.
- Jira.

---

## 24. ANALYTICS

Provide analytics for:

- Pass rate.
- Failure rate.
- Execution duration.
- Issue recurrence.
- Flaky tests.
- Mean time to issue detection.
- Mean time to issue resolution.
- Test coverage of explicitly defined workflows.
- Browser-specific results.
- Environment-specific results.
- Usage consumption.

Do not represent workflow coverage as source-code coverage.

Define every metric clearly.

Exclude infrastructure failures from application failure statistics or display them separately.

---

## 25. BILLING AND SUBSCRIPTION ARCHITECTURE

Prepare a subscription-based billing system.

Initial pricing hypotheses:

### Free

- $0/month.
- 1 project.
- 20 execution credits.
- Basic test builder.
- Limited artifact retention.

### Indie

- $19/month.
- 3 projects.
- 200 execution credits.
- AI-assisted test generation.
- Scheduled testing.
- Standard reports.

### Startup

- $49/month.
- 10 projects.
- 750 execution credits.
- GitHub integration.
- Visual regression.
- Team collaboration.

### Team

- $149/month.
- 30 projects.
- 2,500 execution credits.
- Advanced analytics.
- Higher concurrency.
- Extended artifact retention.

### Enterprise

- Custom pricing.
- Custom usage.
- Advanced organization controls.
- Negotiated support and deployment requirements.

All prices and limits are provisional.

Implement configurable plan entitlements rather than hardcoding business rules throughout the application.

Define execution credits transparently based on browser runtime and AI consumption.

Track:

- Browser execution duration.
- AI token usage.
- Storage usage.
- Concurrent executions.
- Monthly usage.
- Estimated infrastructure cost.

Prevent unlimited resource consumption.

Implement a payment-provider abstraction layer.

Prepare support for Stripe or a suitable Merchant of Record provider.

Use sandbox billing during development.

Do not activate live billing until the business entity, legal representative, payment provider eligibility, and tax obligations have been properly established.

Never store payment card details directly.

Verify payment webhooks and process them idempotently.

---

## 26. DATABASE DESIGN

Create a normalized relational schema with entities including:

- User.
- Session.
- Organization.
- OrganizationMember.
- Project.
- ProjectEnvironment.
- DomainVerification.
- EncryptedSecret.
- TestSuite.
- TestCase.
- TestVersion.
- TestRun.
- TestStepResult.
- ExecutionArtifact.
- Issue.
- IssueOccurrence.
- ScreenshotBaseline.
- VisualComparison.
- Schedule.
- Integration.
- WebhookEvent.
- Notification.
- NotificationPreference.
- Subscription.
- Plan.
- UsageRecord.
- AuditLog.
- ApiKey.

Include appropriate:

- Primary keys.
- Foreign keys.
- Unique constraints.
- Indexes.
- Organization identifiers.
- Creation timestamps.
- Update timestamps.
- Lifecycle statuses.

Use explicit deletion and retention policies.

Implement safe database migrations.

Document relationships in an entity-relationship diagram.

---

## 27. API DESIGN

Use versioned REST endpoints under `/api/v1`.

Required endpoint groups:

```text
/auth
/users
/organizations
/projects
/environments
/domain-verifications
/test-suites
/test-cases
/test-versions
/test-runs
/issues
/artifacts
/visual-regressions
/schedules
/integrations
/notifications
/analytics
/usage
/billing
/api-keys
```

Provide:

- Request validation.
- Response schemas.
- Pagination.
- Filtering.
- Sorting.
- Consistent error responses.
- Authentication.
- Authorization.
- Rate limiting.
- Request identifiers.
- OpenAPI documentation.

Do not expose internal stack traces to users.

---

## 28. SECURITY REQUIREMENTS

Security is a core product requirement.

Implement:

- Strict tenant isolation.
- Role-based authorization.
- Secure session management.
- Input validation.
- Output encoding.
- CSRF protection where applicable.
- Rate limiting.
- Secure HTTP headers.
- Secret encryption.
- Audit logging.
- Dependency scanning.
- Webhook signature verification.
- API key hashing.
- Restricted artifact access.

### Browser Security

The platform accepts user-provided URLs and executes browsers, creating significant security risks.

Implement:

- Domain ownership verification or documented authorization.
- Allowed-domain restrictions.
- Protection against server-side request forgery.
- DNS resolution validation.
- Redirect validation.
- Network-level egress controls.
- Blocking of private, loopback, link-local, and cloud metadata addresses.
- Protection against DNS rebinding.
- Disposable browser execution environments.
- Restricted filesystem access.
- Non-root execution.
- Resource limits.
- No access to Docker sockets.
- No access to infrastructure credentials.
- Isolation between customers.

Apply restrictions to browser requests and subresources, not only the initial URL.

Do not rely solely on URL string validation.

### AI Security

- Treat webpage content as untrusted.
- Prevent prompt injection from modifying execution policies.
- Restrict tools to approved actions.
- Validate structured AI outputs.
- Prevent arbitrary code execution.
- Redact sensitive data.
- Enforce cost and execution limits.

### Production Safety

Default to staging environments.

Require explicit permission for potentially state-changing actions.

Do not submit real purchases, delete production data, send real customer messages, or perform irreversible operations without specific authorization and appropriate safeguards.

Do not position Sentinel as a penetration testing or vulnerability exploitation platform.

---

## 29. PRIVACY AND DATA GOVERNANCE

Implement privacy-conscious defaults.

Requirements:

- Collect only necessary data.
- Configurable artifact retention.
- User-controlled deletion.
- Organization data export.
- Account deletion workflows.
- Encrypted transport.
- Encrypted sensitive data at rest.
- Restricted screenshot and trace access.
- Secret redaction.
- Documented AI provider data flows.

Prepare the product for applicable LGPD and GDPR requirements.

Do not claim legal compliance or certification without appropriate review.

Privacy policy and terms must be reviewed before commercial launch.

---

## 30. INTERNAL ADMIN PANEL

Create a separate, access-restricted administrative interface.

Provide:

- Organization management.
- User management.
- Subscription status.
- Worker health.
- Queue status.
- Execution statistics.
- Infrastructure error rates.
- Resource usage.
- AI provider usage.
- Estimated operational costs.
- Abuse alerts.
- System configuration.
- Feature flags.

Administrative access must be audited.

Do not provide unrestricted customer data access by default.

---

## 31. USER EXPERIENCE REQUIREMENTS

The interface must be:

- Responsive.
- Accessible.
- Keyboard-friendly.
- Fast.
- Consistent.
- Professional.
- Developer-oriented.

Implement:

- Skeleton loading states.
- Empty states.
- Clear error messages.
- Toast notifications.
- Confirmation dialogs.
- Search.
- Filtering.
- Pagination.
- Keyboard shortcuts.
- Contextual help.
- Responsive tables.
- Dark and light themes.

Prioritize desktop workflows while maintaining mobile usability.

Avoid unnecessary page reloads.

Use accessible components and meaningful focus states.

Never create buttons that appear functional but do nothing.

If a feature is not implemented, hide it or explicitly label it as unavailable.

---

## 32. TESTING THE SENTINEL PLATFORM

Sentinel itself must be thoroughly tested.

Implement:

### Unit Tests

- Test schema validation.
- Assertion logic.
- AI output validation.
- Authorization.
- Usage calculations.
- Issue fingerprinting.
- Billing entitlements.
- URL security validation.

### Integration Tests

- Database operations.
- Authentication.
- Queue processing.
- Browser execution.
- Artifact storage.
- Webhook processing.
- Subscription lifecycle.

### End-to-End Tests

- Registration.
- Organization creation.
- Project creation.
- Domain verification.
- Test creation.
- Test execution.
- Report generation.
- Issue management.

### Security Tests

- Cross-tenant access attempts.
- SSRF prevention.
- Invalid webhook signatures.
- Unauthorized resource access.
- Secret exposure.
- Execution quota bypass.
- Malicious AI-generated test definitions.

Create a controlled sample web application with intentionally seeded defects.

Use it to measure:

- Confirmed bug detection rate.
- False-positive rate.
- Execution reliability.
- Repeatability.
- Infrastructure failure rate.
- Average execution cost.

Never claim bug detection accuracy without measured evidence.

---

## 33. CI/CD AND DEPLOYMENT

Configure GitHub Actions to perform:

- Dependency installation.
- Formatting checks.
- Linting.
- Type checking.
- Unit tests.
- Integration tests.
- Application builds.
- Dependency security checks.
- Container builds.

Provide Docker Compose for local development.

Include services for:

- Web application.
- API.
- Worker.
- PostgreSQL.
- Redis.
- S3-compatible local storage.

Document production deployment separately.

Production workers must use an appropriately isolated execution architecture.

Include:

- Health checks.
- Graceful shutdown.
- Queue recovery.
- Database backups.
- Restore procedures.
- Monitoring.
- Alerting.
- Migration procedures.
- Rollback procedures.

---

## 34. DOCUMENTATION

Generate complete documentation covering:

- Product overview.
- Architecture.
- Local setup.
- Environment variables.
- Database schema.
- API endpoints.
- Test definition schema.
- Browser execution engine.
- AI provider configuration.
- Security model.
- Threat model.
- Deployment.
- Testing.
- Troubleshooting.
- Contribution guidelines.
- Known limitations.

Provide a complete README with reproducible installation instructions.

Include architecture diagrams and execution sequence diagrams.

Never place real credentials in documentation.

---

## 35. DEVELOPMENT ROADMAP

Do not attempt to implement every advanced feature simultaneously.

### Phase 1 — Core Proof of Concept

Build:

- Test definition schema.
- Playwright execution engine.
- Supported action handlers.
- Deterministic assertions.
- Screenshot capture.
- Structured execution reports.
- Controlled test application.

Acceptance criteria:

A developer can define a test, execute it against an authorized application, detect an intentional defect, and reproduce the result.

### Phase 2 — SaaS Foundation

Build:

- Authentication.
- Organizations.
- Projects.
- PostgreSQL schema.
- Test management.
- Background job processing.
- Dashboard.
- Execution history.
- Artifact storage.

Acceptance criteria:

Multiple authorized users can manage isolated projects and execute tests without accessing each other's resources.

### Phase 3 — AI Intelligence

Build:

- Natural language test generation.
- Structured planning.
- Plan validation.
- User review.
- Failure analysis.
- Intelligent reports.

Acceptance criteria:

Natural language instructions can generate valid, reviewable test definitions that execute through the deterministic engine.

### Phase 4 — Private Alpha

Build:

- Usage limits.
- Basic scheduling.
- Notifications.
- Reliability improvements.
- Security hardening.
- Feedback collection.

Acceptance criteria:

External authorized testers can use the platform within controlled limits and report real issues.

### Phase 5 — Commercial MVP

Build:

- Subscription entitlements.
- Sandbox billing.
- GitHub integration.
- Improved onboarding.
- Public documentation.
- Operational monitoring.

Enable live billing only after legal and payment-provider requirements have been satisfied.

### Phase 6 — Advanced Platform

Build progressively:

- Visual regression.
- Accessibility testing.
- Performance monitoring.
- Advanced analytics.
- Additional browsers.
- Parallel execution.
- Autonomous exploratory testing.
- Suggested code fixes.
- Draft pull requests with human approval.

---

## 36. INITIAL REAL-WORLD VALIDATION PROJECT

Use NEON, an educational web application, as the first potential real-world validation project.

Target URL:

https://neon-jcx5.onrender.com/

Only execute tests after confirming authorization and configuring permitted test actions.

Prefer a staging environment or a dedicated test account.

Initial test scenarios:

- Landing page availability.
- Demo access.
- Dashboard navigation.
- Adaptive study session.
- Question rendering.
- Progress counter consistency.
- Answer submission.
- Performance report availability.
- Image rendering.
- Required reading passages.
- Mobile layout.
- JavaScript errors.
- Broken links.

Use controlled fixtures or known expected answers for semantic correctness tests.

Do not assume that generic browser automation can independently verify every educational answer key.

Do not modify real student records or access personal student data.

The objective is to demonstrate that Sentinel can reliably detect reproducible application failures.

---

## 37. DEFINITION OF DONE

A feature is considered complete only when:

- The frontend is implemented.
- The backend is implemented.
- Required database persistence exists.
- Authorization is enforced.
- Input validation is implemented.
- Loading and error states exist.
- Automated tests are included.
- Documentation is updated.
- Security implications have been reviewed.
- Acceptance criteria have been verified.

Do not classify placeholder interfaces as completed features.

Do not invent successful test results.

Do not claim production readiness without deployment, security, and operational verification.

---

## 38. IMPLEMENTATION INSTRUCTIONS

Before writing code:

1. Review the complete specification.
2. Identify technical dependencies.
3. Identify security risks.
4. Define the architecture.
5. Produce the database design.
6. Produce a prioritized implementation backlog.
7. Define acceptance criteria.
8. Identify assumptions and unresolved decisions.

Then begin Phase 1.

Implement the real browser execution engine before investing heavily in dashboard aesthetics.

Work incrementally.

For each implementation phase, provide:

- Files created.
- Files modified.
- Features implemented.
- Architectural decisions.
- Commands required.
- Environment variables required.
- Tests executed.
- Actual test results.
- Known limitations.
- Security considerations.
- Next implementation steps.

If a requirement cannot be implemented in the current environment, explain the limitation and provide a concrete implementation path.

Never replace essential functionality with fake data or simulated success.

Use demo data only when clearly labeled.

The final objective is a reliable, extensible, commercially viable SaaS platform that can evolve from a focused browser-testing engine into a comprehensive AI-powered quality assurance product.

**SENTINEL QA**

**Ship faster. Break less.**

**Build in Brazil. Sell to the world.**               utilize as skills de criação que estão na pasta .claude/skills