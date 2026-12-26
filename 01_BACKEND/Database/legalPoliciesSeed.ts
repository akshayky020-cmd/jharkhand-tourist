import type { LegalDocCategory, LegalDocSlug } from '../Types/domain.ts';

export interface SeedLegalPolicy {
  slug: LegalDocSlug;
  title: string;
  category: LegalDocCategory;
  summary: string;
  effectiveDate: string;
  lastUpdated: string;
  seoTitle: string;
  seoDescription: string;
  content: string;
}

export const SEED_LEGAL_POLICIES: SeedLegalPolicy[] = [
  {
    slug: 'terms',
    title: 'Terms & Conditions',
    category: 'legal',
    summary:
      'Governs platform usage, seat locking, bookings, payments, cancellations, passenger conduct, and statutory rights under Indian law.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Terms & Conditions – Jharkhand Tourist',
    seoDescription:
      'Read the official Terms & Conditions for booking intercity bus tickets across India on Jharkhand Tourist.',
    content: `## 1. Platform Identity & Legal Scope
This website and booking portal ("Platform") are operated by **Jharkhand Tourist** (**[Owner Confirmation Required: Registered Legal Entity Name, Constitution, CIN/LLPIN/Registration No., GSTIN]**), with its office at **{{officeAddress}}** (*[Owner Confirmation Required: Verify official registered address]*).

*[Owner Confirmation Required: Confirm whether Jharkhand Tourist operates only its own bus fleet, acts as an online ticketing intermediary/marketplace for third-party bus operators, or operates a hybrid model.]*

## 2. Acceptance & Eligibility
By searching routes, locking seats, creating an account, or confirming a booking, you agree to these Terms & Conditions and all linked policies (Privacy Policy, Cancellation Policy, Refund Policy, Payment Policy, Booking Policy, Rescheduling Policy, Cookie Policy, and Passenger Travel Policies).

Under the **Indian Contract Act, 1872**, you must be at least **18 years of age** and legally competent to enter into a binding contract. Bookings for minors below 18 years must be completed by a parent or legal guardian.

## 3. Guest Browsing & Account Responsibility
- You may browse bus schedules, coach photos, boarding/dropping points, and live seat maps without registering.
- Seat confirmation requires authentication via Mobile OTP, configured Google Sign-In, or registered account login.
- You are responsible for maintaining the confidentiality of your account and providing accurate passenger details (full name, 10-digit mobile number, age, gender, and optional email).

## 4. Seat Selection, Temporary Holds & Pricing
- All fares are listed and payable strictly in **Indian Rupees (INR ₹)**.
- Selecting seats creates a temporary exclusive **10-minute server seat lock** tied to your session/account; unselected or unbooked holds expire automatically.
- Total payable fare equals the sum of selected seat fares (base fare plus any deck/berth fare difference) minus verified promotional coupon discounts.
- *[Owner Confirmation Required: Clarify whether displayed fares are GST-inclusive and whether any convenience fee or tax invoice breakdown is applicable.]*

## 5. Booking Confirmation & Payment Modes
- **Online Checkout (Razorpay):** Bookings confirm upon cryptographic server-side payment verification. *(Note: During test/sandbox configuration prior to live merchant activation, simulated test payments apply.)*
- **Direct Merchant UPI QR + UTR Verification:** Submitting a valid 6+ character UTR reference places the reservation in **Payment Pending** status until Finance verifies and approves the settlement.
- **Pay at Boarding (Where Enabled):** Seats are confirmed against \`payment_status = 'pending'\` and must be settled directly with the authorized conductor/boarding staff prior to departure.
- **Assisted Bookings (Phone / WhatsApp / Email / Counter):** Manual bookings recorded by authorized staff generate valid Booking Codes (\`JT-...\`) on the Platform.

## 6. Cancellations, Refunds & No-Show
- All cancellations, deductions, and refunds are governed strictly by our **Cancellation Policy**, **Refund Policy**, **Rescheduling Policy**, and **No-Show Policy**.
- Currently, **partial seat cancellation** (cancelling only some seats in a multi-seat PNR) and **self-service online rescheduling** are **not supported**.

## 7. Passenger Conduct & Boarding Compliance
Passengers must arrive early at their chosen boarding stand with their digital/PDF ticket and original Government Photo ID, occupy only booked seats, and follow crew safety instructions.

## 8. Preservation of Statutory Consumer Rights
Nothing in these Terms removes, waives, or limits any mandatory right, guarantee, or remedy available to passengers under the **Consumer Protection Act, 2019**, **Consumer Protection (E-Commerce) Rules, 2020**, the **Motor Vehicles Act, 1988**, or any other law in force in India.

## 9. Prohibited Activities & Intellectual Property
All Jharkhand Tourist software, UI designs, coach data, and trademarks remain the property of Jharkhand Tourist or licensors. Automated scraping, duplicate/fake UTR submissions, fraudulent chargebacks, or intentional seat-blocking abuse are strictly prohibited and may result in account suspension and legal action.

## 10. Governing Law, Grievance Redressal & Jurisdiction
Complaints may first be raised via our Support Desk or Grievance Officer (**48-hour acknowledgment** and **1-month statutory redressal**). These Terms are governed by the laws of India. Subject to statutory consumer commission jurisdiction across India under the Consumer Protection Act, 2019, courts at **[Owner Confirmation Required: Jurisdiction City/State, e.g., Ranchi, Jharkhand]** shall have jurisdiction.`,
  },
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    category: 'legal',
    summary:
      'Explains what personal data we collect, why we collect it, security safeguards, retention, and passenger rights under IT Act 2000 & DPDP Act 2023.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Privacy Policy – Jharkhand Tourist',
    seoDescription:
      'Learn how Jharkhand Tourist protects passenger personal data under Indian IT Rules and the DPDP Act 2023.',
    content: `## 1. Scope & Indian Regulatory Compliance
This Privacy Policy describes how **Jharkhand Tourist** (**[Owner Confirmation Required: Registered Legal Entity Name]**) collects, processes, stores, shares, and protects personal data in accordance with:
- **Information Technology Act, 2000** (including Section 43A & 72A) and the **IT (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011** currently in force;
- **CERT-In Cybersecurity Directions, 2022** (6-hour cyber incident reporting and system log retention); and
- **Digital Personal Data Protection (DPDP) Act, 2023 & DPDP Rules, 2025** (notified November 2025 with phased compliance milestones extending through November 2026 and May 2027).

## 2. Personal Data We Collect
- **Account & Profile Details:** Full name, mobile number, optional email address, preferred UI language, and login method (\`otp\`, \`google\`, or \`password\`).
- **Booking & Manifest Records:** Passenger name, phone, email, age, gender (including adjacent female-safety berth indicators), boarding/dropping stands, seat numbers, PNR code, coupon code, and affirmative policy consent timestamp/version records.
- **Payment Verification Records:** Selected payment mode, transaction amount, Razorpay order/payment references, or customer-submitted UPI UTR reference and optional payment proof image. **We never store debit/credit card numbers, CVV, or UPI PINs.**
- **Support, Reviews & Security Logs:** Support tickets, submitted coach ratings/comments, server login history (identifier, role, status, IP address, user agent), and staff audit trails.

## 3. Purpose of Processing
We collect and process data strictly to:
- Process seat locks, issue PNR/PDF tickets, and coordinate boarding/dropping stops;
- Verify online payments or manual QR UTR submissions and prevent duplicate UTR fraud;
- Deliver booking/cancellation/schedule notifications and resolve customer support or grievance tickets;
- Comply with statutory taxation, financial accounting, transport manifest, and audit laws.

## 4. Consent & Right to Withdraw
- Affirmative consent (via **non-preticked** checkboxes) is collected at booking checkout and account registration.
- You may withdraw optional consent or request personal data erasure/correction by emailing **{{grievanceOfficerEmail}}** or **{{supportEmail}}** (or using the **Data / Privacy Request** option in your Account). Note that withdrawing mandatory manifest data prior to travel prevents ticket fulfillment, and certain transaction records must be retained for statutory tax/audit periods.

## 5. Who We Share Data With
- **Bus Crew / Assigned Operators:** Necessary passenger manifest details (name, seat number, boarding point, contact) shared only for journey fulfillment. Driver contact numbers are masked publicly until booking confirmation where enabled.
- **Payment Processors:** Razorpay when live online checkout is selected.
- **Legal / Regulatory Authorities:** When strictly required under lawful court order, police investigation, or statutory direction.
- **We never sell, rent, or trade passenger personal data to third-party advertisers.**

## 6. Data Security Safeguards
- Passwords are hashed using \`bcrypt\` (legacy \`scrypt\` hashes are upgraded to bcrypt after a successful login); session tokens are HMAC-SHA256 signed.
- Strict Role-Based Access Control (RBAC) restricts Admin, Booking, Payment, Support, and CMS panels.
- File uploads (QR screenshots, coach photos) undergo MIME/size/path validation.
- *Truthfulness Note:* We do not claim third-party security certifications (such as ISO 27001 or PCI-DSS Level 1 badges) unless formally audited and verified by the business owner.

## 7. Data Retention & Erasure
- Ephemeral guest seat locks expire automatically after **10 minutes**; OTP verification codes expire rapidly.
- Booking, payment, and consent records are retained for **[Owner Confirmation Required: Retention period, e.g., 8 years per Indian tax/financial recordkeeping norms]**.

## 8. Children's Personal Data
Accounts and bookings may only be created by adults (18+). Child passenger names/ages entered during family bookings must be submitted by a parent or lawful guardian (per DPDP Act Section 9). We do not track or target advertising at children.

## 9. Your Rights & Grievance Contact
You have the right to access your personal data summary, correct inaccuracies (directly via **My Bookings → Personal Details**), request erasure where lawful, nominate a representative under Indian law, and escalate grievances to our Grievance Officer (**48h acknowledgment / 1-month redressal**) or the Data Protection Board of India once operational.`,
  },
  {
    slug: 'cancellation',
    title: 'Cancellation Policy',
    category: 'legal',
    summary:
      'Details eligible cancellation windows, the current 10% platform cancellation deduction (90% refund), partial cancellation rules, and operator cancellations.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Cancellation Policy – Jharkhand Tourist',
    seoDescription:
      'Review Jharkhand Tourist bus ticket cancellation rules, 90% refund deductions, and operator cancellation terms.',
    content: `## 1. How to Cancel a Confirmed Booking
Signed-in passengers can cancel eligible upcoming bookings directly under **My Bookings → Upcoming Journeys → Request Cancellation**, or by contacting Support (**{{supportPhone}}** / **{{supportEmail}}**) with their Booking Code (\`JT-...\`).

## 2. Current Platform Cancellation Rules
Under the current Jharkhand Tourist system configuration (*[Owner Confirmation Required: Confirm keeping flat 10% deduction or adopting time-slab cancellation tiers]*):
- **Paid Online Bookings (Razorpay / Approved QR UPI):** Qualifying cancellations receive a **90% refund** of the net fare paid (a flat **10% cancellation deduction** applies).
- **Coupon-Applied Bookings:** The 90% refund is calculated strictly on the **net \`total_fare\` actually paid** after coupon discount—promotional discounts are non-cash and non-refundable.

## 3. Cancellation Time Window & Past Journeys
- Online self-cancellation is available up to and including the scheduled **\`journey_date\` (\`YYYY-MM-DD\`)**. *(Note: The current booking engine validates journey date rather than exact departure clock time.)*
- Once the scheduled \`journey_date\` has passed, online self-cancellation is blocked; exceptional disputes (e.g., bus non-arrival) must be raised with Support for manual review.
- *[Owner Confirmation Required: Confirm whether online cancellation cut-off X hours prior to departure time (e.g., 2 hours before bus departure) will be enforced.]*

## 4. Partial Seat Cancellation Not Supported
**Partial cancellation of individual seats within a multi-seat booking is currently NOT supported.** Cancelling a Booking Code cancels **all seats** reserved under that ticket. If fewer passengers plan to travel, cancel the existing booking and book the required seats separately based on live availability and fare.

## 5. Pending QR & Pay-at-Boarding Cancellations
- Bookings with **Pay at Boarding** (\`payment_status = 'pending'\`) or unverified **QR Pending Review** have a **₹0 automated refund** recorded on cancellation because online settlement has not been marked \`paid\`.
- If you already transferred money via UPI QR and cancelled before Finance verified your UTR, contact Support immediately with your 12-digit UTR reference so Finance can verify receipt and initiate a manual reversal.

## 6. Operator-Initiated Trip Cancellation
If Jharkhand Tourist or the assigned bus operator cancels a scheduled departure due to mechanical failure, permit disruption, weather, or operational reasons, affected passengers are entitled to a **100% full refund** of the fare paid with **zero cancellation fee**, or an alternate coach arrangement if voluntarily accepted by the passenger.`,
  },
  {
    slug: 'refund',
    title: 'Refund Policy',
    category: 'legal',
    summary:
      'Covers refund calculation, original-source credit method, settlement timelines, RBI failed-transaction TATs (T+1 / T+5), and refund tracking.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Refund Policy – Jharkhand Tourist',
    seoDescription:
      'Read Jharkhand Tourist bus ticket refund timelines, RBI failed transaction turnaround rules, and tracking steps.',
    content: `## 1. When You Qualify for a Refund
Refunds are processed under four clear scenarios:
1. Eligible customer-initiated cancellation of a **Paid** booking (**90% of net paid fare** under current rules);
2. Trip cancellation or non-operation by the bus operator (**100% full refund**);
3. Verified duplicate payment or excess amount paid against a single UTR/order (**100% of excess/duplicate debit**);
4. Online account debit where a technical/gateway timeout failed to confirm a ticket (**100% reversal**).

## 2. Refund Mode & Settlement Process
- Refunds are credited back strictly to the **original payment source** (original UPI ID, bank account, debit/credit card, or wallet) unless you expressly request/consent to an alternate verified bank/UPI transfer.
- Upon online cancellation of a paid booking, the Platform sets \`payment_status = 'refund_pending'\` and computes the exact \`refundAmount\`.
- *Operational Truth Disclosure:* Currently, refund settlement from \`refund_pending\` to \`refunded\` is reviewed and executed by our Finance team (and reconciled via Razorpay/bank transfer where live), rather than instant automated gateway payout at the moment of clicking Cancel.

## 3. Settlement & RBI Failed Transaction Timelines
- **Cancelled Ticket Refunds:** Finance initiates approved refunds within **[Owner Confirmation Required: e.g., 2–3 working days]**, after which banks/cards typically post credit within **5–7 working days**.
- **Failed Online Transactions (Account Debited, Ticket Not Generated):** Governed by the **Reserve Bank of India (RBI) Harmonisation of Turn Around Time (TAT) Circular (\`RBI/2019-20/67\`)**:
  - **UPI / IMPS:** Automatic reversal within **T + 1 day** (where T is transaction date).
  - **Cards (Debit/Credit) & Net Banking:** Reversal within **T + 5 days**.
  - Regulated Payment Aggregators and banks are bound by RBI's **₹100/day suo motu delay compensation** beyond mandated outer TAT limits and **RBI Online Dispute Resolution (ODR)** escalation. Unresolved payment grievances after 30 days may be escalated to the **RBI Integrated Ombudsman Scheme**.

## 4. Pay at Boarding & Offline Cash Bookings
- **Pay at Boarding** bookings where no advance payment was collected involve zero refund.
- For offline counter **Cash** bookings cancelled before departure, cash/UPI refund procedures apply upon counter receipt verification (*[Owner Confirmation Required: Define counter cash refund process]*).

## 5. Non-Refundable Situations
No refund applies for missed buses / No-Shows after coach departure (**No-Show Policy**), cancelled unpaid bookings, or fraudulent/tampered UTR submissions.

## 6. How to Track Your Refund
Open **My Bookings → Previous & Cancelled** to see real-time \`Refund Pending\` vs. \`Refunded\` status and exact INR amount, or contact **{{supportPhone}}** / **{{supportEmail}}** with your Booking Code (\`JT-...\`).`,
  },
  {
    slug: 'payment',
    title: 'Payment Policy',
    category: 'legal',
    summary:
      'Explains accepted INR payment methods (Razorpay, UPI QR + UTR verification, Pay at Boarding), sandbox vs. live notices, pricing transparency, and chargebacks.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Payment Policy – Jharkhand Tourist',
    seoDescription:
      'Understand Razorpay online checkout, direct UPI QR UTR verification, and Pay at Boarding rules on Jharkhand Tourist.',
    content: `## 1. Currency & Official Payment Channels
All ticket prices, discounts, and refunds on Jharkhand Tourist are processed exclusively in **Indian Rupees (INR ₹)**. Payment methods active on checkout depend on live Admin Gateway configuration:
- **Online Checkout (Razorpay):** Supports UPI apps (GPay, PhonePe, Paytm, BHIM), Debit/Credit Cards, Net Banking, and Wallets.
- **Direct Merchant UPI QR + UTR Verification:** Scan our Merchant QR or copy UPI VPA and submit your transaction reference.
- **Pay at Boarding (Where Enabled):** Reserve seats now and pay cash/UPI directly at boarding before departure.
- **Staff-Assisted Bookings:** Authorized counter/phone/WhatsApp/email bookings recorded by Admin staff.

## 2. Razorpay Online Checkout (Live vs. Sandbox Notice)
- In production with live merchant credentials configured, card/UPI authentication takes place securely over Razorpay's RBI-regulated Payment Aggregator infrastructure, with server-side HMAC signature and webhook verification before confirming seats.
- *[Owner Confirmation Required: Confirm live Razorpay KYC/production activation before public launch; prior to live key configuration, the portal operates in Local Sandbox Test Mode without charging real funds.]*

## 3. Merchant UPI QR & UTR Verification Rules
- Available for bookings between **₹100 and ₹50,000** (*[Owner Confirmation Required: Verify official Merchant UPI VPA; seeded demo VPA is jharkhandtourist@sbi]*).
- You must enter a valid **6+ character (typically 12-digit) UTR / Transaction Reference Number** (and screenshot proof if configured). Duplicate UTRs across active bookings are automatically rejected.
- Bookings stay in **Payment Pending / Pending Review** until Finance manually verifies receipt:
  - **Approved:** Status moves to \`Confirmed\` & \`Paid\`.
  - **More Info Requested:** You may resubmit a corrected UTR/screenshot under **My Bookings**.
  - **Rejected:** Reservation cancels and seats release back to inventory.

## 4. Pay at Boarding Terms
Where enabled, **Pay at Boarding** confirms seat allocation with \`payment_status = 'pending'\`. You must pay the exact ticket fare to the authorized coach conductor/boarding desk prior to boarding. Unpaid reservations may be cancelled prior to departure.

## 5. Transparent Pricing & Tax Status
- Total fare displayed before clicking Pay equals seat fares minus valid coupon discounts—**zero drip-pricing or surprise convenience charges** are added at the final screen.
- *[Owner Confirmation Required: Confirm GST registration status (CGST/SGST u/s 9(5) or direct carrier) and whether GST-inclusive fares or itemized GST tax invoices are issued.]*

## 6. Chargebacks & Payment Security
Never share OTPs, UPI PINs, or CVVs with any staff member or caller claiming to be from Jharkhand Tourist. Filing abusive chargebacks after completed travel may result in account suspension and submission of server payment/manifest logs to payment partners.`,
  },
  {
    slug: 'booking',
    title: 'Booking Policy',
    category: 'legal',
    summary:
      'Covers route search, 10-minute seat locks, passenger details, adjacent female seating safeguards, boarding selection, and ticket delivery.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Booking Policy – Jharkhand Tourist',
    seoDescription:
      'Rules for searching coaches, 10-minute seat locking, female seat safety, and ticket issuance on Jharkhand Tourist.',
    content: `## 1. Searching Trips & Seat Selection
Passengers can search available buses across India by City, Bus Stand, Journey Date, AC/Sleeper/Seater type, Primo/On-Time filters, and active offers without signing in. Up to **6 seats** can be selected per booking transaction.

## 2. 10-Minute Temporary Seat Lock
Selecting available seats locks them exclusively to your session/user ID for **10 minutes** while you review boarding/dropping points and complete checkout. If checkout is not submitted before timer expiry—or if you deselect seats—the lock releases automatically to other travelers.

## 3. Accurate Passenger Details & Female Adjacent Seat Rules
- Enter the primary traveler's **full name** (matching Government Photo ID), active **10-digit mobile number**, **age**, **gender** (\`Male\` / \`Female\` / \`Other\`), and optional email address.
- Seat layout metadata displays **Female-occupied adjacent berth indicators** (\`bookedSeatGenders\`) to promote safety and comfort in shared double-sleeper bays. *[Owner Confirmation Required: Confirm whether solo female adjacent seats should strictly restrict male booking in software or serve as advisory labeling.]*

## 4. Selecting Boarding & Dropping Points
You must pick from the trip's authorized **Boarding Points** and **Dropping Points** during checkout. Departure/arrival times at intermediate stands are scheduled estimates based on route offset timings.

## 5. Ticket Confirmation & Delivery Channels
- Confirmed online and Pay-at-Boarding bookings issue an instant **Booking Code (\`JT-...\`)**, **QR Ticket Pass**, and downloadable **PDF Ticket**, permanently accessible in **My Bookings**.
- *Operational Truth Disclosure:* Confirmation records are generated immediately inside your **My Bookings & Alerts** dashboard. Automatic carrier SMS/WhatsApp/Email dispatch occurs only when external carrier gateway credentials are configured by the business owner; otherwise, Support assists manually on WhatsApp/Phone.

## 6. Inventory Accuracy & Concurrency Protection
All bookings use MongoDB Atlas seat reservations and uniqueness constraints to prevent double-booking. If an unforeseen operator schedule change or inventory conflict invalidates a booking before departure, Support will contact you promptly with a full 100% refund or alternative coach option.`,
  },
  {
    slug: 'rescheduling',
    title: 'Rescheduling Policy',
    category: 'legal',
    summary:
      'Clarifies that self-service online rescheduling is currently not supported, along with cancel-and-rebook options and operator schedule changes.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Rescheduling Policy – Jharkhand Tourist',
    seoDescription:
      'Find out how date changes, name corrections, and operator schedule updates are handled on Jharkhand Tourist.',
    content: `## 1. Self-Service Online Rescheduling Status
**Self-service online ticket rescheduling (modifying journey date, route, departure slot, or bus on an existing confirmed PNR) is currently NOT supported on Jharkhand Tourist.** *[Owner Confirmation Required: Confirm whether Support offers any manual offline date-modification assistance or strictly cancel-and-rebook.]*

## 2. How to Change Your Travel Date or Coach
To travel on a different date, timing, or bus:
1. Cancel your eligible upcoming booking under **My Bookings → Upcoming Journeys** (subject to the **Cancellation Policy** and **Refund Policy**).
2. Search for your preferred alternate date or coach on the homepage and complete a new booking at prevailing live fares and seat availability.

## 3. Minor Detail Corrections vs. Ticket Transfers
- Requests for minor spelling typos or boarding point changes within the same trip may be submitted to Support (**{{supportPhone}}** / **{{supportEmail}}**) prior to coach dispatch (**[Owner Confirmation Required: Minimum hours before departure, e.g., 4 hours]**).
- Full transfer of a confirmed ticket to a completely different passenger is **not permitted** to maintain accurate statutory passenger manifests and ID security.

## 4. Schedule Updates Initiated by Operator
If Operations updates a trip's departure timing, date, or status in the Admin system:
- Your original ticket snapshot remains preserved for audit transparency;
- An in-app schedule update notification is automatically generated for confirmed passengers.
If an operator-initiated schedule change makes travel impracticable, you may request a **100% penalty-free cancellation refund** via Support.`,
  },
  {
    slug: 'cookies',
    title: 'Cookie Policy',
    category: 'legal',
    summary:
      'Transparent disclosure of actual browser storage used (sessionStorage & localStorage), confirmation of zero tracking cookies/analytics, and third-party Razorpay context.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Cookie Policy – Jharkhand Tourist',
    seoDescription:
      'Truthful Cookie & Browser Storage Policy for Jharkhand Tourist detailing strictly essential storage and zero ad trackers.',
    content: `## 1. What Cookies & Browser Storage Are
Web applications commonly use HTTP cookies or HTML5 browser storage (\`sessionStorage\` and \`localStorage\`) to keep you signed in, preserve selected seats while checking out, and remember interface language preferences.

## 2. Strictly What Jharkhand Tourist Actually Uses
Based on direct verification of our live application architecture:
- **Zero First-Party Tracking Cookies:** Our Express server does **not** set behavioral, advertising, or cross-site tracking HTTP cookies.
- **Zero Third-Party Ad/Analytics Pixels:** Google Analytics (\`gtag\`), Meta Pixel (\`fbq\`), and retargeting trackers are **NOT installed** on this Platform.
- **Strictly Essential / Functional Browser Storage & Cookies:**
  - \`jt_session\` *(Strictly Essential \`HttpOnly\`, \`Secure\`, \`SameSite=None\` Session Cookie)*: Stores your signed authentication session securely on the browser without JavaScript access; cleared when you sign out or expire after 7 days.
  - \`sessionStorage['jt_guest_session']\` *(Essential)*: Ephemeral anonymous session ID used solely to hold your **10-minute seat lock** while choosing seats.
  - \`localStorage['jt_lang']\` *(Functional)*: Remembers your selected Indian language code (e.g., \`en\`, \`hi\`, \`bn\`, \`ta\`).

## 3. Third-Party Payment & Font Requests
- If you select **Razorpay Online Checkout**, Razorpay's checkout script (\`checkout.razorpay.com\`) loads during payment and may set its own strictly necessary security/session storage governed by Razorpay's Privacy & Cookie policies.
- Typography styles are fetched from Google Fonts without first-party advertising profiling.

## 4. Managing Storage & Future Updates
Because \`sessionStorage\` and \`localStorage\` items listed above are strictly required to hold locked seats, maintain sign-in, and show your chosen language, disabling browser storage in your browser settings will prevent seat locking and reset language preferences. If optional analytics cookies are ever introduced in the future, this policy will be updated and an explicit non-preticked opt-in banner will be presented first.`,
  },
  {
    slug: 'disclaimer',
    title: 'Disclaimer',
    category: 'legal',
    summary:
      'Clarifies estimated bus timings, amenity/badge accuracy, force majeure events, third-party gateways, and full preservation of statutory Indian consumer rights.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Legal Disclaimer – Jharkhand Tourist',
    seoDescription:
      'Read Jharkhand Tourist platform disclaimers regarding highway timings, coach amenities, force majeure, and statutory consumer rights.',
    content: `## 1. Schedule & Highway Travel Estimates
Departure, intermediate boarding, and arrival times shown on Jharkhand Tourist are good-faith operational schedules. Long-distance intercity highway travel across India may experience delays caused by traffic congestion, road construction, toll plazas, RTO/police checkpoints, fog, monsoon weather, or state border inspections.

## 2. Coach Photos, Amenities & Service Badges
- Coach photographs, seat layouts (\`2+1\` / \`2+2\`), and amenities (AC, Charging Point, Wi-Fi, Blanket, CCTV, GPS Tracking) reflect configured coach specifications (*[Owner Confirmation Required: Clarify own-fleet inspection vs. operator-declared amenities]*).
- Passenger star ratings and reviews reflect verified travelers' individual experiences.
- Informational flags such as **"Primo Bus"** or **"On-Time Guarantee"** indicate service quality targets and **do not constitute an automatic cash payout guarantee unless separately published in explicit written offer terms**.

## 3. External Services & Payment Links
External links (such as WhatsApp assistance via \`wa.me\` or Razorpay payment checkout) connect to third-party platforms outside our direct server control and remain subject to their uptime and terms.

## 4. Force Majeure
Neither Jharkhand Tourist nor assigned bus operators shall be held liable for trip delays, route diversions, or cancellations arising from Force Majeure events beyond reasonable human control—including natural disasters, floods, landslides, curfews, strikes/bandhs, civil unrest, pandemics, government transport orders, or sudden telecom/banking grid failures. However, passengers retain eligible cancellation/refund rights when scheduled services cannot operate.

## 5. No Waiver of Statutory Indian Consumer Rights
**Nothing in this Disclaimer excludes, restricts, or modifies any non-waivable statutory right, implied service standard, or legal remedy available to passengers under the Consumer Protection Act, 2019, the Motor Vehicles Act, 1988, or applicable laws of India.**`,
  },
  {
    slug: 'passenger-policy',
    title: 'Passenger Policy',
    category: 'travel',
    summary:
      'Sets mandatory passenger ID requirements, ticket rules, prohibited dangerous items, respectful conduct, senior/accessibility notes, and refusal of carriage.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Passenger Travel Policy – Jharkhand Tourist',
    seoDescription:
      'Essential passenger ID, safety, conduct, and prohibited goods rules for Jharkhand Tourist bus journeys.',
    content: `## 1. Mandatory Ticket & Government Photo ID
Every passenger must produce:
- A valid **confirmed Booking Code / QR E-Ticket / PDF Ticket** (digital on mobile or printed); **AND**
- An **original valid Government-issued Photo ID** (Aadhaar Card, PAN Card, Passport, Voter ID, or Driving Licence) during boarding and on-board inspection.

## 2. Coach Conduct & Hygiene
- Smoking, e-cigarettes/vaping, chewing tobacco/pan masala spitting, consumption of alcohol, or possession/use of illegal narcotics are **strictly prohibited** inside buses and at boarding bays.
- Maintain cleanliness in cabins/sleeper berths, use headphones for audio/video, and treat co-passengers, drivers, conductors, and attendants respectfully.

## 3. Strictly Prohibited & Hazardous Items
Passengers must never carry explosives, firecrackers, LPG/gas cylinders, petrol/diesel cans, corrosive acids, toxic chemicals, unlicensed firearms/weapons, contraband, or leaking/foul-smelling cargo.

## 4. Seat Compliance & Accessibility Assistance
Occupy strictly the seat or sleeper berth assigned on your ticket. Senior citizens, expectant mothers, or differently-abled passengers requiring lower-deck or front-row seating are encouraged to select Lower Deck single berths/seats during booking and inform Support in advance for boarding assistance.

## 5. Right to Refuse Carriage
To protect coach safety under Indian transport norms, crew may deny boarding or require disembarkation (without refund, after documenting the incident) if a passenger is severely intoxicated, violent, carrying dangerous/illegal goods, or refuses valid ticket/ID verification.`,
  },
  {
    slug: 'child-travel',
    title: 'Child Travel Policy',
    category: 'travel',
    summary:
      'Covers minor booking rules under Indian law, child fare/seat allocation behavior, unaccompanied minor restrictions, and upper-berth safety.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Child Travel Policy – Jharkhand Tourist',
    seoDescription:
      'Rules for children and minors traveling on intercity buses booked through Jharkhand Tourist.',
    content: `## 1. Booking Authority (Under-18 Passengers)
In accordance with the **Indian Contract Act, 1872** and **DPDP Act, 2023 (Section 9)**, individuals under **18 years of age** cannot independently register accounts or contract ticket bookings. All tickets for child or minor passengers must be booked by a parent or lawful guardian.

## 2. Age Cut-off & Per-Seat Pricing Reality
- *[Owner Confirmation Required: Confirm free lap-travel age threshold (commonly children below 5 years traveling without occupying a separate seat/berth vs. 5+ years requiring a paid seat).]*
- **System Pricing Behavior:** Currently, Jharkhand Tourist charges the full seat/berth fare for every seat selected on the seat map; there is no discounted half-ticket fare tier in online checkout. Any child occupying a dedicated seat or sleeper berth must have a booked ticket.

## 3. Unaccompanied Minors
Children under **[Owner Confirmation Required: e.g., 14 or 16 years]** are not permitted to travel unaccompanied on overnight or long-distance intercity coaches. Older minors permitted to travel must carry guardian emergency contact details and valid school/government photo ID.

## 4. Sleeper Berth Safety
For physical safety during highway braking or turns, infants and young children must **not** be placed alone on Upper Deck sleeper berths; please select Lower Deck berths and ensure continuous adult supervision.`,
  },
  {
    slug: 'boarding-dropping',
    title: 'Boarding & Dropping Policy',
    category: 'travel',
    summary:
      'Explains pre-departure reporting times, authorized scheduled stand stops, driver contact masking for privacy, and late arrival handling.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Boarding & Dropping Policy – Jharkhand Tourist',
    seoDescription:
      'Reporting times, boarding stand rules, and driver contact access for Jharkhand Tourist bus journeys.',
    content: `## 1. Pre-Departure Reporting Time
Passengers must report at their selected **Boarding Point** at least **[Owner Confirmation Required: e.g., 20–30 minutes]** prior to the departure time printed on their ticket.

## 2. Authorized Scheduled Stands Only
Coaches halt strictly at the scheduled Boarding and Dropping Points listed on the route (such as Ranchi Khadgarha/Ratu Road, Jamshedpur Mango ISBT, Dhanbad Bartand, Bokaro Naya More, or destination terminals). Unscheduled mid-highway pick-ups or drops cannot be guaranteed due to highway safety and state transport permit rules.

## 3. Driver & Bus Contact Access
To safeguard crew privacy and prevent spam, driver phone numbers remain **masked on public search pages** (\`hideDriverUntilBooked\`). Once your booking is confirmed, the assigned bus/dispatch helpline number becomes visible on your digital ticket and **My Bookings**.

## 4. Running Late to Boarding Stand
Scheduled intercity buses generally cannot delay departure for late passengers. If delayed unexpectedly, call the bus contact helpline on your ticket immediately before departure to confirm whether boarding at a later authorized en-route stop is possible.

## 5. Dropping Point Arrival
Keep track of upcoming arrival announcements/alerts, check personal luggage under berths and in charging pockets before alighting, and exit safely only after the coach comes to a complete halt at the dropping bay.`,
  },
  {
    slug: 'luggage',
    title: 'Luggage Policy',
    category: 'travel',
    summary:
      'Outlines standard cabin and under-floor boot baggage allowances, valuables responsibility, excess/commercial luggage rules, and pet restrictions.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Luggage & Baggage Policy – Jharkhand Tourist',
    seoDescription:
      'Passenger baggage allowance, valuables guidance, oversized luggage, and pet travel rules on Jharkhand Tourist.',
    content: `## 1. Standard Free Baggage Allowance
Each confirmed seat/berth holder may carry personal luggage within reasonable coach capacity:
- **[Owner Confirmation Required: Confirm exact limits, e.g., 1 cabin bag up to 7 kg + 1 suitcase/check-in bag up to 15–20 kg stored in the lower luggage boot]**.

## 2. Excess, Oversized & Commercial Cargo
- Bulky crates, commercial trade parcels, appliances, or multiple large trunks are subject to luggage boot space and **[Owner Confirmation Required: clarify extra baggage fee rules or strict prohibition of excess commercial cargo]**.
- **Unaccompanied parcels/couriers are strictly prohibited** on passenger coaches unless separately authorized under lawful parcel regulations.

## 3. Valuables, Cash & Fragile Items
**Never store cash, gold/jewelry, laptops, smartphones, cameras, essential medicines, passports, or important documents in the lower luggage boot.** Always carry valuables with you inside the cabin at your seat/berth.

## 4. Lost & Damaged Luggage Procedure
Clearly label all luggage with your name, mobile number, and destination. While crew exercise reasonable care handling luggage, if a bag is misplaced or damaged, report it **immediately upon alighting** to the conductor and open a Support Ticket with your PNR, bus registration number, and baggage description.

## 5. Pets & Live Animals
*[Owner Confirmation Required: Confirm strict no-pets policy inside AC/Sleeper coaches (except legally recognized guide/assistance dogs if accommodated) or specific state operator rules.]*`,
  },
  {
    slug: 'no-show',
    title: 'No-Show Policy',
    category: 'travel',
    summary:
      'Defines No-Show conditions for prepaid and Pay-at-Boarding tickets, seat release rules, and remedies when missed boarding is caused by the operator.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'No-Show Policy – Jharkhand Tourist',
    seoDescription:
      'No-Show refund rules for missed bus departures and Pay-at-Boarding seat releases on Jharkhand Tourist.',
    content: `## 1. Definition of a No-Show
A **No-Show** occurs when a confirmed passenger fails to appear at the designated Boarding Point before scheduled coach departure without having cancelled their ticket within eligible cancellation rules.

## 2. Impact on Prepaid Tickets
Once a coach departs on schedule, seats remaining vacant due to a passenger **No-Show** cannot be re-sold en route, and **no refund is payable** on the missed journey.

## 3. Impact on Pay-at-Boarding Tickets
For **Pay at Boarding** bookings (\`payment_status = 'pending'\`), failure to arrive and complete payment at least **[Owner Confirmation Required: e.g., 15 minutes]** prior to scheduled departure entitles the operator/conductor to cancel the unpaid hold and allocate the seat to standby passengers. Repeated unpaid No-Shows may result in temporary restriction of the Pay-at-Boarding option for that account.

## 4. Exception: Operator-Caused Missed Boarding
If you missed boarding solely because the coach departed **earlier** than its scheduled ticket time, bypassed your selected Boarding Point, or shifted stands without prior notice via Support/Alerts, **this is NOT a passenger No-Show**. Report the incident promptly to Support or our Grievance Officer with your PNR and timestamped proof for a full **100% refund investigation**.`,
  },
  {
    slug: 'women-safety',
    title: 'Women Safety Policy',
    category: 'travel',
    summary:
      'Covers adjacent female seat indicators, verified driver/crew standards, boarding stand safety, emergency helplines (181/112), and zero-tolerance escalation.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Women Safety Policy – Jharkhand Tourist',
    seoDescription:
      'Learn about female seat safeguards, crew accountability, and emergency support channels on Jharkhand Tourist.',
    content: `## 1. Adjacent Female Seating Safeguards
During booking, passengers may indicate Gender (\`Male\` / \`Female\` / \`Other\`). Live seat maps record female-occupied berth indicators (\`bookedSeatGenders\`) in paired sleeper/seater rows to help solo women travelers choose safe, comfortable seating. *[Owner Confirmation Required: Confirm whether paired seats next to solo female bookings strictly block male online selection.]*

## 2. Crew Verification & On-Board Standards
- All assigned drivers and coach staff must comply with valid commercial licensing under the **Motor Vehicles Act, 1988**.
- Coaches must maintain functional cabin lighting, working locks/curtains on private sleeper berths where advertised, and clearly marked emergency exits.
- *Truthfulness Note:* Live GPS tracking or on-board CCTV cameras are available **only on coaches explicitly equipped and listed with those amenities** (*[Owner Confirmation Required: Confirm exact fleet coverage before advertising fleet-wide GPS/CCTV]*).

## 3. Safe Boarding & Dropping Practices
All scheduled stops occur at public bus stands or designated well-lit transit bays. Female travelers may also view driver contact info strictly **after booking** (kept masked publicly) to coordinate safe stand arrival.

## 4. Zero Tolerance & Immediate Emergency Contacts
Harassment, staring, unwanted physical contact, abusive language, or unsafe behavior by co-passengers or crew is strictly prohibited and triggers immediate intervention, permanent account/staff removal, and police reporting.
- **Jharkhand Tourist Helpline:** **{{supportPhone}}** (*[Owner Confirmation Required: Confirm exact operating hours / emergency escalation]*)
- **National Emergency Number (Police/Safety):** **\`112\`**
- **Women Helpline (All India):** **\`181\`**
- **Formal Safety Grievance:** **{{grievanceOfficerEmail}}**`,
  },
  {
    slug: 'bus-operator',
    title: 'Bus Operator Policy',
    category: 'travel',
    summary:
      'Sets Motor Vehicles Act 1988 & All India Tourist Permit compliance, vehicle fitness/insurance standards, honest fares/amenities, and disruption handling.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Bus Operator Compliance Policy – Jharkhand Tourist',
    seoDescription:
      'Statutory permit, insurance, fitness, safety, and pricing compliance rules for bus operators on Jharkhand Tourist.',
    content: `## 1. Scope & Operator Relationship
This policy governs Jharkhand Tourist's own coach operations and any third-party bus operators listed via \`operator_name\` on the Platform (*[Owner Confirmation Required: Confirm own-fleet vs. third-party operator onboarding status]*).

## 2. Mandatory Motor Vehicles Act, 1988 & Permit Standards
Every vehicle operating trips listed on the Platform must continuously maintain valid statutory documents under the **Motor Vehicles Act, 1988**, **Central Motor Vehicles Rules**, and **All India Tourist Vehicles (Permit) Rules, 2023** (effective May 1, 2023):
- Valid Commercial **Registration Certificate (RC)**;
- Valid **Stage Carriage, Contract Carriage, or All India Tourist Permit (AITP)** covering all states on the route;
- Current **Certificate of Fitness**, **Motor / Third-Party & Passenger Insurance**, **PUC Certificate**, and state road tax compliance;
- Drivers holding valid heavy passenger commercial driving licences and adhering to statutory rest/sobriety rules.
*(Note: Admin fleet records require manual verification prior to trip scheduling; automated RC/permit expiry document upload tracking is recommended for third-party partner onboarding.)*

## 3. Pricing Integrity & Honest Service Delivery
- Operators must honor confirmed fares, seat numbers (\`2+1\` / \`2+2\`), bus class (AC/Non-AC, Sleeper/Seater), and advertised amenities without demanding unauthorized extra cash from prepaid passengers.
- Under the **Consumer Protection (E-Commerce) Rules, 2020** and **Dark Patterns Guidelines, 2023**, misleading bus photographs, false Primo/On-Time badges, or hidden boarding surcharges are prohibited.

## 4. Breakdowns, Delays & Refunds
If a coach suffers a breakdown or trip cancellation, the operator must notify Operations immediately (triggering passenger schedule alerts), arrange comparable substitute seating where feasible, and fund **100% refunds** on cancelled trips without deduction.`,
  },
  {
    slug: 'coupon-offers',
    title: 'Coupon & Offers Policy',
    category: 'customer',
    summary:
      'Explains promo code eligibility, minimum fare/route/bus restrictions, single-coupon rule, honest offer presentation, and refund computation on discounted fares.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Coupon & Promotional Offers Policy – Jharkhand Tourist',
    seoDescription:
      'Terms for promo codes and travel offers on Jharkhand Tourist bus bookings.',
    content: `## 1. How Coupons & Offers Work
Promotional codes published on Jharkhand Tourist (such as seeded offers \`YATRA10\` and \`JHARKHAND150\`) are configured in Admin Coupons with clear, upfront terms:
- **Discount Type:** Percentage (\`%\`) up to a maximum cap (\`maxDiscount\`), or Flat INR deduction (\`₹\`).
- **Minimum Fare Requirement (\`minFare\`):** Subtotal of selected seats must meet or exceed the minimum fare.
- **Validity Window & Usage Limit:** Active strictly between configured start and expiry dates and within total redemption caps.
- **Route / Bus Specific:** Some offers apply only to designated routes or specific coaches.

## 2. Redemption Rules
- Only **one promo code** may be applied per booking transaction.
- Promo codes must be validated and applied **before confirming payment** at checkout—discounts cannot be applied retroactively to completed bookings.
- Server-side validation enforces exact eligibility and caps discount strictly below total payable fare.

## 3. Refunds on Discounted Bookings
Promo discounts carry no standalone cash value. If a coupon-discounted booking is cancelled under our Cancellation Policy, the **90% refund (or 100% if operator-cancelled)** applies strictly to the **net amount actually paid** after discount. Once redeemed on a cancelled booking, coupon usage is forfeited (*[Owner Confirmation Required: confirm whether single-use coupons can be reinstated on operator cancellations]*).

## 4. Fair Display & Anti-Abuse
In compliance with **CCPA Dark Patterns Guidelines, 2023**, offers are displayed truthfully without fake countdown timers or pre-checked add-ons. Jharkhand Tourist reserves the right to revoke coupons applied via scripted abuse or duplicate fake accounts.`,
  },
  {
    slug: 'customer-support',
    title: 'Customer Support Policy',
    category: 'customer',
    summary:
      'Details official phone, WhatsApp, email, and in-app ticket channels, operating hours, and service response standards.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Customer Support Policy – Jharkhand Tourist',
    seoDescription:
      'Official customer helpline channels, support hours, and response standards for Jharkhand Tourist.',
    content: `## 1. Official Support Channels
Passengers can reach Jharkhand Tourist exclusively through verified channels displayed in **Help & Support** and **Contact Us**:
- **In-App Support Inquiry Desk:** Creates a tracked Support Ticket ID inside our database for booking, UTR, refund, or travel issues.
- **Customer Care Phone:** **{{supportPhone}}**
- **WhatsApp Assistance:** **+{{whatsappNumber}}**
- **Official Email:** **{{supportEmail}}**
- **Head Office Desk:** **{{officeAddress}}**

## 2. Operating Hours
- **Verified Helpline Schedule:** **{{supportHours}}**
- *(Compliance Note: Previous site banners referenced both 24/7 and 06:00 AM – 11:30 PM IST schedules; [Owner Confirmation Required] to lock your true live staffing hours.)*

## 3. What Support Helps With
- Live booking guidance and manual Phone/WhatsApp/Email reservations;
- Payment verification follow-ups (including QR UTR checks or failed online debit tracking);
- Schedule updates, boarding stand directions, and PDF ticket re-issuance;
- Cancellation & refund status inquiries and lost-luggage reports.

## 4. Response Targets & Mutual Respect
- Standard operational inquiries are targeted for first response within **[Owner Confirmation Required: e.g., 2 hours during working hours]**.
- Formal statutory grievances follow our **Grievance Redressal Policy** (**48-hour acknowledgment** and **1-month final resolution**).
- Our team strives to assist courteously; abusive language, threats, or harassment toward support staff may lead to call disconnection and written-only communication.`,
  },
  {
    slug: 'grievance-redressal',
    title: 'Grievance Redressal Policy',
    category: 'customer',
    summary:
      'Mandatory Indian statutory Grievance Officer details, two-tier escalation, 48-hour acknowledgment / 1-month resolution SLA, and external forums.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Grievance Redressal Policy – Jharkhand Tourist',
    seoDescription:
      'Grievance Officer contact details and statutory 48-hour / 30-day resolution process under Indian E-Commerce & DPDP laws.',
    content: `## 1. Statutory Compliance Framework
This Grievance Redressal Policy is published in compliance with the **Consumer Protection Act, 2019**, **Consumer Protection (E-Commerce) Rules, 2020**, **Information Technology Act, 2000 & Rules**, and **Digital Personal Data Protection Act, 2023**.

## 2. Level 1 — Customer Support Desk
For rapid operational resolution (seat issues, QR UTR verification, boarding assistance, refunds), first contact Support via the **Support Inquiry Form**, **{{supportEmail}}**, or **{{supportPhone}}** with your Booking Code (\`JT-...\`) or Payment/UTR reference.

## 3. Level 2 — Designated Grievance Officer
If your issue remains unresolved, involves a consumer/safety/privacy complaint, or requires formal review, contact our Grievance Officer:
- **Name:** **{{grievanceOfficerName}}**
- **Designation:** **{{grievanceOfficerDesignation}}**
- **Email:** **{{grievanceOfficerEmail}}**
- **Phone:** **{{grievanceOfficerPhone}}**
- **Working Hours:** **{{grievanceOfficerHours}}**
- **Office / Postal Address:** **{{officeAddress}}**

*(Note: Fields showing "Pending Owner Confirmation" must be populated by the business owner in Admin Settings prior to formal regulatory publication.)*

## 4. Mandatory Statutory Redressal Timelines
Pursuant to Rule 4/5 of the **Consumer Protection (E-Commerce) Rules, 2020**:
- **Acknowledgment:** Within **48 hours** of receiving a complaint, issuing a unique grievance reference number.
- **Final Resolution (Redressal):** Within **1 month (30 days)** from the date of receipt.

## 5. External Statutory Remedies
Nothing in this policy restricts your right to approach external Indian authorities at any time:
- **National Consumer Helpline (NCH):** Call **\`1915\`** or visit **consumerhelpline.gov.in**
- **Consumer Disputes Redressal Commissions** (District / State / National) under the Consumer Protection Act, 2019 (E-Daakhil / e-Jagriti)
- **RBI Integrated Ombudsman Scheme:** For unresolved digital payment/refund complaints after 30 days (**cms.rbi.org.in**)
- **Data Protection Board of India:** For personal data privacy grievances once fully operational under the DPDP Act, 2023`,
  },
  {
    slug: 'about',
    title: 'About Us',
    category: 'info',
    summary:
      'Introduces Jharkhand Tourist, our intercity bus routes connecting Jharkhand & Bihar across India, 13-language accessibility, and transparent booking model.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'About Us – Jharkhand Tourist',
    seoDescription:
      'Learn about Jharkhand Tourist, intercity Volvo and AC Sleeper bus travel from Jharkhand across India.',
    content: `## 1. Who We Are
**{{companyName}}** (**[Owner Confirmation Required: Legal Entity Name & Year Established]**) is an All India intercity bus booking and travel platform connecting hubs in **Jharkhand and Bihar** (Ranchi, Jamshedpur, Dhanbad, Bokaro, Hazaribagh, Patna) with major destinations including **Kolkata, Ahmedabad, Surat, Vadodara, Rajkot, Bengaluru, Hyderabad, Nagpur, Jaipur, and Udaipur**.

## 2. How Our Platform Works
- **No-Login Search:** Browse routes, bus types (Volvo Multi-Axle, AC Sleeper, Seater + Sleeper, Non-AC coaches), schedules, coach photos, and live deck-separated seat layouts freely before creating an account.
- **Transparent Pricing:** View exact seat/berth fares upfront in **INR (₹)** with verifiable promo coupons and zero hidden checkout fees.
- **Flexible Booking Channels:** Reserve online via **Razorpay Checkout** *(sandbox/live per configuration)*, **Direct Merchant UPI QR + UTR Verification**, **Pay at Boarding** *(where enabled)*, or assisted **WhatsApp, Phone, and Email** support.

## 3. Multilingual Accessibility Across India
Our portal supports **13 Indian languages**—English, हिन्दी, বাংলা, ગુજરાતી, தமிழ், తెలుగు, ಕನ್ನಡ, മലയാളം, मराठी, ਪੰਜਾਬੀ, ଓଡ଼ିଆ, অসমীয়া, and कोंकणी—so passengers can search and book comfortably in their preferred language.

## 4. Our Operating Model & Safety Commitment
*[Owner Confirmation Required: State clearly whether Jharkhand Tourist operates its own fleet of coaches, acts as a ticketing platform for partner bus operators, or both.]*

We publish truthful operational policies (zero pre-ticked consent boxes, explicit 10-minute seat locks, female adjacent-seat indicators, and a dedicated Grievance Redressal desk) so passengers always know their rights before booking.`,
  },
  {
    slug: 'contact',
    title: 'Contact Us',
    category: 'info',
    summary:
      'Provides verified head office address, customer support phone, WhatsApp, email, support hours, and statutory Grievance Officer contact.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'Contact Us – Jharkhand Tourist',
    seoDescription:
      'Contact Jharkhand Tourist for bus ticket bookings, QR UTR verification, group charters, and grievance support.',
    content: `## 1. Business & Registered Office
- **Brand Name:** **{{companyName}}**
- **Registered Legal Entity:** **{{legalEntityName}}**
- **Registration / CIN / GSTIN:** **{{cinOrRegNo}}** · **GSTIN:** **{{gstin}}**
- **Office Address:** **{{officeAddress}}** *(Verify official head office/terminal counter address)*

## 2. Direct Booking & Support Channels
- **Customer Support Phone:** **{{supportPhone}}**
- **Official WhatsApp Desk:** **+{{whatsappNumber}}**
- **Official Email:** **{{supportEmail}}**
- **Support Hours:** **{{supportHours}}**

## 3. Statutory Grievance Officer
- **Name & Designation:** **{{grievanceOfficerName}}** ({{grievanceOfficerDesignation}})
- **Grievance Email:** **{{grievanceOfficerEmail}}**
- **Grievance Phone:** **{{grievanceOfficerPhone}}**
- **Hours:** **{{grievanceOfficerHours}}**
- **Statutory SLA:** Acknowledged within **48 hours**; resolved within **1 month**.

Use our interactive **Support Desk** button below to submit a tracked inquiry directly with our support staff.`,
  },
  {
    slug: 'faq',
    title: 'Frequently Asked Questions (FAQ)',
    category: 'info',
    summary:
      'Answers common passenger questions about guest search, 10-minute seat locks, UPI QR verification, cancellations, refunds, rescheduling, and women safety.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-11-21',
    seoTitle: 'FAQ – Jharkhand Tourist',
    seoDescription:
      'Frequently asked questions about booking bus tickets, QR UTR verification, refunds, and safety on Jharkhand Tourist.',
    content: `## 1. Browsing & Booking Basics
- **Do I need an account to view buses and seat layouts?** No. You can browse all schedules, fares, coach photos, boarding points, and lower/upper berth maps without logging in. Sign in via Mobile OTP or Google only when reserving seats.
- **How long are selected seats held?** Seats are temporarily locked for **10 minutes** once selected so you can complete passenger details and payment.
- **Can I book more than 6 seats at once?** Up to **6 seats** can be booked per online transaction; contact Support for larger group/charter inquiries.

## 2. Payments & UTR Verification
- **What payment methods are accepted?** Razorpay Online Checkout (UPI, Cards, Net Banking, Wallets), Direct Merchant UPI QR with UTR entry, and Pay at Boarding (where enabled). *(Note: Sandbox test mode applies until live production merchant keys are activated.)*
- **I paid via UPI QR—why does my ticket say "Payment Pending"?** Direct QR payments require entering your 6+ character / 12-digit UTR reference and manual Finance verification in Admin before moving to \`Confirmed\` & \`Paid\`.
- **My money was debited online but no ticket generated—what should I do?** Do not pay again immediately. Check **My Bookings** first, then contact Support with your Order/Payment ID or UTR. Unconfirmed failed debits follow RBI reversal timelines (**T+1 day** for UPI/IMPS, **T+5 days** for Cards/Net Banking).

## 3. Cancellations, Refunds & Rescheduling
- **What refund do I receive if I cancel my ticket?** Under current platform rules, cancelling a **Paid** online booking up to the journey date refunds **90% of the net fare paid** (10% cancellation deduction). Operator-cancelled trips qualify for a **100% full refund**.
- **Can I cancel just 1 seat out of a multi-seat booking?** Partial seat cancellation is currently **not** supported; cancelling releases all seats under the Booking Code.
- **Can I reschedule or change my journey date online?** Self-service online rescheduling is currently **not** supported. Cancel your eligible booking and place a new booking for your desired date.
- **How long do refunds take?** Approved refunds are initiated by Finance within **[Owner Confirmation Required: e.g., 2–3 working days]** and typically credit to your original payment source within **5–7 working days**.

## 4. Travel, Safety & Support
- **Are there any hidden checkout fees?** No. Total fare equals seat fares minus valid applied promo coupons.
- **What ID and reporting time do I need?** Carry your Booking Code / PDF ticket and an original Government Photo ID, and report **[Owner Confirmation Required: e.g., 20–30 minutes]** before departure.
- **How is women passenger safety supported?** Female-occupied berth indicators display on the seat map, driver numbers remain masked publicly until booked, and emergency escalation (\`112\`, \`181\`, plus Support/Grievance Officer) is always accessible.`,
  },
  {
    slug: 'driver-responsibilities',
    title: 'Driver Responsibilities',
    category: 'travel',
    summary:
      'Sets out the operational, safety, manifest and trip-status responsibilities for drivers assigned to buses on Jharkhand Tourist.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-12-23',
    seoTitle: 'Driver Responsibilities – Jharkhand Tourist',
    seoDescription:
      'Read the safety, licensing, manifest, trip-status and passenger-assistance responsibilities for assigned bus drivers.',
    content: `## 1. Scope
This policy applies to every driver account assigned to a bus or scheduled trip on **{{companyName}}**. A driver may view only trips and passenger manifests for buses assigned to that driver account and may update only permitted trip statuses.

## 2. Licensing, Fitness and Vehicle Readiness
- Hold and carry a valid commercial driving licence for the vehicle class, and comply with statutory driving hours, rest and sobriety requirements under the **Motor Vehicles Act, 1988** and applicable rules.
- Before departure, confirm that the assigned coach has valid statutory documents, is roadworthy, has working lights, brakes, emergency exits and safety equipment, and that any reported defect is escalated before the trip starts.
- Do not operate a vehicle while impaired, overloaded, or when the scheduled coach is not fit for safe operation.

## 3. Trip Status, Manifest and Boarding
- Mark the trip **Started** only when the coach actually departs, and **Completed** only after arrival and passenger disembarkation.
- Verify passengers against the assigned manifest and booked seat numbers at boarding where feasible; refuse boarding to persons without a valid ticket or to anyone posing a safety risk, and report incidents to Support.
- Never ask a prepaid passenger for an unauthorized extra fare, and never alter fares, bookings, seats or passenger records outside the driver's permitted trip-status actions.

## 4. Passenger Safety and Conduct
- Follow scheduled boarding and dropping points, drive responsibly, and assist passengers with accessibility or safety needs where reasonably possible.
- Treat passengers with dignity; harassment, discrimination, intoxication, or abusive conduct is prohibited.
- Report accidents, breakdowns, delays, route diversions, lost property, medical emergencies or safety incidents to Support/Operations promptly so passengers can be informed.

## 5. Account Security and Confidentiality
- Do not share driver login credentials or OTPs. Passenger manifest and contact information may be used only for operating the assigned trip and must not be disclosed or used for marketing.
- Misuse of a driver account, falsifying trip status, or unsafe conduct may result in suspension and referral to the appropriate authorities.

## 6. Contact
For operational escalation contact **{{supportPhone}}** / **{{supportEmail}}**. For emergencies call **112** (police/emergency) or **108** (ambulance).`,
  },
  {
    slug: 'data-retention',
    title: 'Data Retention & Deletion Policy',
    category: 'legal',
    summary:
      'Explains how long Jharkhand Tourist retains account, booking, payment, security and support records, and how to request access, correction or deletion.',
    effectiveDate: 'Pending Owner Confirmation',
    lastUpdated: '2026-12-23',
    seoTitle: 'Data Retention & Deletion Policy – Jharkhand Tourist',
    seoDescription:
      'Learn how Jharkhand Tourist retains and deletes personal data, and how to submit access, correction or erasure requests.',
    content: `## 1. Scope and Legal Basis
This policy explains the retention and deletion practices of **{{companyName}}** for personal data collected through the Platform. It should be read with our **Privacy Policy** and applies alongside applicable Indian law, including the **Digital Personal Data Protection Act, 2023** and its Rules as brought into force, the **Information Technology Act, 2000**, tax and accounting laws, and consumer protection law. Where a legal retention obligation applies, it overrides a deletion request to the extent required by law.

## 2. Retention Schedule (Operational)
- **Temporary seat locks:** deleted or treated as expired after the configured lock period (currently about 10 minutes).
- **OTP verification records:** retained only for their short validity window and security/rate-limit purposes, then deleted or anonymized on a scheduled basis.
- **Session and authentication logs:** retained only as long as needed for security, fraud prevention and incident investigation, or as required by applicable law.
- **Account and profile data:** retained while the account remains active and for a reasonable period after closure to handle disputes and legal obligations.
- **Booking, manifest, payment and tax records:** retained for the period required for accounting, taxation, dispute resolution and statutory audits. **[Owner Confirmation Required: Confirm the business's approved retention period, e.g. 8 years for financial records, after review by an Indian legal/tax professional.]**
- **Support tickets, reviews and grievance records:** retained for the period needed to resolve the matter and demonstrate compliance with grievance redressal obligations.
- **Uploaded payment proofs / media:** retained while the related booking or dispute is active, then deleted or archived according to the booking retention schedule.

## 3. Deletion and Anonymization
When the applicable retention period ends, or when a valid erasure request is approved, we will delete or irreversibly anonymize the data unless we must retain it for a legal obligation, an ongoing dispute, fraud prevention, or the establishment/exercise/defence of legal claims. Backups expire on their configured rotation cycle; data restored from backup is handled under the same policy.

## 4. How to Request Access, Correction or Deletion
Signed-in customers may update profile details under **My Bookings → Personal Details** and may submit a request through the **Data / Privacy Request** support option, or email **{{grievanceOfficerEmail}}** / **{{supportEmail}}** with the subject "Data Request". We may need to verify identity before acting. We aim to acknowledge requests within a reasonable period and will explain if a legal retention obligation prevents deletion. **[Owner Confirmation Required: Confirm the internal request-handling workflow and response timelines with the Grievance Officer.]**

## 5. Children's Data
Accounts are intended for adults aged 18+. Data about a child passenger must be submitted by a parent or lawful guardian and is retained only as part of the travel booking and statutory manifest records.

## 6. Security Incidents and Contact
If you believe your data has been compromised, contact **{{supportEmail}}** / **{{grievanceOfficerEmail}}** or **{{supportPhone}}** immediately. We will investigate and notify affected persons and authorities where required by applicable law.`,
  },
];
