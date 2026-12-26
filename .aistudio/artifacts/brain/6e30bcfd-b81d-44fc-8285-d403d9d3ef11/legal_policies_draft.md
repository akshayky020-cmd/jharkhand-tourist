# Jharkhand Tourist — Complete Legal Policies, Indian Compliance Audit & Owner Confirmation Package

> **Important Legal Disclaimer:** These policy drafts and compliance notes have been prepared using codebase inspection and Indian statutory research for operational readiness. They are **not certified legal advice**. Before final public launch or regulatory reliance, have a qualified Indian advocate review all 22 policies alongside your actual entity registrations, operator agreements, payment aggregator contracts, and GST filings.

---

## PART 1 — CODEBASE INSPECTION & TRUTHFULNESS AUDIT SUMMARY

Inspecting the existing Jharkhand Tourist codebase (`src/`, `server/`, `index.html`, `.env.example`) reveals the following verified architecture and compliance gaps:

### 1.1 Architecture Overview
- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 SPA (`src/App.tsx`, `src/context/AppContext.tsx`, `src/components/*`). Supports 13 Indian languages (`en`, `hi`, `bn`, `gu`, `ta`, `te`, `kn`, `ml`, `mr`, `pa`, `or`, `as`, `kok`).
- **Backend & Database:** Node.js + Express (`server.ts`, port `3000`) with built-in SQLite (`node:sqlite` at `data/jharkhand_tourist.db`). Uploaded files (bus photos, CMS banners, QR screenshots) are stored locally in `/uploads`.
- **Client Browser Storage:**
  - `window.sessionStorage`: `jt_auth_token` (JWT bearer token), `jt_guest_session` (10-minute seat lock session ID).
  - `window.localStorage`: `jt_lang` (selected UI language code).
  - **Cookies & Third-Party Analytics:** No HTTP cookies are set by Express for authentication, and **no Google Analytics, Meta Pixel, or third-party ad trackers** exist in `index.html` or `src/`. External resource requests include Razorpay's checkout script (`https://checkout.razorpay.com/v1/checkout.js` loaded on demand during online checkout) and Google Fonts (`fonts.googleapis.com`).

### 1.2 Critical Legal & Truthfulness Discrepancies Found in Existing Code
1. **Only 6 Policy/Info Pages Exist (16 Missing):** Currently only About Us, Contact Us, Privacy Policy, Terms & Conditions, Cancellation Policy, and FAQ exist—mostly as 1–3 sentence summaries. None contain statutory Indian disclosures, effective dates, tables of contents, or Grievance Officer details.
2. **Operator vs. Marketplace Ambiguity:** `buses.operator_name` supports multi-operator listings (Admin Fleet groups by "Bus Operators"), and UI copy alternates between calling Jharkhand Tourist *"operates scheduled intercity buses"* and *"with verified operators"* / *"Ask Operator on WhatsApp"*. Legal entity duties under **Consumer Protection (E-Commerce) Rules, 2020** (inventory vs. marketplace entity) and **CGST Act Section 9(5)** depend directly on your actual operating model.
3. **Cancellation & Refund Logic in Code (`server.ts:1581–1654`):**
   - Online self-cancellation only checks `snap.journeyDate >= today` (date string comparison; **does not check exact departure hour/minute**). Past journey dates are blocked.
   - **Flat 90% refund / 10% deduction** (`Math.round(totalFare * 0.9)`) is hardcoded for ALL `payment_status = 'paid'` online bookings regardless of hours prior to departure or operator.
   - **Partial seat cancellation is NOT supported** (cancelling cancels all seats on the PNR).
   - Cancelling sets `payment_status = 'refund_pending'`; refunds are **NOT automatically triggered via Razorpay Refund API** in code—finance staff must manually settle and mark `refunded` in Admin Panel.
   - QR pending (`payment_pending`) or Pay-at-Boarding (`payment_status = 'pending'`) cancellations set `refundAmount = 0`.
