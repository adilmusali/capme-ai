# Product Roadmap (Organizer Growth, No Face Recognition)

## 1) Product Focus

- **Primary user:** Organizer
- **Core problem:** Organizers need a faster way to collect guest photos and convert claims into payments.
- **30-day outcome:** Improve upload and payment conversion with low operational overhead.
- **Out of scope:** AI face recognition, complex ML pipelines, major redesigns.

## 2) Success Metrics (Track Weekly)

| Metric | Baseline | 30-day Target | Current |
|---|---:|---:|---:|
| Upload completion rate | _TBD_ | +20% | _TBD_ |
| Claim-to-payment conversion | _TBD_ | +15% | _TBD_ |
| Organizer weekly active rate | _TBD_ | +10% | _TBD_ |
| Payment success rate | _TBD_ | >= 98% | _TBD_ |

Update this table every Friday after release.

## 3) Priority Board

### Now (Must-have)
- Smart upload links (expiry, limits, optional passcode)
- Guest upload UX polish (batch upload, retry, progress)
- Organizer event funnel dashboard (QR scans -> uploads -> claims -> paid)

### Next (Should-have)
- Reminder automation for unfinished uploads
- Team collaboration (organizer invites staff)
- Event financial summary (profit/payout view)

### Later (Nice-to-have)
- Client-facing event portal
- Reusable event templates
- Referral and discount experiments

## 4) Execution Cadence (Weekly)

- **Monday:** Define scope and acceptance criteria
- **Tuesday-Thursday:** Build and test
- **Friday:** Release, review metrics, write decision log
- **Rule:** If not in "Now", it does not enter current sprint

## 5) Sprint Plan (First 4 Weeks)

## Sprint 1 (Week 1): Smart Upload Links

### Goal
Reduce upload abuse and improve organizer control over guest access.

### Scope
- Add upload link expiry time
- Add optional max uploads per link
- Add optional passcode protection
- Show link status (active/expired/locked) in organizer UI

### Acceptance Criteria
- Organizer can configure expiry and limits when sharing links
- Guests see clear errors for expired/invalid links
- API enforces expiry/limits server-side
- Basic audit fields recorded (created_by, created_at, last_used_at)

### Risks
- Breaking existing upload flows
- Timezone handling for expiry

### Test Checklist
- Valid link upload works
- Expired link blocked
- Limit reached blocked
- Passcode mismatch blocked

## Sprint 2 (Week 2): Guest Upload UX + Reliability

### Goal
Increase upload completion rate and reduce drop-offs.

### Scope
- Multi-file upload with progress bars
- Retry failed file uploads
- Better mobile-first upload layout
- Clear success confirmation and next steps

### Acceptance Criteria
- Guests can upload multiple files in one session
- Individual file failures can be retried without losing other progress
- Upload state is understandable on mobile
- Completion screen explains what happens next

### Risks
- Large file handling and timeouts
- Storage/network variability

### Test Checklist
- Slow network behavior
- Upload interruption and retry
- Mixed file types and sizes
- Mobile browser sanity checks

## Sprint 3 (Week 3): Organizer Funnel Dashboard

### Goal
Give organizers clear event performance visibility.

### Scope
- Add per-event funnel cards:
  - QR scans
  - Upload count
  - Claims count
  - Paid claims / revenue
- Add conversion percentages between funnel stages
- Add last 7/30 day filter

### Acceptance Criteria
- Organizer can view funnel data per event
- Ratios are accurate and consistent with existing aggregates
- Empty states are handled cleanly
- Export CSV for dashboard snapshot

### Risks
- Data mismatches between view and API mapping
- Confusion around metric definitions

### Test Checklist
- Events with no activity
- Events with partial funnel activity
- Filter correctness (7d vs 30d)
- CSV includes expected columns

## Sprint 4 (Week 4): Reminder Automation + Review

### Goal
Recover incomplete uploads and validate 30-day impact.

### Scope
- Trigger reminder flow for guests who scanned but did not upload
- Organizer toggle to enable/disable reminders per event
- Basic reminder logs (sent count, last sent time)
- End-of-month review doc with metric outcomes

### Acceptance Criteria
- Reminders only target eligible guests
- Organizer controls reminder behavior at event level
- Reminder sending is logged for support/debug
- Final monthly review compares baseline vs target metrics

### Risks
- Message fatigue or spam risk
- Contact data quality and consent handling

### Test Checklist
- Opt-in/opt-out behavior
- Deduplication (no repeated reminders too frequently)
- Logs are readable and queryable
- Feature flag/off switch works

## 6) Task Intake Template (Use for Every New Idea)

Copy and fill before starting any new work:

```md
### Task: <name>
- User: <organizer/admin/guest>
- Problem: <what pain is being solved>
- Why now: <impact on current goals>
- Scope: <small and specific>
- Out of scope: <explicitly excluded>
- Done criteria:
  - [ ] ...
  - [ ] ...
- Metric affected: <one of the 4 core metrics>
```

## 7) Decision Log

Use this to avoid chat/context confusion. Add one entry after each major task.

| Date | Decision | Why | Impact | Owner |
|---|---|---|---|---|
| _YYYY-MM-DD_ | _Example: Prioritize upload reliability over new admin widgets_ | _Higher conversion impact_ | _Sprint focus stays clear_ | _Adil_ |

## 8) Weekly Review Checklist

- Did we ship what was planned?
- Did at least one core metric improve?
- What should be removed from scope next week?
- What blocker should be solved first next week?
- What is the single most important task for Monday?
