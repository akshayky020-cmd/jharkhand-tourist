# Legal Policy Audit — Jharkhand Tourist

**Date:** 2026-12-23  
**Important notice:** This audit records policy coverage, implementation integrity and flags for legal review. It is **not legal advice**. All policy texts must be reviewed and approved by a qualified Indian legal professional and the business owner before production reliance.

## 1. Required 12-policy coverage matrix

| # | Required policy | Slug(s) in codebase | Coverage / implementation | Audit status / legal-review flag |
|---|---|---|---|---|
| 1 | Terms & Conditions | `terms` | Existing seeded policy, public legal API/page and footer link. | **Present; legal review required** (liability/consumer terms/jurisdiction). |
| 2 | Privacy Policy | `privacy` | Existing seeded policy; updated seed wording from scrypt-only to bcrypt with legacy upgrade note; public API/page exists. | **Present with wording fix; legal review required** (data categories, consent, children, cross-border/Atlas processing, grievance contact). |
| 3 | Refund Policy | `refund` | Existing seeded policy; backend refund states now exposed in UI (`pending`/`processing`/`processed`/`failed`/`not_applicable`); cancellation quote uses 90% refund / 10% charge for paid bookings. | **Present; legal/finance review required** (timelines, provider settlement, statutory rights, exceptions). |
| 4 | Cancellation Policy | `cancellation` | Existing seeded policy; backend `computeCancellationQuote` and preview/cancel flow implemented. | **Present; legal review required** (10%/90% rule, past-trip/eligibility, operator cancellations, no-show). |
| 5 | Booking Policy | `booking` | Existing seeded policy; booking flow requires policy consent and validates fields/seats. | **Present; legal review required** (ticket contract, passenger details accuracy, reschedule/no-show interplay). |
| 6 | Payment Policy | `payment` | Existing seeded policy; Razorpay flow server-verified, sandbox/live guards, no confirmed ticket before verification. | **Present; legal/finance review required** (gateway role, chargebacks, failed/pending payments, convenience fees, tax). |
| 7 | Cookie Policy | `cookies` | Existing seeded policy; session cookie metadata (`HttpOnly`, same-site/secure policy) and localStorage/sessionStorage usage exist. | **Present; legal review required** (cookie categories/consent if tracking/analytics added). |
| 8 | Bus Operator Policy | `bus-operator` | Existing seeded policy; owner/operator portal and operator isolation implemented. | **Present; legal review required** (operator obligations, permits/insurance, platform role). |
| 9 | Passenger Responsibilities | `passenger-policy` (title: “Passenger Policy”) | Existing seeded policy; linked and available via legal API/UI. | **Coverage exists; review title/scope** to ensure explicit passenger responsibilities (ID, conduct, boarding time, safety instructions) are included. |
| 10 | Driver Responsibilities | `driver-responsibilities` | **Added in this pass** to `legalPoliciesSeed.ts`, backend/frontend `LegalDocSlug` unions, legal page map, related-policy map/footer; driver portal enforces assigned-trip operations. | **Present as fallback seed; legal review required** (licensing, duty hours, manifest/safety, platform/operator responsibility). |
| 11 | Grievance Redressal | `grievance-redressal` | Existing seeded policy; support/grievance links present. | **Present; legal review required** (appointment of Grievance Officer/contact/response timelines under applicable Indian rules). |
| 12 | Data Retention & Deletion | `data-retention` | **Added in this pass** to seed, unions, legal page map/footer, sitemap; explains retention/deletion categories. | **Present as fallback seed; legal review required** (retention periods, deletion/account rights, backups/audit/legal holds, privacy request process). |

Additional existing policies (rescheduling, disclaimer, child travel, boarding/dropping, luggage, no-show, women safety, coupon/offers, customer support, about) remain present in seed and are not removed.

## 2. Implementation safeguards

- `01_BACKEND/Database/legalPoliciesSeed.ts` contains the canonical seed texts/slugs including the two new policies and the Privacy Policy bcrypt wording update.
- `01_BACKEND/Services/legalService.ts` merges **only missing** seed slugs into API responses/results. Existing DB documents, Admin CMS edits and DB-unpublished states are never overwritten or auto-published by the fallback merge. Admin editing a fallback-only seed document initializes the missing seed document before creating a new version, preserving versioning.
- Backend/frontend `LegalDocSlug` unions, `LEGAL_PAGE_SLUGS`, related policy map and footer links include the new slugs.
- Test verification:
  - API checks: `/api/legal/driver-responsibilities` and `/api/legal/data-retention` returned 200 `/doc/status: published` on test DB; unknown legal slug returned 404; bootstrap legal list included both new policies (24+ published docs).
  - Browser check: `?page=data-retention` rendered the policy with canonical/WebPage/BreadcrumbList SEO and mobile no-overflow check passed.
  - Unit test: `01_BACKEND/Services/bookingPolicy.test.ts` verifies required new slugs and that Admin-edited legal documents are preserved by seed fallback logic.

## 3. Policy quality flags requiring qualified Indian legal review

1. **Placeholders/effective status:** Seeded policies can show version/effective-date wording such as “Effective: Pending Owner Confirmation”. Production must publish approved version/effective date after legal/business sign-off.
2. **Refund/cancellation policy consistency:** The implemented 90% refund / 10% charge for paid customer cancellations (rounded via `Math.round`) must be checked against the published Cancellation/Refund Policy, payment gateway settlement rules, consumer protection obligations and any operator-specific terms. Refund is shown as `pending` until backend/provider reconciliation; do not claim processed before webhook/provider confirmation.
3. **Privacy/Data Retention:** Retention periods, data categories (passenger ID/contact/booking/payment logs/security events/OTP/sessions/uploads), deletion/account rights, grievance officer contact and backup retention need explicit legal drafting and alignment with actual operations.
4. **Driver/Bus Operator/Passenger duties:** Ensure responsibilities align with real operator contracts, Motor Vehicles Act/rule requirements, permit/insurance checks, driver licensing/duty limits and platform disclaimers; current code does not verify legal compliance of real operators.
5. **Cookie/tracking:** If analytics/marketing cookies are added later, update Cookie Policy/consent mechanisms; current policy should reflect actual cookie/local/session storage usage.
6. **Grievance Redressal:** Confirm named Grievance Officer/contact, acknowledgement and resolution timelines, escalation path and statutory disclosures on the deployed site.
7. **No legal advice:** Seeded policies are operational placeholders/starting drafts and must not be represented as legally approved until counsel signs off.

## 4. Production data safety

- Production legal documents were **not edited** in this audit. Production server/code rollout is blocked pending approval.
- The new fallback policies appear in API responses when the backend with this code is deployed; if production requires new DB records/CMS publication, that change must follow change control and legal approval rather than a destructive migration.

## 5. Status

- **Staging candidate:** All 12 required policy topics are covered in code/fallback seeds and verified on test DB/UI; placeholders and drafts are acceptable only for non-public staging review.
- **Production:** **BLOCKED** until qualified Indian legal counsel and the owner approve final policy text, effective dates, grievance details and retention schedule.
