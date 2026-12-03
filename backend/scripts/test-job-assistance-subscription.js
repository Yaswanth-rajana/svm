import assert from 'node:assert/strict';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import {
  getJwtSecret,
  computeInclusiveGstBreakdown,
  resolveLeadPricingBreakdown,
  verifySubscriptionCheckoutSignature,
  verifyWebhookSignature,
  mapRazorpaySubscriptionStatus,
  applyRazorpaySubscriptionFields,
  upsertPaymentHistoryEntry,
  computeHasActiveAccess,
  formatLeadResponse,
} from '../src/services/jobAssistanceSubscriptionService.js';
import JobAssistanceLead from '../src/models/JobAssistanceLead.js';
import JobAssistanceWebhookEvent from '../src/models/JobAssistanceWebhookEvent.js';
import JobAssistanceRegistrationLock from '../src/models/JobAssistanceRegistrationLock.js';
import { getPricingDisplay, getStatusPresentation } from '../../frontend/src/components/jobAssistance/subscriptionPresentation.js';
import { verifyOtpTokenForContacts } from '../src/controllers/jobAssistanceController.js';
import { verifyZeptoMailSignature } from '../src/controllers/zeptomailWebhookController.js';

async function runOfflineRegressionTests() {
  console.log('Running offline Job Assistance Subscription regression suite...');

  // 1. JWT_SECRET strength enforcement in production
  {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevJwt = process.env.JWT_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'smven-secret-key-12345';
      assert.throws(() => getJwtSecret(), /too weak/i, 'Rejects known weak JWT_SECRET in production');

      process.env.JWT_SECRET = '';
      assert.throws(() => getJwtSecret(), /required/i, 'Rejects empty JWT_SECRET');

      process.env.JWT_SECRET = 'a_very_strong_random_production_secret_key_over_32_chars';
      assert.equal(
        getJwtSecret(),
        'a_very_strong_random_production_secret_key_over_32_chars',
        'Accepts strong 32+ char JWT_SECRET in production'
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.JWT_SECRET = prevJwt;
    }
  }

  // 2. verifyOtpTokenForContacts blocks email-with-digits phone spoofing
  {
    const prevJwt = process.env.JWT_SECRET;
    try {
      process.env.JWT_SECRET = 'test_strong_jwt_secret_for_unit_tests_32chars';
      const emailWithVictimDigitsToken = jwt.sign(
        {
          contact: 'attacker9876543210@evil.com',
          purpose: 'otp_verification',
        },
        process.env.JWT_SECRET,
        { expiresIn: '30m' }
      );

      const spoofCheck = await verifyOtpTokenForContacts(emailWithVictimDigitsToken, {
        phone: '+919876543210',
        email: 'victim@smven.com',
      });
      assert.equal(
        spoofCheck.valid,
        false,
        'Blocks email OTP containing victim phone digits from verifying a phone number'
      );

      const legitimatePhoneToken = jwt.sign(
        {
          contact: '+919876543210',
          purpose: 'otp_verification',
        },
        process.env.JWT_SECRET,
        { expiresIn: '30m' }
      );
      const validPhoneCheck = await verifyOtpTokenForContacts(legitimatePhoneToken, {
        phone: '9876543210',
        email: 'victim@smven.com',
      });
      assert.equal(validPhoneCheck.valid, true, 'Accepts genuine phone OTP for matching phone');
    } finally {
      process.env.JWT_SECRET = prevJwt;
    }
  }

  // 3. Subscription Checkout & Webhook raw-body signature verification
  {
    const secret = 'rzp_test_secret_abc';
    const paymentId = 'pay_12345';
    const subscriptionId = 'sub_67890';
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${paymentId}|${subscriptionId}`)
      .digest('hex');

    assert.equal(
      verifySubscriptionCheckoutSignature({ paymentId, subscriptionId, signature: validSig, keySecret: secret }),
      true
    );
    const wrongOrderSig = crypto
      .createHmac('sha256', secret)
      .update(`${subscriptionId}|${paymentId}`)
      .digest('hex');
    assert.equal(
      verifySubscriptionCheckoutSignature({ paymentId, subscriptionId, signature: wrongOrderSig, keySecret: secret }),
      false
    );

    const webhookSecret = 'whsec_test_123';
    const rawBody = '{"event":"subscription.charged","payload":{}}';
    const validWebhookSig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    assert.equal(verifyWebhookSignature({ rawBody, signature: validWebhookSig, webhookSecret }), true);
    assert.equal(verifyWebhookSignature({ rawBody: rawBody + ' ', signature: validWebhookSig, webhookSecret }), false);
  }

  // 4. Subscription status ranking & recovery guards
  {
    assert.equal(mapRazorpaySubscriptionStatus('authenticated'), 'AUTHENTICATED');
    assert.equal(mapRazorpaySubscriptionStatus('active'), 'ACTIVE');
    assert.equal(mapRazorpaySubscriptionStatus('halted'), 'HALTED');
    assert.equal(mapRazorpaySubscriptionStatus('cancelled'), 'CANCELLED');

    // Must NOT allow non-recovery snapshot (`allowRecovery: false`) to regress HALTED -> ACTIVE
    const haltedLead = { subscriptionStatus: 'HALTED', paidCyclesCount: 1, paymentHistory: [] };
    applyRazorpaySubscriptionFields(haltedLead, { status: 'active', paid_count: 1 }, { allowRecovery: false });
    assert.equal(
      haltedLead.subscriptionStatus,
      'HALTED',
      'Non-recovery ACTIVE snapshot does not overwrite HALTED'
    );

    // Must allow recovery when `allowRecovery: true`
    applyRazorpaySubscriptionFields(
      haltedLead,
      { status: 'active', current_start: 1700000000, current_end: 1702592000, paid_count: 2 },
      { allowRecovery: true, advancePaidThrough: true }
    );
    assert.equal(haltedLead.subscriptionStatus, 'ACTIVE', 'Recovery event transitions HALTED -> ACTIVE');
    assert.equal(
      haltedLead.paidThroughAt?.getTime(),
      1702592000 * 1000,
      'Advances paidThroughAt when advancePaidThrough=true'
    );

    // Must NOT advance paidThroughAt when PENDING brings unpaid cycle current_end
    const pendingLead = {
      subscriptionStatus: 'ACTIVE',
      paidThroughAt: new Date(1702592000 * 1000),
      paymentHistory: [],
    };
    applyRazorpaySubscriptionFields(
      pendingLead,
      { status: 'pending', current_start: 1702592000, current_end: 1705184000 },
      { advancePaidThrough: false }
    );
    assert.equal(pendingLead.subscriptionStatus, 'PENDING');
    assert.equal(
      pendingLead.paidThroughAt?.getTime(),
      1702592000 * 1000,
      'PENDING does NOT advance paidThroughAt to unpaid cycle end'
    );

    // Must NEVER overwrite CANCELLED
    const cancelledLead = { subscriptionStatus: 'CANCELLED', paidCyclesCount: 2, paymentHistory: [] };
    applyRazorpaySubscriptionFields(cancelledLead, { status: 'active', paid_count: 1 }, { allowRecovery: true });
    assert.equal(cancelledLead.subscriptionStatus, 'CANCELLED', 'Never resurrects CANCELLED subscription');
  }

  // 5. Bounded PENDING grace period calculation (uses paidThroughAt + grace days, NOT unpaid currentPeriodEnd)
  {
    const nowMs = Date.UTC(2026, 5, 10, 12, 0, 0);
    const twoDaysAgo = new Date(nowMs - 2 * 86400 * 1000);
    const fiveDaysAgo = new Date(nowMs - 5 * 86400 * 1000);
    const thirtyDaysAhead = new Date(nowMs + 30 * 86400 * 1000);

    // Within 3-day grace window after paidThroughAt -> true
    assert.equal(
      computeHasActiveAccess(
        {
          paymentPlan: 'MONTHLY_AUTOPAY',
          subscriptionStatus: 'PENDING',
          paidThroughAt: twoDaysAgo,
          currentPeriodEnd: thirtyDaysAhead,
        },
        nowMs
      ),
      true,
      'PENDING within 3-day grace window retains access'
    );

    // Past 3-day grace window EVEN though unpaid currentPeriodEnd is 30d ahead -> false!
    assert.equal(
      computeHasActiveAccess(
        {
          paymentPlan: 'MONTHLY_AUTOPAY',
          subscriptionStatus: 'PENDING',
          paidThroughAt: fiveDaysAgo,
          currentPeriodEnd: thirtyDaysAhead,
        },
        nowMs
      ),
      false,
      'PENDING past grace period denies access even when unpaid currentPeriodEnd is future'
    );

    // PENDING with no paidThroughAt (never paid initial charge) -> false
    assert.equal(
      computeHasActiveAccess(
        {
          paymentPlan: 'MONTHLY_AUTOPAY',
          subscriptionStatus: 'PENDING',
          currentPeriodEnd: thirtyDaysAhead,
        },
        nowMs
      ),
      false,
      'PENDING without paidThroughAt grants zero unpaid access'
    );

    // Cycle-end scheduled cancel while ACTIVE keeps access
    assert.equal(
      computeHasActiveAccess(
        {
          paymentPlan: 'MONTHLY_AUTOPAY',
          subscriptionStatus: 'ACTIVE',
          cancelAtCycleEnd: true,
        },
        nowMs
      ),
      true,
      'ACTIVE with scheduled cycle-end cancel keeps access through cycle end'
    );

    // Immediate CANCELLED revokes access immediately
    assert.equal(
      computeHasActiveAccess(
        {
          paymentPlan: 'MONTHLY_AUTOPAY',
          subscriptionStatus: 'CANCELLED',
          paidThroughAt: thirtyDaysAhead,
        },
        nowMs
      ),
      false,
      'CANCELLED removes access immediately'
    );

    // Legacy MONTHLY_SINGLE keeps access
    assert.equal(
      computeHasActiveAccess({ paymentPlan: 'MONTHLY_SINGLE', paymentStatus: 'PAID' }, nowMs),
      true,
      'Legacy PAID one-time record keeps access'
    );
  }

  // 6. PaymentHistory deduplication & DTO safety
  {
    const lead = { paymentHistory: [] };
    upsertPaymentHistoryEntry(lead, {
      razorpayPaymentId: 'pay_001',
      razorpaySubscriptionId: 'sub_001',
      baseAmount: 253.39,
      gstRate: 18,
      gstAmount: 45.61,
      amount: 299,
      amountPaise: 29900,
      status: 'AUTHORIZED',
      paymentType: 'INITIAL',
    });
    upsertPaymentHistoryEntry(lead, {
      razorpayPaymentId: 'pay_001',
      razorpaySubscriptionId: 'sub_001',
      baseAmount: 253.39,
      gstRate: 18,
      gstAmount: 45.61,
      amount: 299,
      amountPaise: 29900,
      status: 'CAPTURED',
      paymentType: 'INITIAL',
    });
    upsertPaymentHistoryEntry(lead, {
      razorpayPaymentId: 'pay_001',
      razorpaySubscriptionId: 'sub_001',
      baseAmount: 253.39,
      gstRate: 18,
      gstAmount: 45.61,
      amount: 299,
      amountPaise: 29900,
      status: 'FAILED',
      paymentType: 'RETRY',
    });

    assert.equal(lead.paymentHistory.length, 1);
    assert.equal(lead.paymentHistory[0].status, 'CAPTURED');

    const safeDto = formatLeadResponse({
      _id: 'lead_1',
      name: 'Test',
      verificationToken: 'secret_jwt_must_not_leak',
      razorpaySignature: 'secret_sig_must_not_leak',
      paymentPlan: 'MONTHLY_AUTOPAY',
      subscriptionStatus: 'ACTIVE',
    });
    assert.equal('verificationToken' in safeDto, false);
    assert.equal('razorpaySignature' in safeDto, false);
  }

  // 7. MongoDB Mongoose schema indexes & legacy document compatibility
  {
    const leadIndexes = JobAssistanceLead.schema.indexes();
    const hasUniqueSubId = leadIndexes.some(
      ([fields, opts]) => fields.razorpaySubscriptionId === 1 && opts.unique && opts.sparse
    );
    const hasUniquePaymentHist = leadIndexes.some(
      ([fields, opts]) => fields['paymentHistory.razorpayPaymentId'] === 1 && opts.unique && opts.sparse
    );
    assert.equal(hasUniqueSubId, true, 'Unique sparse index exists on razorpaySubscriptionId');
    assert.equal(hasUniquePaymentHist, true, 'Unique sparse index exists on paymentHistory.razorpayPaymentId');

    // Instantiate legacy MONTHLY_SINGLE document without subscription fields -> must validate cleanly
    const legacyDoc = new JobAssistanceLead({
      name: 'Legacy User',
      email: 'legacy@smven.com',
      phone: '+919876543210',
      workingProfile: 'Engineer',
      experience: '1–3 years',
      paymentPlan: 'MONTHLY_SINGLE',
      paymentStatus: 'PAID',
      razorpayOrderId: 'order_legacy_123',
      razorpayPaymentId: 'pay_legacy_123',
    });
    await legacyDoc.validate();
    assert.equal(legacyDoc.razorpaySubscriptionId, undefined, 'Legacy record omits razorpaySubscriptionId for sparse index');

    const webhookIndexes = JobAssistanceWebhookEvent.schema.indexes();
    assert.equal(
      webhookIndexes.some(([fields, opts]) => fields.eventId === 1 && opts.unique),
      true,
      'Unique index exists on webhook eventId'
    );

    const lockIndexes = JobAssistanceRegistrationLock.schema.indexes();
    assert.equal(
      lockIndexes.some(([fields, opts]) => fields.lockKey === 1 && opts.unique),
      true,
      'Unique index exists on registration lockKey'
    );
  }

  // 8. ACTIVE payment-state protection (never promote unpaid CREATED/AUTHENTICATED to ACTIVE)
  {
    // CREATED + unpaid -> incoming Razorpay `active` MUST cap at AUTHENTICATED
    const unpaidCreated = {
      paymentPlan: 'MONTHLY_AUTOPAY',
      subscriptionStatus: 'CREATED',
      paymentStatus: 'PENDING',
      paymentHistory: [],
    };
    applyRazorpaySubscriptionFields(
      unpaidCreated,
      { status: 'active', paid_count: 0 },
      { allowRecovery: false, advancePaidThrough: false }
    );
    assert.equal(
      unpaidCreated.subscriptionStatus,
      'AUTHENTICATED',
      'CREATED + unpaid payment cannot become ACTIVE'
    );
    assert.equal(
      computeHasActiveAccess(unpaidCreated),
      false,
      'Unpaid subscription has no active access'
    );

    // Explicitly unpaid paymentConfirmed:false -> even with paid_count=1, cannot become ACTIVE
    const authOnlyLead = {
      paymentPlan: 'MONTHLY_AUTOPAY',
      subscriptionStatus: 'CREATED',
      paymentStatus: 'PENDING',
      paymentHistory: [],
    };
    applyRazorpaySubscriptionFields(
      authOnlyLead,
      { status: 'active', paid_count: 1 },
      { allowRecovery: true, advancePaidThrough: true, paymentConfirmed: false }
    );
    assert.equal(
      authOnlyLead.subscriptionStatus,
      'AUTHENTICATED',
      'Uncaptured authorized payment caps status at AUTHENTICATED even if Razorpay reports active'
    );
    assert.equal(
      authOnlyLead.paidThroughAt,
      undefined,
      'Uncaptured payment does not advance paidThroughAt'
    );

    // Inconsistent ACTIVE + PENDING paymentStatus -> computeHasActiveAccess returns false
    assert.equal(
      computeHasActiveAccess({
        paymentPlan: 'MONTHLY_AUTOPAY',
        subscriptionStatus: 'ACTIVE',
        paymentStatus: 'PENDING',
      }),
      false,
      'ACTIVE subscription with PENDING payment has hasActiveAccess=false'
    );

    // Captured ₹299 payment + ACTIVE -> ACTIVE + hasActiveAccess=true
    const capturedLead = {
      paymentPlan: 'MONTHLY_AUTOPAY',
      subscriptionStatus: 'CREATED',
      paymentStatus: 'PAID',
      baseAmount: 253.39,
      gstRate: 18,
      gstAmount: 45.61,
      amount: 299,
      amountPaise: 29900,
      paymentHistory: [
        { razorpayPaymentId: 'pay_ok', amount: 299, amountPaise: 29900, status: 'CAPTURED', paymentType: 'INITIAL' },
      ],
    };
    applyRazorpaySubscriptionFields(
      capturedLead,
      { status: 'active', paid_count: 1, current_end: Math.floor(Date.now() / 1000) + 86400 * 30 },
      { allowRecovery: true, advancePaidThrough: true, paymentConfirmed: true }
    );
    assert.equal(capturedLead.subscriptionStatus, 'ACTIVE', 'Captured ₹299 payment promotes subscription to ACTIVE');
    assert.equal(computeHasActiveAccess(capturedLead), true, 'Paid ACTIVE subscription grants access');
  }

  // 9. Frontend JobAssistanceSuccess presentation guards
  {
    const unpaidActiveUi = getStatusPresentation({ subscriptionStatus: 'ACTIVE', paymentStatus: 'PENDING' });
    assert.notEqual(unpaidActiveUi.badge, 'Subscription Active (AutoPay)', 'UI refuses ACTIVE badge when unpaid');
    assert.equal(unpaidActiveUi.isPaymentConfirmed, false, 'UI hides receipt when paymentStatus != PAID');

    const paidActiveUi = getStatusPresentation({ subscriptionStatus: 'ACTIVE', paymentStatus: 'PAID' });
    assert.equal(paidActiveUi.badge, 'Subscription Active (AutoPay)', 'UI displays ACTIVE when ACTIVE + PAID');
    assert.equal(paidActiveUi.isPaymentConfirmed, true, 'UI allows receipt when paymentStatus === PAID');

    const authUnpaidUi = getStatusPresentation({ subscriptionStatus: 'AUTHENTICATED', paymentStatus: 'PENDING' });
    assert.equal(authUnpaidUi.badge, 'Mandate Authorized — Activating');
    assert.equal(authUnpaidUi.isPaymentConfirmed, false);

    const failedUi = getStatusPresentation({ subscriptionStatus: 'FAILED', paymentStatus: 'FAILED' });
    assert.equal(failedUi.accent, 'rose');

    const schedCancelUi = getStatusPresentation({
      subscriptionStatus: 'ACTIVE',
      paymentStatus: 'PAID',
      cancelAtCycleEnd: true,
    });
    const finalCancelUi = getStatusPresentation({
      subscriptionStatus: 'CANCELLED',
      paymentStatus: 'PAID',
      cancelAtCycleEnd: false,
    });
    assert.equal(schedCancelUi.badge, 'Cancellation Scheduled');
    assert.equal(finalCancelUi.badge, 'Subscription Cancelled');
    assert.notEqual(schedCancelUi.badge, finalCancelUi.badge);
  }

  // 10. GST-inclusive ₹299 pricing & invoice tax breakdown checks
  {
    const inclusive = computeInclusiveGstBreakdown(29900, 18);
    assert.equal(inclusive.amount, 299, 'Customer pays exactly ₹299');
    assert.equal(inclusive.amountPaise, 29900, 'Razorpay amount is strictly 29900 paise');
    assert.equal(inclusive.baseAmount, 253.39, 'Taxable value is ₹253.39');
    assert.equal(inclusive.gstAmount, 45.61, 'GST (18%) included is ₹45.61');
    assert.equal(Number((inclusive.baseAmount + inclusive.gstAmount).toFixed(2)), 299, 'Taxable + GST equals ₹299');

    const resolvedDefault = resolveLeadPricingBreakdown({});
    assert.equal(resolvedDefault.amount, 299);
    assert.equal(resolvedDefault.baseAmount, 253.39);
    assert.equal(resolvedDefault.gstAmount, 45.61);

    const uiPricing = getPricingDisplay({ amount: 299, baseAmount: 253.39, gstRate: 18, gstAmount: 45.61 });
    assert.equal(uiPricing.totalAmount, '299');
    assert.equal(uiPricing.baseAmount, '253.39');
    assert.equal(uiPricing.gstAmount, '45.61');
    assert.equal(uiPricing.hasGst, true);
  }

  // 11. ZeptoMail webhook HMAC signature verification (including empty verification ping)
  {
    const secret = 'zepto_agent_auth_key_123';
    const now = Date.now();
    const emptySig = crypto.createHmac('sha256', secret).update('').digest('base64');
    const objSig = crypto.createHmac('sha256', secret).update('{}').digest('base64');
    assert.equal(
      verifyZeptoMailSignature({
        rawBody: '',
        signatureHeader: `ts=${now};s=${encodeURIComponent(emptySig)};s-algorithm=HmacSHA256`,
        webhookSecret: secret,
        nowMs: now,
      }).valid,
      true,
      'Valid HMAC over empty ping body verifies'
    );
    assert.equal(
      verifyZeptoMailSignature({
        rawBody: '{}',
        signatureHeader: `ts=${now};s=${encodeURIComponent(objSig)};s-algorithm=HmacSHA256`,
        webhookSecret: secret,
        nowMs: now,
      }).valid,
      true,
      'Valid HMAC over {} ping body verifies'
    );
    assert.equal(
      verifyZeptoMailSignature({
        rawBody: '{}',
        signatureHeader: `ts=${now - 600000};s=${encodeURIComponent(objSig)};s-algorithm=HmacSHA256`,
        webhookSecret: secret,
        toleranceMs: 300000,
        nowMs: now,
      }).valid,
      false,
      'Expired timestamp fails ZeptoMail signature verification'
    );
  }

  console.log('✓ All offline Job Assistance Subscription regression tests passed!');
}

runOfflineRegressionTests().catch((err) => {
  console.error('❌ Regression test failure:', err);
  process.exit(1);
});