4. **Rescheduling:** Online ticket rescheduling/date modification is **NOT implemented** in frontend or backend.
5. **Payment Modes & Sandbox vs. Live Status:**
   - Supports **Razorpay Online Checkout** (UPI, Cards, Net Banking, Wallets), **Manual Merchant UPI QR + UTR upload** (`qr_code` routed to `qr_payments` admin review queue), **Pay at Boarding** (`pay_at_boarding`, configurable toggle), and offline admin counter bookings (`cash`, `upi`, `bank_transfer` currently disabled by default).
   - Without `.env` keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`), online checkout runs in **Local Sandbox Mode**.
6. **Taxes, GST & Convenience Fees:** `totalFare = sum(baseFare + seat.fareDelta) - couponDiscount`. **No separate GST breakdown, convenience fee, or GST tax invoice** is currently generated in checkout or PDF tickets (`src/lib/ticketPdf.ts`).
7. **Support Hours & Notification Claims Contradiction:**
   - `App.tsx` and translations claim **"24/7 Passenger Support"**, while `DEFAULT_WEBSITE_CMS.contactContent` states **"06:00 AM to 11:30 PM IST"**.
   - `BusDetailModal.tsx:1245` displays **"SMS & Email confirmation sent."**, whereas `createNotification()` in `server.ts:173` only writes in-app records to SQLite `notifications` (no external SMS/WhatsApp/Email gateway API is integrated yet).
8. **Safety / Verification Claims Without Automated Backing:** `Primo Bus`, `On-Time Guarantee`, `GPS Tracking`, and `CCTV` toggles/tags exist in database/UI without live GPS telemetry integration or mandatory operator RC/permit/insurance document uploads.
9. **Checkout Consent & Pre-Payment Disclosure Missing:** No affirmative checkbox or link to Terms, Privacy, Cancellation, and Refund policies exists at checkout or registration, and accepted policy versions/timestamps are not recorded in the DB.
10. **Admin CMS Gaps:** `AdminWebsiteStaffSection` currently only edits plain-text blobs for 5 pages + FAQ. It lacks drafts vs. published status, live preview, effective/last-updated dates, version history, author/audit metadata on policy revisions, version restore, and controls for all 22 documents.

---

## PART 2 — INDIAN LEGAL RESEARCH REPORT (INTERNAL COMPLIANCE REFERENCE)

Research verified against Government of India official frameworks (MeitY, DoCA/CCPA, MoRTH, RBI, CBIC):

| Law / Instrument | Key Verified Provisions & Timelines | Mandatory vs. Best Practice | Website Implementation Impact |
| :--- | :--- | :--- | :--- |
| **Consumer Protection Act, 2019 & E-Commerce Rules, 2020** (`consumeraffairs.nic.in`, `egazette.gov.in`) | Displays legal name, geographic address, customer care & Grievance Officer details (Rule 4/5); **acknowledge complaints within 48 hours**, **redress within 1 month**; prohibit unfair trade practices; disclose total price before purchase, clear cancellation/refund terms, no pre-selected cancellation charges or hidden fees. Country/origin & marketplace seller disclosures apply if acting as a marketplace. | **Mandatory** (Currently in force) | Publish Grievance Officer details, mandatory 48h/1-month SLA, pre-payment fare & 90% cancellation disclosure, truthful UI claims, and clear platform role (operator vs. marketplace). |
| **Guidelines for Prevention & Regulation of Dark Patterns, 2023** (CCPA, Gazette Nov 30, 2023) | Prohibits **13 dark patterns**: False Urgency, Basket Sneaking, Confirm Shaming, Forced Action, Subscription Trap, Interface Interference, Bait & Switch, Drip Pricing, Disguised Ads, Nagging, Trick Question, SaaS Billing, Rogue Malwares. | **Mandatory** (Effective Nov 30, 2023) | No fake seat countdowns/urgency; no pre-ticked checkboxes for consent, add-ons, or marketing; total fare with zero surprise fees at final click; equal-prominence choices. |
| **DPDP Act, 2023 & DPDP Rules, 2025** (MeitY G.S.R. 846(E), notified Nov 13/14, 2025) | **Phased Commencement:** (1) Nov 2025: Board setup/definitions; (2) **Nov 2026**: Consent Manager registration/standards (Sec 6(9)); (3) **May 2027**: Core Data Fiduciary obligations—standalone itemized privacy notice (Sec 5), free/specific/unconditional consent (Sec 6), data access/correction/erasure rights & breach intimation (Sec 8, 11–13), **verifiable parental consent for children under 18 (Sec 9)**. | **Mandatory per phased dates** (Prepare full DPDP compliance now; IT Act Sec 43A remains parallel until May 2027 repeal u/s 44(2)) | Affirmative non-bundled consent checkboxes; withdrawal/erasure mechanism; parental consent rule in Child & Privacy Policies; data retention & breach response clauses. |
| **IT Act, 2000; SPDI Rules, 2011; IT Rules, 2021; CERT-In Directions, 2022** | Sec 43A / SPDI Rules 2011 require published privacy policy & reasonable security practices for Sensitive Personal Data (passwords, financial info) until Sec 44(2) DPDP commencement in May 2027. Sec 72A penalizes unlawful disclosure. CERT-In (Apr 2022 u/s 70B) requires **6-hour cyber incident reporting** & IST log retention. Sec 79/IT Rules 2021 govern intermediary due diligence if hosting 3rd-party operators/reviews. | **Mandatory** (In force) | Publish clear Privacy Policy & Cookie Policy; never claim false ISO 27001 / PCI-DSS certifications unless audited; maintain audit/login logs & incident handling process. |
| **Motor Vehicles Act, 1988 & All India Tourist Vehicles (Permit) Rules, 2023** (MoRTH, effective May 1, 2023) | Stage carriage vs. contract carriage/tourist permits; online national permit portal; verified **Certificate of Fitness, Third-Party/Motor Insurance, PUC, road tax**, licensed drivers, safety & signage rules; prohibition of additional state border taxes on valid AITP tourist vehicles. Passenger safety & statutory carrier duties cannot be waived arbitrarily. | **Mandatory** (In force; governs road transport operators) | Operator Policy must require valid RC, Fitness, Insurance, PUC, AITP/Stage Permit, licensed drivers; Passenger/Disclaimer must preserve statutory passenger rights under Indian law. |
| **RBI Payment Aggregator Master Directions & Harmonised TAT Circular (`RBI/2019-20/67`)** | Online Payment Aggregators (e.g., Razorpay) are RBI-regulated; failed transactions where amount is debited must be reversed within **T+1 day (UPI/IMPS)** and **T+5 days (Cards/Net Banking)** with ₹100/day suo motu delay compensation by payment participants; ODR system (`RBI/2020-21/21`) & RBI Integrated Ombudsman escalation after 30 days. | **Mandatory** (For regulated banks/PAs; governs merchant disclosure) | Disclose failed transaction TATs accurately (T+1 UPI / T+5 Cards/NetBanking), Razorpay live vs. direct merchant QR+UTR queue truth, and chargeback/ODR channels. |
| **GST Framework — Passenger Transport & CGST Act Sec 9(5)** (`cbic.gov.in`, 52nd GST Council updates) | Transportation of passengers via bus (AC vs. Non-AC) typically attracts **5% GST (without ITC)** or **12% GST (with ITC)**, while Non-AC stage carriage offline exemptions differ from AC/contract carriage or ECO supplies. **u/s 9(5) CGST Act**, if bus transport is supplied through an Electronic Commerce Operator (ECO) by a **non-corporate operator** (proprietorship/partnership/LLP), the **ECO is liable to pay GST**; corporate bus operators pay their own GST. | **Mandatory once GST threshold/9(5) applies** | Confirm whether Jharkhand Tourist operates own fleet vs. multi-operator ECO marketplace and GSTIN status before showing GST breakdown & tax invoicing rules. |

---

## PART 3 — OWNER INFORMATION REQUIRED REPORT (BEFORE IMPLEMENTATION)

Please confirm or supply the following unverified details (marked `[NEEDS OWNER CONFIRMATION]` in the 22 draft policies):

1. **Legal Entity & Business Registrations:**
   - Exact registered legal entity name (e.g., *Jharkhand Tourist Travels Pvt. Ltd.* / Proprietorship / Partnership / LLP)
   - Business constitution type & registration numbers (CIN / LLPIN / Udyam / Shop & Establishment, PAN, GSTIN — or confirm if not yet GST-registered / exempt)
   - Verified Registered Office Address (confirm if `Khadgarha Bus Terminal, Kantatoli, Ranchi, Jharkhand 834001` is your real office or demo address)
   - Competent Indian court jurisdiction city/state (default proposed: Ranchi, Jharkhand — preserving statutory consumer commission jurisdiction rights under Consumer Protection Act 2019!)
2. **Grievance Officer & Data Privacy Contact (Mandatory in India):**
   - Full Name, Designation, Official Email, Dedicated Phone Number, Working Hours, Postal Address
3. **Actual Business Role:**
   - **(A)** Own Bus Fleet Operator only, **(B)** Online Bus Ticketing Marketplace/Aggregator for third-party operators, OR **(C)** Hybrid (Own fleet + partner bus operators)?
4. **Official Verified Contact & Working Hours:**
   - Official Customer Support Phone, Official WhatsApp Number, Official Support Email
   - Actual operating hours: **24/7**, OR **06:00 AM – 11:30 PM IST daily**, OR another schedule?
5. **Cancellation, Refund & Rescheduling Rules:**
   - Keep current system rule (**flat 10% deduction / 90% refund before journey date**, zero refund on past journeys, no partial seat cancellation, no online rescheduling) OR do you want tiered hour-based cancellation slabs (e.g., 24h / 12h / 2h) and/or rescheduling implemented?
   - Confirm exact bank refund settlement timeline after cancellation (e.g., 5–7 working days via bank/UPI or Razorpay automated refund).
   - Confirm if **Pay at Boarding** no-show/seat release cut-off should be e.g. 15–30 minutes before departure.
6. **Payments, GST & Invoicing:**
   - Will Razorpay run with **Live Production Keys** on launch or remain in test/sandbox mode until KYC?
   - Confirm your real **Merchant UPI ID / Bank Account** details (currently seeded: `jharkhandtourist@sbi`, `jharkhandtourist@icici`, SBI Ranchi demo A/C).
   - Are displayed ticket fares **GST-inclusive**, or do you need itemized GST + convenience fee + tax invoice generation added?
7. **SMS / WhatsApp / Email Notifications & Safety Features:**
   - Confirm whether external SMS/Email/WhatsApp APIs (MSG91/Gupshup/SMTP) will be connected, OR whether copy should honestly say *"In-app ticket & PDF confirmation (with WhatsApp/Phone assistance)"* until external gateways are connected.
   - Confirm actual **luggage allowance** (e.g., 15–20 kg cabin/boot per passenger), **child free-travel age cut-off** (e.g., under 5 years without separate seat vs. 5+ full fare), and **minimum boarding reporting time** (e.g., 15–30 minutes prior).
   - Confirm **Women Safety** operational rules (e.g., pink/female adjacent seat preference—already partially supported via `bookedSeatGenders` in backend!—mandatory emergency contact details, operator incident escalation).
8. **Scope Confirmation for Implementation (Parts 5, 6, 7):**
   - Approve minimally extending Admin Website CMS to manage **all 22 pages** with **Draft / Published / Unpublished**, **Live Preview**, **Effective Date & Last Updated Date**, **Version History + Author Attribution**, and **Restore Previous Version** (restricted to authorized Admin roles).
   - Approve adding a **pre-payment Cancellation & Refund Summary box + non-preticked affirmative consent checkbox** at checkout/booking/account that records exact **accepted policy version + timestamp** in SQLite (`policy_acceptances` table).

---

## PART 4 — COMPLETE DRAFTS OF ALL 22 POLICIES & INFORMATION PAGES

> All 22 documents below are written in clear Indian English specifically for **Jharkhand Tourist** (`Currency: INR ₹`, `Market: India`), honoring verified code behavior and marking every missing owner fact as `[NEEDS OWNER CONFIRMATION]`.

---

### A. LEGAL & WEBSITE POLICIES (1–9)

#### 1. Terms & Conditions
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. Platform Identity & Role | 2. Acceptance & Eligibility | 3. Account & Guest Browsing | 4. Search, Seat Selection & Pricing | 5. Booking & Payment Confirmation | 6. Cancellation, Refund & No-Show | 7. Passenger Conduct & Boarding | 8. Platform Role & Operator Responsibility | 9. Intellectual Property & Prohibited Use | 10. Limitation of Liability & Statutory Rights | 11. Grievance Redressal, Governing Law & Jurisdiction

1. **Platform Identity & Role:** This website and booking portal ("Platform") are operated by **Jharkhand Tourist** (`[NEEDS OWNER CONFIRMATION: Registered Legal Entity Name, Constitution, CIN/LLPIN/Registration No., GSTIN]`), having its office at `[NEEDS OWNER CONFIRMATION: Verified Office Address; currently seeded as Khadgarha Bus Terminal, Kantatoli, Ranchi, Jharkhand 834001]`. `[NEEDS OWNER CONFIRMATION: Specify whether Jharkhand Tourist operates its own bus fleet, acts as an online booking intermediary for third-party bus operators, or both.]`
2. **Acceptance & Eligibility:** By browsing routes, locking seats, creating an account, or confirming a booking, you agree to these Terms & Conditions and all linked policies (Privacy, Cancellation, Refund, Payment, Booking, Rescheduling, Cookie, and Passenger policies). To enter into a binding booking contract under the Indian Contract Act, 1872, you must be at least 18 years old and legally competent to contract. Bookings for passengers below 18 years must be made by a parent or legal guardian.
3. **Account & Guest Browsing:** You may search routes, view fares, and check seat maps without creating an account. Seat reservations require authentication via Mobile OTP or configured Google Sign-In, or verified booking entry. You are responsible for safeguarding your account access and providing accurate passenger name, mobile number, age, gender, and contact email.
4. **Search, Seat Selection & Pricing:** All fares are displayed in **Indian Rupees (INR ₹)**. Seat selection holds selected seats temporarily via a server-side 10-minute session lock; locks expire automatically if booking is not completed. Total fare equals the sum of seat fares (base fare plus applicable berth/deck differential) minus verified promotional coupon discounts. `[NEEDS OWNER CONFIRMATION: Clarify whether displayed fares are GST-inclusive or exclusive, and whether any convenience/gateway fee applies.]`
5. **Booking & Payment Confirmation:**
   - **Online Checkout (Razorpay):** Bookings are confirmed only upon server-side cryptographic verification of payment.
   - **UPI QR with UTR Verification:** Bookings submitted via direct merchant UPI QR remain in `Payment Pending` status with seats temporarily held only after valid submission, and are confirmed only upon manual admin/finance verification of the 12-digit/6+ character UTR reference.
   - **Pay at Boarding:** Where enabled, seats are reserved immediately (`Booking Confirmed`, `Payment Pending`) subject to boarding payment rules in the Booking Policy.
   - **Offline Assistance Channels (WhatsApp/Phone/Email):** Manual bookings entered by authorized staff create valid PNR tickets recorded in the Platform.
6. **Cancellation, Refund & No-Show:** Governed strictly by our Cancellation Policy, Refund Policy, Rescheduling Policy, and No-Show Policy. Currently, online self-rescheduling is not supported, and partial seat cancellation is not available.
7. **Passenger Conduct & Boarding:** Passengers must arrive early at the selected boarding point with the PNR/PDF ticket and valid government photo ID, comply with conductor/driver safety instructions, and refrain from carrying prohibited, hazardous, or illegal items.
8. **Platform Role & Operator Responsibility:** `[NEEDS OWNER CONFIRMATION: Based on own fleet vs. aggregator role, state allocation of carriage duties, route timing disclaimers for highway traffic/weather, and operator Motor Vehicles Act compliance.]`
9. **Intellectual Property & Prohibited Use:** All Jharkhand Tourist trademarks, seat-map software, UI, text, and uploaded bus media belong to Jharkhand Tourist or respective licensors. Automated scraping, fraudulent UTR submissions, fake bookings, or seat-blocking abuse are strictly prohibited and may result in account suspension and legal action.
10. **Limitation of Liability & Statutory Rights:** To the extent permitted by applicable law, Platform liability for booking technical errors is limited to refunding the fare actually paid for the affected transaction. **Nothing in these Terms limits or excludes any statutory rights or remedies available to consumers under the Consumer Protection Act, 2019, the Motor Vehicles Act, 1988, or any mandatory Indian law.**
11. **Grievance Redressal, Governing Law & Jurisdiction:** Disputed claims may first be raised with Support or our Grievance Officer (see Grievance Redressal Policy). These Terms are governed by the laws of India. Subject to mandatory consumer forum jurisdiction under the Consumer Protection Act, 2019, courts at `[NEEDS OWNER CONFIRMATION: e.g., Ranchi, Jharkhand]` shall have jurisdiction.

---

#### 2. Privacy Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. Scope & Indian Legal Framework | 2. Personal Data We Collect | 3. Purposes & Legal Basis | 4. Consent & Withdrawal | 5. Payment & Financial Information | 6. Sharing & Third Parties | 7. Data Security Practices | 8. Data Retention & Deletion | 9. Your Privacy Rights | 10. Children's Data | 11. Breach Response | 12. Data Protection / Grievance Contact

1. **Scope & Indian Legal Framework:** This Privacy Policy explains how **Jharkhand Tourist** (`[NEEDS OWNER CONFIRMATION: Legal Entity Name]`) collects, uses, stores, protects, and deletes personal data in compliance with the **Information Technology Act, 2000**, **IT (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011** (presently applicable), and the **Digital Personal Data Protection (DPDP) Act, 2023 & DPDP Rules, 2025** (notified November 2025 with phased compliance milestones through November 2026 and May 2027).
2. **Personal Data We Collect:**
   - **Account & Identity Data:** Full name, mobile phone number, optional email address, preferred language, authentication provider (`otp` / `google` / `password`).
   - **Booking & Passenger Manifest Data:** Passenger name, phone, email, age, gender (used including for female adjacent seat safety checks), boarding/dropping points, seat numbers, PNR code, coupon used, and consent timestamps/versions.
   - **Payment Verification Records:** Payment method, amount, Razorpay order/payment IDs, or customer-submitted UTR reference and optional UPI payment screenshot (we do **not** store full credit/debit card numbers, CVV, or UPI PINs).
   - **Support, Reviews & Technical Logs:** Support ticket messages, coach ratings/comments, server login history (identifier, role, status, IP address, user-agent), and staff audit trails.
3. **Purposes & Legal Basis:** We process data strictly for ticket booking, seat locking, payment verification, PNR/PDF generation, schedule/cancellation alerts, fraud/duplicate-UTR prevention, customer/grievance support, and statutory accounting/audit obligations, based on your explicit consent and contractual necessity.
4. **Consent & Withdrawal:** You provide specific, affirmative consent (without pre-ticked boxes) before confirming bookings or creating accounts. You may withdraw optional consent or request account/data erasure (subject to mandatory statutory tax, booking audit, or legal retention) by contacting `[NEEDS OWNER CONFIRMATION: Privacy/Grievance Email]`. Note that withdrawing essential booking data prior to journey completion may prevent ticket fulfillment.
5. **Payment & Financial Information:** Online card/UPI/netbanking payments are processed via configured Razorpay checkout endpoints (or Sandbox test mode prior to live production activation). Manual QR verification collects only the UTR reference and optional screenshot proof uploaded securely to our server.
6. **Sharing & Third Parties:** Passenger manifest details (name, seat number, boarding point, masked/required contact) are shared strictly on a need-to-know basis with the assigned bus crew/driver/operator (`[NEEDS OWNER CONFIRMATION: clarify own crew vs. partner bus operators]`), payment processor (`Razorpay` when live), configured telecom/messaging providers (`[NEEDS OWNER CONFIRMATION: if SMS/WhatsApp/Email gateway connected]`), or lawful government/police/judicial authorities when legally compelled. **We never sell personal data.**
7. **Data Security Practices:** Passwords are hashed using cryptographic `scrypt` with random salts; tokens are HMAC-SHA256 signed; role-based access control restricts staff/admin modules; SQLite WAL database snapshots and upload path validation protect stored files; driver phone numbers remain masked until booking where configured. We do not claim third-party security certifications (such as ISO/PCI badges) unless independently certified and verifiable.
8. **Data Retention & Deletion:** Active account and booking records are retained as needed for trip completion, refunds, grievance handling, and Indian tax/accounting or legal limitation requirements (`[NEEDS OWNER CONFIRMATION: exact retention duration, e.g., 8 years for financial/tax records under GST/Income Tax rules]`). Temporary guest seat locks auto-expire after 10 minutes; OTP codes expire rapidly.
9. **Your Privacy Rights:** Subject to Indian law, you have the right to: (a) access a summary of personal data processed, (b) request correction/updating of inaccurate profile details (directly in **My Account → Personal Details** or via Support), (c) request erasure where no statutory retention duty applies, (d) nominate another individual (per DPDP Act provisions), and (e) escalate unresolved grievances to the Data Protection Board of India once operational.
10. **Children's Data:** Our Platform is not directed to independent booking by minors under 18 years. Any child passenger details entered for travel must be submitted by a parent or lawful guardian; we do not engage in tracking, behavioral monitoring, or targeted advertising directed at children.
11. **Breach Response:** In the event of a personal data or cybersecurity breach, we follow statutory incident response and reporting requirements including **CERT-In 2022 Directions** and applicable DPDP Board / user notification obligations.
12. **Data Protection / Grievance Contact:** Contact `[NEEDS OWNER CONFIRMATION: Grievance Officer / Privacy Contact Name, Email, Phone, Address]`.

---

#### 3. Cancellation Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. How Cancellation Works | 2. Current Platform Cancellation Deductions | 3. Pre-Departure & Past Journey Restrictions | 4. Partial Cancellation Rule | 5. QR Pending & Pay-at-Boarding Cancellations | 6. Bus / Trip Cancellation by Operator

1. **How Cancellation Works:** Signed-in customers may cancel eligible upcoming tickets directly from **My Bookings → Upcoming Journeys → Request Cancellation**, or by contacting Support (`[NEEDS OWNER CONFIRMATION: Support Phone/Email]`) with their PNR Booking Code.
2. **Current Platform Cancellation Deductions:** Under the current Jharkhand Tourist system configuration (`[NEEDS OWNER CONFIRMATION: Confirm keeping flat 10% deduction or switching to hourly slab tiers]`):
   - **Paid Online Bookings (Razorpay / Verified QR UPI):** **90% of the total paid fare is refundable** (a flat **10% cancellation deduction** applies).
   - Coupon discounts are not paid out as cash; the 90% refund is calculated strictly on the net `total_fare` paid after any coupon discount.
3. **Pre-Departure & Past Journey Restrictions:**
   - Online self-cancellation is permitted up to and including the `journey_date` (`YYYY-MM-DD`) scheduled for the trip, provided the booking is not already cancelled.
   - Journeys whose scheduled `journey_date` is strictly in the past cannot be cancelled online; passengers must contact Support for any exceptional dispute or operator-side non-operation claim.
   - `[NEEDS OWNER CONFIRMATION: Specify whether cancellations within X hours before departure time—e.g. 2 hours before bus departure—should be blocked or charged differently, as current code only checks journeyDate >= today.]`
4. **Partial Cancellation Rule:** **Partial cancellation of individual seats within a multi-seat booking is currently NOT supported.** Cancelling a booking releases all seats under that Booking Code (`PNR`). If fewer passengers wish to travel, you must cancel and place a new booking for the required seats (subject to live seat availability and prevailing fare).
5. **QR Pending & Pay-at-Boarding Cancellations:**
   - Bookings created with **Pay at Boarding** (`payment_status = 'pending'`) or pending **QR Payment Verification** (`payment_status = 'pending'`) carry a **₹0 platform refund** upon cancellation since online settlement has not been marked `paid`.
   - If you transferred funds via UPI QR and cancelled before Admin verified your UTR, contact Support with your UTR reference so Finance can verify receipt and process a manual reversal under the Refund Policy.
6. **Bus / Trip Cancellation by Operator:** If a trip is cancelled by Jharkhand Tourist or the operating bus carrier due to mechanical breakdown, permit issue, natural calamity, or operational curtailment, passengers are entitled to a **100% full refund** of the fare paid (or optional alternate trip assistance where accepted by the passenger), without any 10% deduction.

---

#### 4. Refund Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. Refund Eligibility | 2. Refund Calculation & Method | 3. Processing Timelines (Including RBI TAT Norms) | 4. Failed Online Transactions & Duplicate Debits | 5. Pay-at-Boarding & Cash Bookings | 6. Non-Refundable Situations | 7. Tracking Refund Status

1. **Refund Eligibility:** Refunds apply when: (a) an eligible `paid` booking is cancelled under the Cancellation Policy, (b) a scheduled trip is cancelled by the operator/platform, (c) a verified duplicate/excess QR UTR payment occurred, or (d) an online payment account debit failed to confirm a ticket.
2. **Refund Calculation & Method:**
   - For customer-initiated cancellations of `paid` bookings, the Platform immediately marks `payment_status = 'refund_pending'` and calculates the eligible refund (`90% of net paid fare` under current configuration; `100%` for operator-cancelled trips).
   - Refunds are issued back to the **original payment source** (UPI VPA / bank account / card via Razorpay or finance NEFT/IMPS/UPI reversal) rather than cash vouchers, unless you expressly agree to an alternative refund mode.
3. **Processing Timelines (Including RBI TAT Norms):**
   - **Admin/Finance Initiation:** Upon cancellation, Finance reviews `refund_pending` requests and processes the payout within `[NEEDS OWNER CONFIRMATION: e.g., 2–3 working days]`, updating status to `refunded`. (Note: Currently refunds are processed/verified via Finance settlement rather than instant automated gateway payout.)
   - **Bank / Card Settlement:** Once initiated, funds typically credit within **5–7 working days** depending on the issuing bank/UPI/card network.
   - **RBI Failed Transaction TAT (for online debits where booking did not confirm):**
     - **UPI / IMPS:** **T + 1 day** (transaction date + 1 day) per RBI Circular `RBI/2019-20/67`.
     - **Cards / Net Banking:** **T + 5 days**.
     - Beyond mandated RBI TAT limits, regulated banks/Payment Aggregators are subject to RBI's **₹100/day suo motu delay compensation** framework and RBI Online Dispute Resolution (ODR) / Integrated Ombudsman escalation if unresolved after 30 days.
4. **Failed Online Transactions & Duplicate Debits:** If your bank/UPI account is debited during online checkout or QR submission without generating a confirmed ticket, do **not** make repeated blind attempts before checking **My Bookings** or contacting Support with your Order ID / Payment ID / UTR. Verified duplicate or unbooked debits are refunded 100%.
5. **Pay-at-Boarding & Cash Bookings:** For Pay-at-Boarding bookings where no advance online payment was collected, no refund applies. For offline counter `cash` bookings cancelled timely, cash/UPI refund settlement is handled per counter receipt verification `[NEEDS OWNER CONFIRMATION: Specify counter cash refund process]`.
6. **Non-Refundable Situations:** No-shows after bus departure (`No-Show Policy`), bookings cancelled without prior online payment, or fraudulent/tampered UTR claims are ineligible for refund.
7. **Tracking Refund Status:** Signed-in users can view live `Refund Pending` vs. `Refunded` status on each ticket under **My Bookings → Previous & Cancelled**, or raise a support ticket referencing the Booking Code (`JT-...`).

---

#### 5. Payment Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. Supported Currency & Payment Methods | 2. Online Checkout (Razorpay) | 3. Direct Merchant UPI QR + UTR Verification | 4. Pay at Boarding | 5. Offline Counter / Assisted Modes | 6. Coupons & Fare Integrity | 7. Chargebacks & Payment Security

1. **Supported Currency & Payment Methods:** All fares, discounts, and settlements on Jharkhand Tourist are strictly in **Indian Rupees (INR ₹)**. Supported public checkout methods (as configured in Admin Gateway settings) include:
   - **Online Checkout (UPI, Debit/Credit Cards, Net Banking, Wallets)** via Razorpay
   - **Scan & Pay UPI QR with UTR Submission**
   - **Pay at Boarding** (when enabled by Platform settings)
   - **Counter Cash / Assisted Phone / WhatsApp / Email Booking** (when enabled for staff bookings)
   - *(Direct Bank Transfer / Custom Gateway remain disabled unless explicitly enabled by Admin.)*
2. **Online Checkout (Razorpay):** `[NEEDS OWNER CONFIRMATION: Confirm whether Live Razorpay keys are active in production; note that during development/sandbox mode, simulated test checkout signatures are used.]` In live mode, card/UPI authentication (OTP/UPI PIN/3DS) takes place on RBI-compliant Payment Aggregator / NPCI interfaces. Jharkhand Tourist verifies payment signatures and webhook events server-side before confirming seats.
3. **Direct Merchant UPI QR + UTR Verification:**
   - Valid for amounts between **₹100 and ₹50,000** (`[NEEDS OWNER CONFIRMATION: Verify real Merchant UPI VPA; currently seeded as jharkhandtourist@sbi — Jharkhand Tourist Official Merchant]`).
   - Submitting a valid **UTR / UPI Transaction Reference** (minimum 6 alphanumeric characters; duplicate UTRs across active bookings are blocked) places the booking in `Payment Pending` / `Pending Review`.
   - Finance verifies the UTR against bank/merchant settlement records (`Approve` confirms ticket; `Request More Info` lets you resubmit UTR/screenshot under My Bookings; `Reject` cancels the hold).
4. **Pay at Boarding:** Where enabled, allows reserving confirmed seats with `payment_status = 'pending'`. Full fare must be paid in cash or UPI to the authorized conductor/boarding staff **before boarding / departure**. Failure to pay or report on time may result in cancellation/release (`No-Show Policy`).
5. **Offline Counter / Assisted Modes:** Authorized staff creating manual Phone, WhatsApp, Email, or Counter bookings record payment method (`cash`, `upi`, `bank_transfer`) and issue a valid Booking Code (`JT-...`). Always verify your booking status on the Platform or PDF ticket.
6. **Coupons & Fare Integrity:** Fare calculations (`baseFare + seat.fareDelta - couponDiscount`) are enforced server-side. No hidden drip-pricing charges are added at final confirmation. `[NEEDS OWNER CONFIRMATION: Clarify GST applicability & tax invoice format.]`
7. **Chargebacks & Payment Security:** Unjustified chargebacks after completed travel may result in booking suspension and submission of server verification logs, PNR, and manifest proof to the bank/Payment Aggregator. Report unauthorized charges immediately to Support and your bank.

---

#### 6. Booking Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. Searching & Selecting Trips | 2. Seat Locks (10-Minute Hold) | 3. Passenger Details & Gender Seat Rules | 4. Boarding & Dropping Point Selection | 5. Ticket Confirmation & Delivery | 6. Booking Limits & Errors

1. **Searching & Selecting Trips:** Passengers can search trips by Origin, Destination, Journey Date, Bus Type, AC/Sleeper/Seater preference, and Promo Coupons without signing in. Route stop sequences match cities, states, and bus stands.
2. **Seat Locks (10-Minute Hold):** Selecting seats places an exclusive temporary lock for **10 minutes** tied to your session/account so two customers cannot book the same seat simultaneously. Locks automatically release on expiry or manual deselection. Wait until booking confirmation before assuming seats are yours.
3. **Passenger Details & Gender Seat Rules:**
   - You must enter accurate Passenger Full Name, 10-digit Mobile Number, Boarding Point, Dropping Point, and Passenger Gender/Age (where applicable) matching a valid Government Photo ID.
   - Where a seat in a paired/adjacent berth configuration is booked by a **Female** passenger, the Platform helps protect adjacent seat privacy (`Female-safe seating indicators/checks` `[NEEDS OWNER CONFIRMATION: confirm strict enforcement policy for male bookings next to solo female passengers]`).
4. **Boarding & Dropping Point Selection:** Choose your preferred boarding stand and dropping stand from the route's permitted stops at checkout. Arrival/departure times at intermediate stops are estimated based on route offset minutes and highway conditions.
5. **Ticket Confirmation & Delivery:**
   - Confirmed bookings generate a unique PNR (`JT-YYYY-...`), downloadable **PDF Ticket**, and **In-App Notification** visible in **My Bookings**.
   - `[NEEDS OWNER CONFIRMATION: Clarify current notification channels—currently server logs notifications internally (`notifications` table) and does NOT automatically dispatch external carrier SMS/email unless live SMS/Email gateways are connected.]`
6. **Booking Limits & Errors:** Duplicate bookings for already-booked seats are blocked at the database transaction level. If an operator price or schedule error renders fulfillment impossible prior to travel, Support will notify you promptly with a full refund or alternate option.

---

#### 7. Rescheduling Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. Online Rescheduling Availability | 2. How to Change Your Journey Date or Bus | 3. Passenger Name / Contact Corrections | 4. Schedule Changes by Operator

1. **Online Rescheduling Availability:** **Self-service online rescheduling (changing travel date, route, or bus on an existing PNR) is currently NOT supported** on Jharkhand Tourist (`[NEEDS OWNER CONFIRMATION: Confirm if manual support-assisted date change is offered or strictly cancel-and-rebook]`).
2. **How to Change Your Journey Date or Bus:** To travel on a different date, bus, or route:
   - Cancel your existing eligible booking via **My Bookings** (subject to our **Cancellation Policy** and **Refund Policy**).
   - Search for the new preferred trip and place a fresh booking at the prevailing live fare and seat availability.
3. **Passenger Name / Contact Corrections:** Minor typo corrections or boarding-point clarifications before departure may be requested through Support (`[NEEDS OWNER CONFIRMATION: Support Phone/Email]`) at least `[NEEDS OWNER CONFIRMATION: e.g., 4 hours]` before departure; full passenger ticket transfers to an unrelated person are not permitted for security and manifest accuracy.
4. **Schedule Changes by Operator:** When Admin/Operations updates a trip's departure time, journey date, or status, the system preserves your original snapshot and creates an alert notification for confirmed passengers. If a major operator-initiated schedule change makes your journey unviable, you may request a full fee-free cancellation and 100% refund via Support.

---

#### 8. Cookie Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. What Cookies & Browser Storage Are | 2. Strictly What Jharkhand Tourist Actually Uses | 3. Third-Party Scripts & Payments | 4. Managing Browser Storage

1. **What Cookies & Browser Storage Are:** Websites commonly use small HTTP cookies or browser storage (`sessionStorage` and `localStorage`) to keep sessions active, lock selected seats, and remember language preferences.
2. **Strictly What Jharkhand Tourist Actually Uses:** Based on the current live application codebase:
   - **No First-Party Tracking Cookies:** Express backend routes do **not** set tracking, profiling, or advertising cookies.
   - **No Analytics or Ad Pixels:** Google Analytics (`gtag`), Meta Pixel (`fbq`), and third-party ad networks are **NOT** installed.
   - **Essential Browser Storage Used:**
     - `sessionStorage['jt_auth_token']`: Strictly necessary to keep you signed in during your browser tab session. Cleared when you sign out or close the tab.
     - `sessionStorage['jt_guest_session']`: Strictly necessary anonymous session identifier used to maintain your 10-minute seat lock while choosing seats.
     - `localStorage['jt_lang']`: Functional preference storing your chosen Indian language code (e.g., `en`, `hi`, `bn`).
3. **Third-Party Scripts & Payments:** When you actively initiate **Razorpay Online Checkout**, Razorpay's payment script (`checkout.razorpay.com`) loads to process payment and may use its own essential security/fraud-prevention cookies or storage governed by Razorpay's privacy/cookie policies. Static stylesheet loading from Google Fonts does not set first-party platform tracking cookies.
4. **Managing Browser Storage:** Because `sessionStorage` and `localStorage` entries above are strictly necessary for sign-in, seat locking, and selected language display, clearing or blocking browser storage in browser settings will sign you out and reset seat locks/language to English (`en`). If non-essential analytics cookies are ever added in the future, this policy will be updated and explicit non-preticked opt-in consent will be requested beforehand.

---

#### 9. Disclaimer
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

**Table of Contents:** 1. General Information & Route Timings | 2. Amenities, Ratings & Guarantees | 3. Third-Party Links & Payment Gateways | 4. Force Majeure | 5. Preservation of Statutory Consumer Rights

1. **General Information & Route Timings:** Arrival times, intermediate stop offset times, and journey durations displayed on Jharkhand Tourist are good-faith operational estimates. Intercity highway travel across India may face unavoidable delays from traffic congestion, highway toll/check-post checks, road diversions, weather, or state border inspections.
2. **Amenities, Ratings & Guarantees:** Coach photos, bus types (Volvo, AC Sleeper, Seater), and amenities (AC, Charging Point, Wi-Fi, Blanket, CCTV, GPS Tracking) reflect configured coach specifications (`[NEEDS OWNER CONFIRMATION: Clarify whether Jharkhand Tourist owns fleet directly or displays operator-declared amenities]`). Coach star ratings and written reviews represent individual verified-booking passenger opinions. Flags such as *"Primo Bus"* or *"On-Time Guarantee"* are informational service standards and **do not create guaranteed monetary compensation unless explicitly published in a written offer** (`[NEEDS OWNER CONFIRMATION: Confirm exact terms or whether to qualify/remove compensation implication]`).
3. **Third-Party Links & Payment Gateways:** Links to WhatsApp chat (`wa.me`) or Razorpay checkout connect to external platforms subject to their respective service availability and terms.
4. **Force Majeure:** Jharkhand Tourist and associated operators are not liable for schedule disruptions caused by acts of God, floods, landslides, curfews, strikes, bandhs, pandemics, government transport orders, or sudden telecom/bank outages—though affected passengers remain eligible for statutory cancellation/refund remedies where trips cannot operate.
5. **Preservation of Statutory Consumer Rights:** **Nothing in this Disclaimer waives, restricts, or overrides any mandatory statutory right, warranty, or remedy granted to passengers under the Consumer Protection Act, 2019, the Motor Vehicles Act, 1988, or other applicable laws of India.**

---

### B. BUS TRAVEL POLICIES (10–16)

#### 10. Passenger Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Valid Ticket & Government Photo ID:** Every passenger must carry their confirmed PNR / PDF Ticket (digital or printed) and an **original valid Government-issued Photo ID** (Aadhaar Card, PAN Card, Passport, Voter ID, or Driving Licence) during boarding and inspection.
2. **Respectful Conduct & Safety:** Smoking, vaping, consuming alcohol or illegal narcotics, littering, spitting, loud audio disturbances, or harassing co-passengers and crew are strictly prohibited inside coaches and at boarding terminals.
3. **Prohibited & Dangerous Goods:** Explosives, fireworks, flammable fuels/gas cylinders, corrosive chemicals, unlicensed weapons, illegal substances, and foul-smelling perishable cargo are banned.
4. **Seat Discipline & Senior/Differently-Abled Assistance:** Occupy only the seat/berth numbers shown on your confirmed ticket. Inform crew or Support in advance if a senior citizen or differently-abled passenger needs lower-deck/front-row seating so suitable seats can be selected at booking.
5. **Refusal of Carriage:** Crew may deny boarding or deboard a passenger posing an immediate safety threat, carrying prohibited hazardous items, appearing severely intoxicated, or traveling without a valid ticket/ID, with incident documentation.

---

#### 11. Child Travel Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Booking Requirement for Minors:** Persons under **18 years of age** may not independently form accounts or travel-booking contracts; bookings must be made by a parent or lawful guardian (aligned with Indian Contract Act, 1872 and DPDP Act Sec 9 principles).
2. **Age Threshold & Seat Rules:** `[NEEDS OWNER CONFIRMATION: Confirm exact free-lap-travel age cutoff vs. full-seat requirement, e.g., Children under 5 years traveling on a guardian's lap vs. aged 5+ requiring a paid separate seat.]` Currently, the Platform booking engine charges a uniform per-seat fare for every selected seat regardless of passenger age—there is no automatic half-ticket discount module.
3. **Unaccompanied Minors:** Children below `[NEEDS OWNER CONFIRMATION: e.g., 12 or 16 years]` are **not permitted** to travel unaccompanied on overnight or long-distance intercity coaches. Older minors traveling alone must carry guardian contact details and school/government ID.
4. **Upper Berth Safety:** For safety on sleeper coaches, young children must not be left unattended on upper berths without safety rail/guardian supervision.

---

#### 12. Boarding & Dropping Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Reporting Time:** Passengers must arrive at their selected **Boarding Point** at least `[NEEDS OWNER CONFIRMATION: e.g., 20–30 minutes]` prior to the scheduled departure time listed on the ticket.
2. **Fixed Scheduled Stops Only:** Coaches board and drop passengers strictly at the authorized stands/stops displayed during booking. Mid-highway unscheduled stops requested ad hoc cannot be guaranteed for passenger safety and traffic compliance.
3. **Driver & Bus Contact Privacy:** For crew safety and anti-spam compliance, driver phone numbers remain masked on search results until a booking is confirmed (`hideDriverUntilBooked` configuration); once booked, the assigned bus/contact helpline appears on your ticket.
4. **Late Arrival & Alternate Boarding:** Buses operate on tight intercity schedules and cannot wait beyond scheduled departure for late passengers. If delayed due to traffic, immediately call the bus contact helpline on your ticket to check if boarding at a subsequent scheduled en-route stop is feasible before departure.
5. **Safe Dropping:** Passengers must check all personal belongings before alighting at their selected Dropping Point and follow crew guidance at terminal bays.

---

#### 13. Luggage Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Standard Passenger Allowance:** Each confirmed ticketed passenger may carry `[NEEDS OWNER CONFIRMATION: e.g., 1 cabin bag up to 7 kg + 1 check-in bag/suitcase up to 15–20 kg (total ~22 kg)]` subject to under-floor luggage boot capacity.
2. **Extra / Oversized Luggage:** Excess luggage, commercial cargo, bicycles, or bulky boxes are subject to boot space availability and operator excess-baggage rules (`[NEEDS OWNER CONFIRMATION: clarify whether extra baggage charges apply offline at boarding]`). Unaccompanied commercial parcels are not permitted.
3. **Valuables & Electronics:** Cash, jewelry, laptops, mobile phones, passports, medicines, and fragile documents must be kept with you in hand luggage at your seat—**never inside the lower luggage boot**.
4. **Liability for Lost/Damaged Items:** Crew take reasonable care when loading tagged luggage; however, passengers should label bags clearly and retain luggage tags where issued. Statutory carrier obligations apply, and lost-and-found inquiries can be filed immediately via Support with PNR and bag description.
5. **Pets & Live Animals:** `[NEEDS OWNER CONFIRMATION: Specify whether pets are strictly prohibited on AC/sleeper coaches except certified assistance/guide animals if permitted.]`

---

#### 14. No-Show Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **What Constitutes a No-Show:** Failure to report at the chosen Boarding Point before the bus departs—without cancelling online prior to eligibility cutoffs—counts as a **No-Show**.
2. **Refund Impact:**
   - **Prepaid Bookings:** No refund is payable for missed buses / No-Shows once the coach has departed on schedule.
   - **Pay at Boarding Bookings:** Failure to arrive or pay `[NEEDS OWNER CONFIRMATION: e.g., 15 minutes]` before departure entitles the crew/counter to cancel the unpaid reservation and reallocate the seat to standby passengers.
3. **Operator-Caused Missed Boarding:** If you missed the bus solely because the boarding stand was changed without prior notice or the coach departed earlier than the scheduled ticket time, report immediately to Support with timestamped evidence for full investigation and 100% refund review.

---

#### 15. Women Safety Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Adjacent Seat Gender Safeguard:** Our Platform records optional passenger gender (`Male` / `Female` / `Other`) and displays occupied seat gender metadata (`bookedSeatGenders`) during seat selection to prevent isolating solo female travelers unexpectedly (`[NEEDS OWNER CONFIRMATION: confirm strict platform rule restricting adjacent berth next to a solo female booking]`).
2. **Verified Crew & Vehicle Standards:** Drivers and conductors assigned to scheduled coaches must hold valid commercial driving licences/badges (`Motor Vehicles Act, 1988`), and buses must maintain functional interior lighting and emergency exits (`[NEEDS OWNER CONFIRMATION: specify CCTV / GPS availability per coach accurately—do not claim all buses have live CCTV/GPS unless 100% true]`).
3. **Safe Boarding & En-Route Support:** Buses pick up and drop passengers at well-lit public stands or agreed scheduled points. Female passengers facing any discomfort, harassment, or unsafe crew behavior can contact our emergency helpline (`[NEEDS OWNER CONFIRMATION: Verified Helpline Phone + Hours]`), **Women Helpline `181`**, or **National Emergency `112`**.
4. **Zero-Tolerance Enforcement:** Any verified complaint of harassment or misconduct against crew or co-passengers triggers immediate investigation, permanent ban/suspension of offending accounts/staff, and full cooperation with police authorities.

---

#### 16. Bus Operator Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Applicability:** Applies to Jharkhand Tourist's own fleet operations and any third-party/partner Bus Operators listed via `buses.operator_name` (`[NEEDS OWNER CONFIRMATION: confirm own-fleet vs. multi-operator marketplace status]`).
2. **Mandatory Motor Vehicles Act, 1988 & Permit Compliance:** Every listed coach must continuously maintain valid:
   - **Vehicle Registration Certificate (RC)** (registered commercial passenger vehicle, e.g., `JH-01-...`)
   - **Stage Carriage / Contract Carriage / All India Tourist Permit** (under *Motor Vehicles Act, 1988* & *All India Tourist Vehicles (Permit) Rules, 2023*)
   - **Certificate of Fitness**, **Valid Motor / Third-Party & Passenger Insurance**, and **PUC Certificate**
   - **Licensed & Verified Drivers** complying with duty-hour limits and sobriety rules.
   - *(Note: Currently Admin verifies operator records offline; document upload/expiry tracking is recommended before onboarding third-party operators.)*
3. **Fare, Amenity & Schedule Honesty:** Declared bus type (AC/Non-AC, Sleeper/Seater), seat layout (`2+1`/`2+2`), amenities, and fares must match actual service delivered. Hidden surcharges or unauthorized boarding demands on prepaid tickets are prohibited under the Consumer Protection Act, 2019.
4. **Cancellations, Breakdowns & Consumer Disputes:** Operators must notify schedule disruptions immediately so passengers receive system alerts, arrange timely backup transport in case of breakdowns, and settle 100% refunds for operator-cancelled trips.

---

### C. CUSTOMER & PROMOTIONAL POLICIES (17–19)

#### 17. Coupon & Offers Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Eligibility & Types:** Promotional codes (e.g., seeded offers like `YATRA10` — 10% up to ₹300 on fares ₹500+; `JHARKHAND150` — flat ₹150 off on fares ₹1,200+) may carry conditions managed live in Admin Coupons: **minimum fare (`minFare`)**, **maximum discount cap (`maxDiscount`)**, **start/expiry dates**, **usage limits (`usageLimit`)**, and optional **route-specific or bus-specific restrictions**.
2. **Application Rules:** Only **one coupon code** can be applied per booking. Coupons must be applied *before* checkout payment—retroactive discounts cannot be claimed after payment. Discounts are validated server-side upon order creation and booking confirmation.
3. **Cancellation of Coupon-Applied Bookings:** Coupons have no independent cash value. If a coupon-discounted booking is cancelled, the 90% refund (or 100% for operator cancellation) is computed strictly on the **actual net amount paid (`total_fare`)**, not the pre-discount original fare. Coupon discount usage is forfeited upon customer cancellation (`[NEEDS OWNER CONFIRMATION: confirm coupon reuse policy]`).
4. **Misuse & Honest Display:** Offers are displayed honestly without deceptive countdown timers or fake scarcity. Bulk abuse or automated coupon farming may result in order invalidation.

---

#### 18. Customer Support Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Official Support Channels:**
   - **In-App Support Portal:** Support inquiry & ticket submission form (assigns trackable Ticket ID in database).
   - **Phone Helpline:** `[NEEDS OWNER CONFIRMATION: Official Phone Number; seeded as +91 98765 43210]`
   - **WhatsApp Assistance:** `[NEEDS OWNER CONFIRMATION: Official WhatsApp Number; seeded as +91 98765 43210]`
   - **Email:** `[NEEDS OWNER CONFIRMATION: Official Email; seeded as bookings@jharkhandtourist.in]`
2. **Verified Operating Hours:** `[NEEDS OWNER CONFIRMATION: Resolve existing contradiction between 24/7 UI labels and 06:00 AM – 11:30 PM IST CMS text!]`
3. **Scope & Response Targets:** Support assists with booking inquiries, UTR payment verification follow-ups, schedule alerts, ticket re-downloads, boarding point queries, and cancellation/refund tracking. Standard response target: `[NEEDS OWNER CONFIRMATION: e.g., within 2 hours during support hours; statutory grievance acknowledgment within 48 hours]`.
4. **Zero-Abuse Notice:** Support staff treat passengers respectfully and expect mutual courtesy; abusive threats may result in call termination and written-only support.

---

#### 19. Grievance Redressal Policy
**Effective Date:** `[NEEDS OWNER CONFIRMATION]` | **Last Updated:** `November 2026` | **Version:** `1.0`

1. **Statutory Compliance Basis:** Published pursuant to the **Consumer Protection (E-Commerce) Rules, 2020**, **Information Technology Act, 2000 & Rules**, and **Digital Personal Data Protection Act, 2023**.
2. **Level 1 — Customer Support Desk:** First report booking/payment/journey issues via Support Ticket, `[NEEDS OWNER CONFIRMATION: Support Email]`, or `[NEEDS OWNER CONFIRMATION: Support Phone]` quoting your PNR Booking Code (`JT-...`).
3. **Level 2 — Designated Grievance Officer:** If unresolved or for formal legal/privacy/consumer complaints, contact:
   - **Name:** `[NEEDS OWNER CONFIRMATION: Full Name of Grievance Officer]`
   - **Designation:** `[NEEDS OWNER CONFIRMATION: e.g., Grievance Redressal & Compliance Officer]`
   - **Email:** `[NEEDS OWNER CONFIRMATION: Dedicated Grievance Email, e.g., grievance@...]`
   - **Phone:** `[NEEDS OWNER CONFIRMATION: Dedicated Phone Number]`
   - **Working Hours:** `[NEEDS OWNER CONFIRMATION: e.g., Mon–Sat, 10:00 AM – 06:00 PM IST]`
   - **Postal Address:** `[NEEDS OWNER CONFIRMATION: Verified Office Address]`
4. **Mandatory Statutory Timelines:**
   - **Acknowledgment:** Within **48 hours** of receiving the grievance, issuing a unique complaint reference.
   - **Final Redressal / Resolution:** Within **1 month (30 days)** from receipt of the complaint.
5. **External Statutory Remedies:** Nothing in this policy limits your right to approach the **National Consumer Helpline (1915)**, appropriate **District/State/National Consumer Disputes Redressal Commissions** under the Consumer Protection Act, 2019, the **RBI Integrated Ombudsman** (for unresolved digital payment disputes after 30 days), or the **Data Protection Board of India** (upon full enforcement of DPDP rules).

---

### D. WEBSITE INFORMATION PAGES (20–22)

#### 20. About Us
**Last Updated:** `November 2026`

- **Who We Are:** **Jharkhand Tourist** (`[NEEDS OWNER CONFIRMATION: Legal Entity Name & Year Founded]`) is an intercity bus booking and travel platform connecting Jharkhand and Bihar hubs (including Ranchi, Jamshedpur, Dhanbad, Bokaro, Hazaribagh, and Patna) with major corridors across India such as Kolkata, Ahmedabad, Surat, Vadodara, Rajkot, Bengaluru, Hyderabad, Nagpur, Jaipur, and Udaipur.
- **How Booking Works:** Browse live routes, inspect deck-separated Sleeper (`2+1` / `2+2`), Seater, and Combined coach layouts, compare clear INR pricing with zero hidden fees, lock seats for 10 minutes, and pay via Online Checkout, Merchant UPI QR, or Pay at Boarding (where enabled), or book with assistance via Phone/WhatsApp/Email.
- **Multilingual Access:** Accessible in 13 Indian languages (English, हिन्दी, বাংলা, ગુજરાતી, தமிழ், తెలుగు, ಕನ್ನಡ, മലയാളം, मराठी, ਪੰਜਾਬੀ, ଓଡ଼ିଆ, অসমীয়া, कोंकणी).
- **Important Role Clarity:** `[NEEDS OWNER CONFIRMATION: Accurately describe whether Jharkhand Tourist runs its own fleet, aggregates partner buses, or both, plus verified safety/quality practices without unverified claims.]`

---

#### 21. Contact Us
**Last Updated:** `November 2026`

- **Legal & Trade Name:** `[NEEDS OWNER CONFIRMATION: Legal Entity Name]` (Brand: **Jharkhand Tourist**)
- **Registered / Head Office:** `[NEEDS OWNER CONFIRMATION: Verify whether Khadgarha Bus Terminal, Kantatoli, Ranchi, Jharkhand 834001 is official]`
- **Customer Support Phone:** `[NEEDS OWNER CONFIRMATION: Currently seeded +91 98765 43210]`
- **Official WhatsApp Booking & Help:** `[NEEDS OWNER CONFIRMATION: Currently seeded 919876543210]`
- **Official Email:** `[NEEDS OWNER CONFIRMATION: Currently seeded bookings@jharkhandtourist.in]`
- **Support Hours:** `[NEEDS OWNER CONFIRMATION: Resolve 24/7 vs. 06:00 AM – 11:30 PM IST]`
- **Grievance Officer:** `[NEEDS OWNER CONFIRMATION: Name, Email, Phone, Working Hours]` (48-hour acknowledgment / 1-month statutory redressal)
- **Quick Inquiry Form:** Direct link to our interactive Support Inquiry Desk.

---

#### 22. Frequently Asked Questions (FAQ)
**Last Updated:** `November 2026`

Expanded to cover all 10+ practical Indian passenger scenarios truthfully:
1. **Do I need an account to check buses and seat availability?** No—browsing routes, fares, and live seat maps is open without login; sign in via Mobile OTP or Google only when confirming a reservation.
2. **How long are my selected seats held?** Seats are temporarily locked for **10 minutes** once selected so you can complete passenger details and payment.
3. **What payment methods are accepted?** Razorpay Online Checkout (UPI, Cards, Net Banking, Wallets), Direct Merchant UPI QR with UTR entry, and Pay at Boarding (where enabled). `[NEEDS OWNER CONFIRMATION: note live vs. sandbox status upon launch]`
4. **I paid via UPI QR—why is my ticket "Payment Pending"?** Manual QR transfers require a valid UTR reference and Finance review in Admin before switching to `Confirmed`.
5. **Can I cancel my ticket online and what refund will I receive?** Yes, upcoming bookings can be cancelled under **My Bookings**; paid online bookings currently receive a **90% refund (10% deduction)** back to source (`[NEEDS OWNER CONFIRMATION: confirm policy rules]`). Operator-cancelled trips receive a 100% refund.
6. **Can I cancel just one seat out of multiple booked seats?** Currently partial seat cancellation is **not** supported; cancelling releases all seats in the booking.
7. **Can I reschedule or change my journey date online?** Online rescheduling is **not** currently supported. Cancel your eligible ticket and book the new trip separately.
8. **My bank account was debited but no ticket appeared—what should I do?** Do not pay again immediately. Check **My Bookings** first, or contact Support with your Order/Payment ID or UTR. Unconfirmed failed online debits follow RBI TAT reversal timelines (**T+1 day** for UPI/IMPS, **T+5 days** for Cards/Net Banking).
9. **Are there any hidden charges at checkout?** No. Total fare equals seat fares minus applied valid coupon discounts (`[NEEDS OWNER CONFIRMATION: GST inclusion note]`).
10. **What ID & reporting time are required to board?** Carry your PNR/PDF ticket and original Government Photo ID, and arrive `[NEEDS OWNER CONFIRMATION: e.g., 20–30 minutes]` before departure.
11. **How is women passenger safety supported?** Solo female seat occupancy is indicated on the seat map to protect adjacent berth privacy, and emergency escalation channels are available in our Women Safety Policy.
12. **How do I escalate an unresolved complaint?** Write to our **Grievance Officer** (`[NEEDS OWNER CONFIRMATION: Email]`)—acknowledged within **48 hours** and resolved within **1 month**.

---

## PART 5 — PROPOSED MINIMAL CODE IMPLEMENTATION PLAN (PENDING OWNER APPROVAL)

Once you provide your confirmations above, we propose implementing the following **strictly additive, non-destructive** changes:

1. **22 Public Policy & Info Views + Navigation (`src/App.tsx`, `src/components/LegalPagesView.tsx`):**
   - Clean, mobile-first reading layout (16px+ readable body typography, zero horizontal overflow, sticky/collapsible Table of Contents on long policies, `Effective Date` + `Last Updated` + `Version` badges, cross-links between related policies, accessible without login).
   - Organized Footer links covering all 22 pages cleanly across Legal, Travel Policies, Customer Care, and Company Info columns.
   - Update SEO titles/meta descriptions dynamically per opened legal page (`document.title`, `<meta name="description">`) and accurate `Organization` / `FAQPage` JSON-LD only where verified.
2. **Checkout Pre-Payment Disclosure & Affirmative Consent (`BusDetailModal.tsx`, `AuthModal.tsx`, `server.ts`, `server/db.ts`):**
   - Add a clear **Pre-Payment Fare & Cancellation Summary box** right above the confirm/pay button (showing total INR fare, 90% cancellation rule / no partial cancel / no online rescheduling notice).
   - Add a **non-preticked affirmative consent checkbox** linking directly to Terms, Privacy, Cancellation, and Refund policies (separately optional from any future marketing opt-in—no forced consent!).
   - Record accepted `policy_version`, `accepted_at`, `user_id`/`phone`, and `booking_id` in a new SQLite `policy_acceptances` table.
   - Fix inaccurate UI strings (e.g., update `"SMS & Email confirmation sent."` unless live carrier gateways are configured; align support hours with your confirmed schedule).
3. **Minimal Upgrade to Existing Admin Website CMS (`AdminWebsiteStaffSection.tsx`, `server.ts`, `server/db.ts`):**
   - Add a `legal_documents` + `legal_document_versions` SQLite backing store seamlessly integrated into the existing **Website CMS** tab (`cms` permission module restricted strictly to authorized admin roles: `super_admin`, `admin`, `manager` with `cms` permission).
   - Support all **22 documents** with: **Draft / Published / Unpublished** status, **Live Preview modal**, **Effective Date** & **Last Updated Date**, automatic **Version History** with **Editor Name/Role/Timestamp** and change note, **One-Click Restore** to any prior version, plus Grievance Officer & Legal Entity fields in Brand/Site Settings.
   - Preserve 100% of existing homepage CMS, SEO, bookings, seat maps, Razorpay, QR/UTR, coupons, and staff workflows.
