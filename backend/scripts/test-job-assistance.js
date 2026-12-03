import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import http from 'http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import app from '../src/app.js';
import JobAssistanceLead from '../src/models/JobAssistanceLead.js';
import JobAssistanceWebhookEvent from '../src/models/JobAssistanceWebhookEvent.js';
import ZeptoMailWebhookEvent from '../src/models/ZeptoMailWebhookEvent.js';
import OTP from '../src/models/OTP.js';
import Student from '../src/models/Student.js';
import { setRazorpayClientForTesting } from '../src/controllers/jobAssistanceController.js';
import {
  setJobAssistanceEmailSenderForTesting,
  sendJobAssistanceConfirmationEmail,
  sendJobAssistanceRenewalEmail,
  sendJobAssistancePaymentFailedEmail,
} from '../src/services/emailService.js';
import { deliverTrackedLeadNotification } from '../src/services/jobAssistanceNotificationService.js';

let allPassed = true;
function assert(desc, condition) {
  if (condition) {
    console.log(`✓ PASS: ${desc}`);
  } else {
    console.error(`✗ FAIL: ${desc}`);
    allPassed = false;
  }
}

async function runTests() {
  console.log('====================================================');
  console.log('SMVEN JOB ASSISTANCE SUBSCRIPTION INTEGRATION SUITE');
  console.log('====================================================\n');

  process.env.RAZORPAY_JOB_ASSISTANCE_PLAN_ID =
    process.env.RAZORPAY_JOB_ASSISTANCE_PLAN_ID || 'plan_test_ja_299';
  process.env.RAZORPAY_WEBHOOK_SECRET =
    process.env.RAZORPAY_WEBHOOK_SECRET || 'whsec_test_secret_123';
  process.env.ZEPTO_WEBHOOK_SECRET =
    process.env.ZEPTO_WEBHOOK_SECRET || 'zm_whsec_test_secret_456';

  const mockSubscriptionStore = new Map();
  const mockPaymentStore = new Map();
  const mockInvoiceStore = new Map();
  let subSeq = 100;

  let emailCallCount = 0;
  let emailBehavior = 'ACCEPT'; // ACCEPT | REJECT | TIMEOUT
  const sentManageEmailOtps = [];
  const capturedCandidateEmailHtml = [];
  setJobAssistanceEmailSenderForTesting(async (_url, data) => {
    emailCallCount += 1;
    if (emailBehavior === 'REJECT') {
      const err = new Error('ZeptoMail 422 Invalid');
      err.response = { status: 422, data: { message: 'Mock provider rejection' } };
      throw err;
    }
    if (emailBehavior === 'TIMEOUT') {
      const err = new Error('timeout of 8000ms exceeded');
      err.code = 'ECONNABORTED';
      throw err;
    }
    if (data?.to?.[0]?.email_address?.name !== 'SMVEN Admin' && data?.htmlbody) {
      capturedCandidateEmailHtml.push({ subject: data.subject, html: data.htmlbody });
    }
    const otpMatch = String(data?.subject || '').match(/\b(\d{6})\b/);
    if (otpMatch && String(data?.subject || '').includes('verification code')) {
      sentManageEmailOtps.push({
        email: data?.to?.[0]?.email_address?.address,
        otp: otpMatch[1],
        at: Date.now(),
      });
    }
    return {
      status: 201,
      data: {
        message: 'OK',
        request_id: `zepto_req_${emailCallCount}_${Date.now()}`,
        data: [{ code: 'EM_104', message: 'Email request received' }],
      },
    };
  });

  setRazorpayClientForTesting({
    subscriptions: {
      create: async (params) => {
        const subId = `sub_test_${++subSeq}`;
        const sub = {
          id: subId,
          entity: 'subscription',
          plan_id: params.plan_id,
          status: 'created',
          total_count: params.total_count,
          paid_count: 0,
          auth_attempts: 0,
          notes: params.notes,
          short_url: `https://rzp.io/i/${subId}`,
        };
        mockSubscriptionStore.set(subId, sub);
        return sub;
      },
      fetch: async (subId) => {
        return mockSubscriptionStore.get(subId);
      },
      cancel: async (subId, cancelAtCycleEnd) => {
        const sub = mockSubscriptionStore.get(subId);
        if (cancelAtCycleEnd) {
          sub.has_scheduled_changes = true;
          sub.change_scheduled_at = Math.floor(Date.now() / 1000) + 30 * 86400;
        } else {
          sub.status = 'cancelled';
          sub.ended_at = Math.floor(Date.now() / 1000);
        }
        return sub;
      },
    },
    payments: {
      fetch: async (paymentId) => {
        if (mockPaymentStore.has(paymentId)) {
          return mockPaymentStore.get(paymentId);
        }
        return {
          id: paymentId,
          amount: 29900,
          currency: 'INR',
          status: 'captured',
          method: 'upi',
        };
      },
    },
    invoices: {
      fetch: async (invoiceId) => mockInvoiceStore.get(invoiceId) || null,
    },
  });

  if (process.env.MONGO_URI) {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB for integration test');
  }

  const PORT = 5899;
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(PORT, resolve));
  console.log(`Backend server listening on port ${PORT}\n`);

  const createdLeadIds = [];
  const createdEventIds = [];
  const createdZeptoEventIds = [];
  const createdOtpContacts = [];

  try {
    // 1. Validation: Missing fields & missing consent
    const emptyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/register`, {
      method: 'POST',
      body: new FormData(),
    });
    assert('Rejects empty submission with HTTP 400', emptyRes.status === 400);

    // 2. Valid Registration creates ₹299/month (including 18% GST) Razorpay Subscription
    const jwtSecret = process.env.JWT_SECRET || 'smven-secret-key-12345';
    const token = jwt.sign(
      { contact: '+919876543210', verifiedAt: Date.now(), purpose: 'otp_verification' },
      jwtSecret,
      { expiresIn: '30m' }
    );

    const formData = new FormData();
    formData.append('fullName', 'Yaswanth Rajana');
    formData.append('email', 'yaswanth.sub.test@smven.com');
    formData.append('phone', '+919876543210');
    formData.append('workingProfile', 'Working Professional (IT)');
    formData.append('experience', '3–5 years');
    formData.append('recurringConsentAccepted', 'true');
    formData.append('verificationToken', token);

    const regRes = await fetch(`http://localhost:${PORT}/api/job-assistance/register`, {
      method: 'POST',
      body: formData,
    });
    const regJson = await regRes.json();
    assert('Registration creates subscription with HTTP 201', regRes.status === 201);
    assert('Returns Razorpay subscription ID', Boolean(regJson.subscription?.id));
    assert(
      'Plan amount is strictly 29900 paise (₹299/month incl. 18% GST: ₹253.39 + ₹45.61)',
      regJson.subscription?.amount === 29900 &&
        regJson.subscription?.baseAmount === 253.39 &&
        regJson.subscription?.gstRate === 18 &&
        regJson.subscription?.gstAmount === 45.61 &&
        regJson.subscription?.totalAmount === 299
    );

    const testLeadId = regJson.leadId;
    const subId = regJson.subscription?.id;
    createdLeadIds.push(testLeadId);

    // 3. Rejects tampered subscription Checkout signature
    const payId = `pay_test_${Date.now()}`;
    const badVerifyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: testLeadId,
        razorpay_subscription_id: subId,
        razorpay_payment_id: payId,
        razorpay_signature: 'invalid_sig',
      }),
    });
    assert('Rejects tampered subscription signature with HTTP 400', badVerifyRes.status === 400);

    // 4. Valid subscription signature verifies & records payment history
    const subObj = mockSubscriptionStore.get(subId);
    subObj.status = 'active';
    subObj.paid_count = 1;
    subObj.current_start = Math.floor(Date.now() / 1000);
    subObj.current_end = Math.floor(Date.now() / 1000) + 30 * 86400;
    subObj.charge_at = subObj.current_end;

    const secret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
    const validSubSig = crypto
      .createHmac('sha256', secret)
      .update(`${payId}|${subId}`)
      .digest('hex');

    const goodVerifyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/verify-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: testLeadId,
        razorpay_subscription_id: subId,
        razorpay_payment_id: payId,
        razorpay_signature: validSubSig,
      }),
    });
    const goodVerifyJson = await goodVerifyRes.json();
    assert('Subscription Checkout verification returns HTTP 200', goodVerifyRes.status === 200);
    assert('Subscription status becomes ACTIVE', goodVerifyJson.lead?.subscriptionStatus === 'ACTIVE');
    assert('Returns signed session accessToken', Boolean(goodVerifyJson.accessToken));
    assert(
      'Verified lead preserves ₹299 GST-inclusive breakdown (taxable ₹253.39 + GST ₹45.61)',
      goodVerifyJson.lead?.amount === 299 &&
        goodVerifyJson.lead?.amountPaise === 29900 &&
        goodVerifyJson.lead?.baseAmount === 253.39 &&
        goodVerifyJson.lead?.gstRate === 18 &&
        goodVerifyJson.lead?.gstAmount === 45.61
    );

    // 4b. Details endpoint requires auth (rejects unauthenticated PII access)
    const unauthDetailsRes = await fetch(`http://localhost:${PORT}/api/job-assistance/${testLeadId}`);
    assert('Rejects unauthenticated GET /:leadId with HTTP 401', unauthDetailsRes.status === 401);

    const authDetailsRes = await fetch(`http://localhost:${PORT}/api/job-assistance/${testLeadId}`, {
      headers: { Authorization: `Bearer ${goodVerifyJson.accessToken}` },
    });
    assert('Allows authenticated GET /:leadId with HTTP 200', authDetailsRes.status === 200);

    // 4c. Rejects email-digits phone spoofing attempt
    const spoofToken = jwt.sign(
      { contact: 'attacker9876543219@evil.com', verifiedAt: Date.now(), purpose: 'otp_verification' },
      jwtSecret,
      { expiresIn: '30m' }
    );
    const spoofForm = new FormData();
    spoofForm.append('fullName', 'Spoof Attempt');
    spoofForm.append('email', 'victim.real@smven.com');
    spoofForm.append('phone', '+919876543219');
    spoofForm.append('workingProfile', 'Student');
    spoofForm.append('experience', 'Fresher');
    spoofForm.append('recurringConsentAccepted', 'true');
    spoofForm.append('verificationToken', spoofToken);
    const spoofRes = await fetch(`http://localhost:${PORT}/api/job-assistance/register`, {
      method: 'POST',
      body: spoofForm,
    });
    assert('Rejects email-digits phone spoofing with HTTP 400', spoofRes.status === 400);

    // 5. Webhook renewal charge + idempotency
    const renewalPayId = `pay_renewal_${Date.now()}`;
    const webhookBody = JSON.stringify({
      entity: 'event',
      event: 'subscription.charged',
      created_at: Math.floor(Date.now() / 1000),
      payload: {
        subscription: {
          entity: {
            ...subObj,
            status: 'active',
            paid_count: 2,
          },
        },
        payment: {
          entity: {
            id: renewalPayId,
            subscription_id: subId,
            amount: 29900,
            currency: 'INR',
            status: 'captured',
            method: 'upi',
            created_at: Math.floor(Date.now() / 1000),
          },
        },
      },
    });
    const whSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const whSig = crypto.createHmac('sha256', whSecret).update(webhookBody).digest('hex');
    const evtId = `evt_renewal_${Date.now()}`;
    createdEventIds.push(evtId);

    const whRes = await fetch(`http://localhost:${PORT}/api/job-assistance/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': whSig,
        'X-Razorpay-Event-Id': evtId,
      },
      body: webhookBody,
    });
    assert('Webhook renewal returns HTTP 200', whRes.status === 200);
    const leadAfterRenewal = await JobAssistanceLead.findById(testLeadId);
    const renewalEntry = leadAfterRenewal?.paymentHistory?.find((p) => p.razorpayPaymentId === renewalPayId);
    assert(
      'Recurring monthly renewal keeps ₹299 total and exact invoice tax breakdown (₹253.39 + ₹45.61)',
      renewalEntry?.amount === 299 &&
        renewalEntry?.amountPaise === 29900 &&
        renewalEntry?.baseAmount === 253.39 &&
        renewalEntry?.gstRate === 18 &&
        renewalEntry?.gstAmount === 45.61
    );

    const dupWhRes = await fetch(`http://localhost:${PORT}/api/job-assistance/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': whSig,
        'X-Razorpay-Event-Id': evtId,
      },
      body: webhookBody,
    });
    const dupWhJson = await dupWhRes.json();
    assert('Duplicate webhook delivery ignored idempotently', dupWhJson.duplicate === true);

    // 6. Unauthorized cancel rejected, authorized OTP cancel succeeds
    const unauthCancelRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscriptionId: subId }),
    });
    assert('Rejects unauthenticated cancellation with HTTP 400/401', unauthCancelRes.status >= 400);

    const cancelRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscriptionId: subId,
        verificationToken: token,
        cancelImmediately: false,
      }),
    });
    const cancelJson = await cancelRes.json();
    assert('Authorized cancellation at cycle end returns HTTP 200', cancelRes.status === 200);
    assert('Marks cancelAtCycleEnd = true', cancelJson.lead?.cancelAtCycleEnd === true);

    // Helper to sign and deliver webhook payloads
    const sendWebhook = async ({ event, eventId, createdAt = Math.floor(Date.now() / 1000), payload }) => {
      createdEventIds.push(eventId);
      const bodyStr = JSON.stringify({ entity: 'event', event, created_at: createdAt, payload });
      const sig = crypto.createHmac('sha256', whSecret).update(bodyStr).digest('hex');
      const r = await fetch(`http://localhost:${PORT}/api/job-assistance/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Razorpay-Signature': sig,
          'X-Razorpay-Event-Id': eventId,
        },
        body: bodyStr,
      });
      return { status: r.status, json: await r.json() };
    };

    // 7. Webhook: Invalid signature rejected with HTTP 400
    {
      const badBody = JSON.stringify({ entity: 'event', event: 'payment.captured', payload: {} });
      const badSigRes = await fetch(`http://localhost:${PORT}/api/job-assistance/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Razorpay-Signature': 'tampered_sig',
          'X-Razorpay-Event-Id': `evt_bad_sig_${Date.now()}`,
        },
        body: badBody,
      });
      assert('Webhook rejects invalid signature with HTTP 400', badSigRes.status === 400);
    }

    // 8. Webhook: payment.captured correlation & validation
    {
      // 8a. payment.captured WITH subscription_id on existing subscription (does not duplicate paymentHistory)
      const capWithSub = await sendWebhook({
        event: 'payment.captured',
        eventId: `evt_cap_sub_${Date.now()}`,
        payload: {
          payment: {
            entity: {
              id: payId,
              subscription_id: subId,
              amount: 29900,
              currency: 'INR',
              status: 'captured',
              method: 'upi',
              created_at: Math.floor(Date.now() / 1000),
            },
          },
        },
      });
      assert('payment.captured with subscription_id returns HTTP 200', capWithSub.status === 200 && !capWithSub.json.ignored);

      // 8b. payment.captured WITHOUT subscription_id or notes.leadId, matched via known Payment ID -> PROCESSED
      const capByPayIdEvtId = `evt_cap_payid_${Date.now()}`;
      const capByPayId = await sendWebhook({
        event: 'payment.captured',
        eventId: capByPayIdEvtId,
        payload: {
          payment: {
            entity: {
              id: payId,
              amount: 29900,
              currency: 'INR',
              status: 'captured',
              method: 'upi',
              created_at: Math.floor(Date.now() / 1000),
            },
          },
        },
      });
      const evtDocPay = await JobAssistanceWebhookEvent.findOne({ eventId: capByPayIdEvtId });
      assert(
        'payment.captured without subscription_id correlates via Payment ID -> PROCESSED',
        capByPayId.status === 200 && evtDocPay?.status === 'PROCESSED' && evtDocPay?.subscriptionId === subId
      );

      // 8c. payment.captured WITHOUT subscription_id, correlated via Razorpay Invoice lookup -> PROCESSED
      const invLookupId = `inv_lookup_${Date.now()}`;
      const invPayId = `pay_inv_lookup_${Date.now()}`;
      mockInvoiceStore.set(invLookupId, {
        id: invLookupId,
        subscription_id: subId,
        payment_id: invPayId,
        status: 'paid',
      });
      const capByInvEvtId = `evt_cap_inv_${Date.now()}`;
      const capByInv = await sendWebhook({
        event: 'payment.captured',
        eventId: capByInvEvtId,
        payload: {
          payment: {
            entity: {
              id: invPayId,
              invoice_id: invLookupId,
              amount: 29900,
              currency: 'INR',
              status: 'captured',
              method: 'upi',
              created_at: Math.floor(Date.now() / 1000),
            },
          },
        },
      });
      const evtDocInv = await JobAssistanceWebhookEvent.findOne({ eventId: capByInvEvtId });
      assert(
        'payment.captured correlates via Razorpay Invoice lookup -> PROCESSED',
        capByInv.status === 200 && evtDocInv?.status === 'PROCESSED' && evtDocInv?.subscriptionId === subId
      );

      // 8d. Unknown payment ID (unrelated webinar / non-existent) safely ignored
      const unknownEvtId = `evt_unknown_pay_${Date.now()}`;
      const unknownCap = await sendWebhook({
        event: 'payment.captured',
        eventId: unknownEvtId,
        payload: {
          payment: {
            entity: {
              id: `pay_webinar_unknown_${Date.now()}`,
              amount: 999900,
              currency: 'INR',
              status: 'captured',
            },
          },
        },
      });
      assert('Unknown payment ID is safely IGNORED', unknownCap.status === 200 && unknownCap.json.ignored === true);

      // 8e. Amount mismatch & Currency mismatch in payment.captured rejected cleanly
      const badAmtRes = await sendWebhook({
        event: 'payment.captured',
        eventId: `evt_bad_amt_${Date.now()}`,
        payload: {
          payment: {
            entity: {
              id: `pay_bad_amt_${Date.now()}`,
              subscription_id: subId,
              amount: 50000,
              currency: 'INR',
              status: 'captured',
            },
          },
        },
      });
      const badCurrRes = await sendWebhook({
        event: 'payment.captured',
        eventId: `evt_bad_curr_${Date.now()}`,
        payload: {
          payment: {
            entity: {
              id: `pay_bad_curr_${Date.now()}`,
              subscription_id: subId,
              amount: 29900,
              currency: 'USD',
              status: 'captured',
            },
          },
        },
      });
      assert('Amount mismatch in payment.captured is safely IGNORED', badAmtRes.json.ignored === true);
      assert('Currency mismatch in payment.captured is safely IGNORED', badCurrRes.json.ignored === true);
    }

    // 9. Payment-state protection end-to-end (Authorized uncaptured checkout & unpaid webhook must NOT activate)
    {
      const fdUnpaid = new FormData();
      fdUnpaid.append('fullName', 'Unpaid Auth User');
      fdUnpaid.append('email', 'unpaid.auth@smven.com');
      fdUnpaid.append('phone', '+919876543288');
      fdUnpaid.append('workingProfile', 'Engineer');
      fdUnpaid.append('experience', 'Fresher');
      fdUnpaid.append('recurringConsentAccepted', 'true');
      fdUnpaid.append(
        'verificationToken',
        jwt.sign({ contact: '+919876543288', verifiedAt: Date.now(), purpose: 'otp_verification' }, jwtSecret, {
          expiresIn: '30m',
        })
      );
      const regUnpaidRes = await fetch(`http://localhost:${PORT}/api/job-assistance/register`, {
        method: 'POST',
        body: fdUnpaid,
      });
      const regUnpaidJson = await regUnpaidRes.json();
      createdLeadIds.push(regUnpaidJson.leadId);
      const unpaidSubId = regUnpaidJson.subscription.id;
      const unpaidPayId = `pay_unpaid_auth_${Date.now()}`;

      // Even if Razorpay subscription reports active while payment is only authorized (uncaptured)
      const unpaidSubObj = mockSubscriptionStore.get(unpaidSubId);
      unpaidSubObj.status = 'active';
      unpaidSubObj.paid_count = 0;
      mockPaymentStore.set(unpaidPayId, {
        id: unpaidPayId,
        amount: 29900,
        currency: 'INR',
        status: 'authorized',
        method: 'upi',
      });

      const authSig = crypto.createHmac('sha256', secret).update(`${unpaidPayId}|${unpaidSubId}`).digest('hex');
      const authVerifyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/verify-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: regUnpaidJson.leadId,
          razorpay_subscription_id: unpaidSubId,
          razorpay_payment_id: unpaidPayId,
          razorpay_signature: authSig,
        }),
      });
      const authVerifyJson = await authVerifyRes.json();
      assert(
        'Uncaptured authorized payment NEVER becomes ACTIVE or PAID or issues receipt',
        authVerifyJson.lead?.subscriptionStatus === 'AUTHENTICATED' &&
          authVerifyJson.lead?.paymentStatus === 'PENDING' &&
          !authVerifyJson.lead?.receiptNumber &&
          authVerifyJson.lead?.hasActiveAccess === false
      );

      // Unpaid subscription.activated webhook must NOT mark payment PAID or ACTIVE
      await sendWebhook({
        event: 'subscription.activated',
        eventId: `evt_unpaid_act_${Date.now()}`,
        payload: {
          subscription: { entity: { ...unpaidSubObj, status: 'active', paid_count: 1 } },
        },
      });
      const afterUnpaidWebhook = await JobAssistanceLead.findById(regUnpaidJson.leadId);
      assert(
        'subscription.activated without captured payment keeps paymentStatus=PENDING and status!=ACTIVE',
        afterUnpaidWebhook.paymentStatus === 'PENDING' && afterUnpaidWebhook.subscriptionStatus !== 'ACTIVE'
      );

      // Concurrent webhook burst (authenticated + activated + charged) on fresh paid flow -> single email, consistent ACTIVE
      emailCallCount = 0;
      emailBehavior = 'ACCEPT';
      const paidPayId = `pay_conc_${Date.now()}`;
      mockPaymentStore.set(paidPayId, {
        id: paidPayId,
        amount: 29900,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      });
      const ts = Math.floor(Date.now() / 1000) + 5;
      await Promise.all([
        sendWebhook({
          event: 'subscription.authenticated',
          eventId: `evt_conc_auth_${Date.now()}`,
          createdAt: ts,
          payload: { subscription: { entity: { ...unpaidSubObj, status: 'authenticated' } } },
        }),
        sendWebhook({
          event: 'subscription.activated',
          eventId: `evt_conc_act_${Date.now()}`,
          createdAt: ts,
          payload: { subscription: { entity: { ...unpaidSubObj, status: 'active', paid_count: 1 } } },
        }),
        sendWebhook({
          event: 'subscription.charged',
          eventId: `evt_conc_chg_${Date.now()}`,
          createdAt: ts,
          payload: {
            subscription: { entity: { ...unpaidSubObj, status: 'active', paid_count: 1 } },
            payment: {
              entity: {
                id: paidPayId,
                subscription_id: unpaidSubId,
                amount: 29900,
                currency: 'INR',
                status: 'captured',
                method: 'upi',
                created_at: ts,
              },
            },
          },
        }),
      ]);
      const afterConcurrent = await JobAssistanceLead.findById(regUnpaidJson.leadId);
      assert(
        'Concurrent webhook burst yields ACTIVE + PAID + activation email accepted',
        afterConcurrent.subscriptionStatus === 'ACTIVE' &&
          afterConcurrent.paymentStatus === 'PAID' &&
          afterConcurrent.notificationLog?.activationEmailStatus === 'PROVIDER_ACCEPTED' &&
          Boolean(afterConcurrent.notificationLog?.activationEmailRequestId)
      );
    }

    // 10. ZeptoMail Observability: rejection, timeout, retry recovery & concurrent deduplication
    {
      const emailLead = await JobAssistanceLead.create({
        name: 'Email Audit User',
        email: 'email.audit@smven.com',
        phone: '+919876543277',
        workingProfile: 'Engineer',
        experience: '1–3 years',
        paymentPlan: 'MONTHLY_AUTOPAY',
        paymentStatus: 'PAID',
        subscriptionStatus: 'ACTIVE',
        razorpaySubscriptionId: `sub_email_test_${Date.now()}`,
      });
      createdLeadIds.push(emailLead._id.toString());

      const triggerEmail = () =>
        deliverTrackedLeadNotification({
          leadId: emailLead._id,
          flagField: 'activationEmailSentAt',
          notificationKey: 'ACTIVATION',
          notificationType: 'ACTIVATION',
          recipientType: 'CANDIDATE',
          sendFn: () =>
            sendJobAssistanceConfirmationEmail({
              name: emailLead.name,
              email: emailLead.email,
              subscriptionId: emailLead.razorpaySubscriptionId,
              amount: 299,
            }),
        });

      // 10a. Provider rejection -> FAILED, activationEmailSentAt stays unset
      emailBehavior = 'REJECT';
      const rejRes = await triggerEmail();
      const leadAfterRej = await JobAssistanceLead.findById(emailLead._id);
      assert(
        'Email provider rejection sets FAILED and keeps activationEmailSentAt unset for retry',
        rejRes.sent === false &&
          leadAfterRej.notificationLog?.activationEmailStatus === 'FAILED' &&
          !leadAfterRej.notificationLog?.activationEmailSentAt
      );

      // 10b. Timeout -> FAILED, timeout recorded, lease released
      emailBehavior = 'TIMEOUT';
      const toRes = await triggerEmail();
      const leadAfterTo = await JobAssistanceLead.findById(emailLead._id);
      assert(
        'Email timeout records timeout error and releases lease cleanly',
        toRes.sent === false &&
          /timeout/i.test(leadAfterTo.notificationLog?.activationEmailLastError || '') &&
          !leadAfterTo.notificationLog?.activationEmailSentAt
      );

      // 10c. Concurrent retry recovery -> only ONE succeeds (PROVIDER_ACCEPTED), other deduplicated, attempts=3
      emailCallCount = 0;
      emailBehavior = 'ACCEPT';
      const [c1, c2] = await Promise.all([triggerEmail(), triggerEmail()]);
      const leadAfterAccept = await JobAssistanceLead.findById(emailLead._id);
      const deliveryEntry = (leadAfterAccept.notificationLog?.emailDeliveries || []).find(
        (d) => d.notificationKey === 'ACTIVATION'
      );
      assert(
        'Concurrent email retry sends exactly once, stores PROVIDER_ACCEPTED + requestId (never DELIVERED)',
        emailCallCount === 1 &&
          [c1.sent, c2.sent].filter(Boolean).length === 1 &&
          leadAfterAccept.notificationLog?.activationEmailStatus === 'PROVIDER_ACCEPTED' &&
          Boolean(leadAfterAccept.notificationLog?.activationEmailSentAt) &&
          Boolean(leadAfterAccept.notificationLog?.activationEmailRequestId) &&
          deliveryEntry?.attempts === 3 &&
          deliveryEntry?.status === 'PROVIDER_ACCEPTED'
      );

      // 11. ZeptoMail Delivery & Bounce Webhook Integration
      const zmSecret = process.env.ZEPTO_WEBHOOK_SECRET;
      const signZeptoPayload = (rawBody, tsMs = Date.now()) => {
        const sigB64 = crypto.createHmac('sha256', zmSecret).update(rawBody).digest('base64');
        return `ts=${tsMs};s=${encodeURIComponent(sigB64)};s-algorithm=HmacSHA256`;
      };
      const sendZeptoWebhook = async (payloadObj, { signatureOverride, omitSignature, tsMs, rawOverride } = {}) => {
        if (payloadObj?.webhook_request_id) {
          createdZeptoEventIds.push(payloadObj.webhook_request_id);
        }
        const rawBody = rawOverride !== undefined ? rawOverride : JSON.stringify(payloadObj);
        const headers = { 'Content-Type': 'application/json' };
        if (!omitSignature) {
          headers['producer-signature'] = signatureOverride ?? signZeptoPayload(rawBody, tsMs);
        }
        const r = await fetch(`http://localhost:${PORT}/api/job-assistance/zeptomail/webhook`, {
          method: 'POST',
          headers,
          body: rawBody,
        });
        return { status: r.status, json: await r.json() };
      };

      const activationReqId = leadAfterAccept.notificationLog.activationEmailRequestId;

      // Also dispatch a second email (RENEWAL) on the SAME lead to test multi-email isolation
      const renewalDispatched = await deliverTrackedLeadNotification({
        leadId: emailLead._id,
        keyField: 'lastRenewalNotifiedPaymentId',
        keyValue: 'pay_zm_multi_1',
        notificationKey: 'RENEWAL:pay_zm_multi_1',
        notificationType: 'RENEWAL',
        recipientType: 'CANDIDATE',
        sendFn: () =>
          sendJobAssistanceRenewalEmail({
            name: emailLead.name,
            email: emailLead.email,
            subscriptionId: emailLead.razorpaySubscriptionId,
            paymentId: 'pay_zm_multi_1',
            amount: 299,
            paidCyclesCount: 2,
          }),
      });
      const renewalReqId = renewalDispatched.providerRequestId;

      // 11-verify. Legitimate signed connectivity verification returns 200 without creating DB records
      const zmEventCountBeforeVerify = await ZeptoMailWebhookEvent.countDocuments();
      const verifyEmptyObjRes = await sendZeptoWebhook({});
      const verifyZeroBodyRes = await sendZeptoWebhook(null, { rawOverride: '' });
      const verifyTestEventRes = await sendZeptoWebhook({
        event_name: ['verification'],
        event_message: [],
      });
      const unsignedPingRes = await sendZeptoWebhook({}, { omitSignature: true });
      const getWebhookRes = await fetch(`http://localhost:${PORT}/api/job-assistance/zeptomail/webhook`);
      const zmEventCountAfterVerify = await ZeptoMailWebhookEvent.countDocuments();
      assert(
        'ZeptoMail signed connectivity verification returns HTTP 200 with zero DB writes, while unsigned pings and GET remain rejected',
        verifyEmptyObjRes.status === 200 &&
          verifyEmptyObjRes.json?.verified === true &&
          verifyZeroBodyRes.status === 200 &&
          verifyZeroBodyRes.json?.verified === true &&
          verifyTestEventRes.status === 200 &&
          verifyTestEventRes.json?.verified === true &&
          unsignedPingRes.status === 401 &&
          getWebhookRes.status === 404 &&
          zmEventCountAfterVerify === zmEventCountBeforeVerify
      );

      // 11a. Missing & Invalid signature rejected (401)
      const missingSigZm = await sendZeptoWebhook(
        { event_name: ['delivered'], event_message: [{ request_id: activationReqId }] },
        { omitSignature: true }
      );
      const invalidSigZm = await sendZeptoWebhook(
        { event_name: ['delivered'], event_message: [{ request_id: activationReqId }] },
        { signatureOverride: 'ts=1796132000000;s=bad_signature;s-algorithm=HmacSHA256' }
      );
      const staleTsZm = await sendZeptoWebhook(
        { event_name: ['delivered'], event_message: [{ request_id: activationReqId }] },
        { tsMs: Date.now() - 20 * 60 * 1000 }
      );
      assert(
        'ZeptoMail webhook rejects missing, invalid, and expired signatures with HTTP 401',
        missingSigZm.status === 401 && invalidSigZm.status === 401 && staleTsZm.status === 401
      );

      // 11b. Malformed payload rejected (400)
      const malformedZm = await sendZeptoWebhook({ foo: 'bar' });
      const malformedDeliveryEmptyMsgZm = await sendZeptoWebhook({
        event_name: ['delivered'],
        event_message: [],
      });
      assert(
        'ZeptoMail webhook rejects malformed event payloads with HTTP 400',
        malformedZm.status === 400 && malformedDeliveryEmptyMsgZm.status === 400
      );

      // 11c. Unknown providerRequestId ignored safely
      const unknownReqZm = await sendZeptoWebhook({
        webhook_request_id: `zm_unknown_${Date.now()}`,
        event_name: ['delivered'],
        event_message: [{ request_id: 'unknown_zepto_req_xyz', email_info: { request_id: 'unknown_zepto_req_xyz' } }],
      });
      assert('ZeptoMail webhook safely ignores unknown providerRequestId', unknownReqZm.status === 200 && unknownReqZm.json.ignored === true);

      // 11d. Valid delivery event updates ACTIVATION to DELIVERED (and does NOT touch RENEWAL)
      const delivEvtId = `zm_deliv_${Date.now()}`;
      const delivTime = Date.now();
      const delivZm = await sendZeptoWebhook({
        webhook_request_id: delivEvtId,
        event_name: ['delivered'],
        event_message: [
          {
            request_id: activationReqId,
            email_info: { request_id: activationReqId, delivered_time: new Date(delivTime).toISOString() },
          },
        ],
      });
      const leadAfterDeliv = await JobAssistanceLead.findById(emailLead._id);
      const actAfterDeliv = leadAfterDeliv.notificationLog.emailDeliveries.find((d) => d.notificationKey === 'ACTIVATION');
      const renAfterDeliv = leadAfterDeliv.notificationLog.emailDeliveries.find((d) => d.notificationKey === 'RENEWAL:pay_zm_multi_1');
      assert(
        'ZeptoMail delivered event updates ACTIVATION -> DELIVERED without altering sibling RENEWAL notification',
        delivZm.status === 200 &&
          leadAfterDeliv.notificationLog.activationEmailStatus === 'DELIVERED' &&
          actAfterDeliv?.status === 'DELIVERED' &&
          Boolean(actAfterDeliv?.deliveredAt) &&
          renAfterDeliv?.status === 'PROVIDER_ACCEPTED'
      );

      // 11e. Duplicate delivery event is idempotent
      const dupDelivZm = await sendZeptoWebhook({
        webhook_request_id: delivEvtId,
        event_name: ['delivered'],
        event_message: [{ request_id: activationReqId }],
      });
      assert('Duplicate ZeptoMail delivery event returns idempotent duplicate:true', dupDelivZm.json.duplicate === true);

      // 11f. Bounce event arriving AFTER delivery is blocked (preserves DELIVERED + records eventHistory)
      const lateBounceZm = await sendZeptoWebhook({
        webhook_request_id: `zm_late_bounce_${Date.now()}`,
        event_name: ['hardbounce'],
        event_message: [
          {
            request_id: activationReqId,
            bounce_details: { type: 'Hard bounce', reason: 'Late delayed bounce', code: '5.1.1' },
          },
        ],
      });
      const leadAfterLateBounce = await JobAssistanceLead.findById(emailLead._id);
      const actAfterLateBounce = leadAfterLateBounce.notificationLog.emailDeliveries.find((d) => d.notificationKey === 'ACTIVATION');
      assert(
        'Late bounce after DELIVERED does not overwrite DELIVERED and records audit history',
        lateBounceZm.status === 200 &&
          actAfterLateBounce?.status === 'DELIVERED' &&
          actAfterLateBounce?.eventHistory?.some((h) => h.ignoredReason)
      );

      // 11g. Valid hardbounce event on RENEWAL email transitions PROVIDER_ACCEPTED -> BOUNCED, duplicate bounce is idempotent, and late delivered after bounce is blocked
      const bounceEvtId = `zm_bounce_ren_${Date.now()}`;
      const bounceRes = await sendZeptoWebhook({
        webhook_request_id: bounceEvtId,
        event_name: ['hardbounce'],
        event_message: [
          {
            request_id: renewalReqId,
            email_info: { request_id: renewalReqId, bounced_time: new Date(Date.now() + 1000).toISOString() },
            bounce_details: { type: 'Hard bounce', reason: 'Mailbox does not exist', code: '5.1.1' },
          },
        ],
      });
      const dupBounceRes = await sendZeptoWebhook({
        webhook_request_id: bounceEvtId,
        event_name: ['hardbounce'],
        event_message: [{ request_id: renewalReqId }],
      });
      const delivAfterBounceRes = await sendZeptoWebhook({
        webhook_request_id: `zm_deliv_after_bounce_${Date.now()}`,
        event_name: ['delivered'],
        event_message: [
          {
            request_id: renewalReqId,
            email_info: { request_id: renewalReqId, delivered_time: new Date(Date.now() + 2000).toISOString() },
          },
        ],
      });
      const leadAfterRenBounce = await JobAssistanceLead.findById(emailLead._id);
      const renAfterBounce = leadAfterRenBounce.notificationLog.emailDeliveries.find((d) => d.notificationKey === 'RENEWAL:pay_zm_multi_1');
      assert(
        'ZeptoMail hardbounce sets BOUNCED, duplicate bounce is idempotent, and late delivered after BOUNCED is blocked',
        bounceRes.status === 200 &&
          dupBounceRes.json.duplicate === true &&
          delivAfterBounceRes.status === 200 &&
          renAfterBounce?.status === 'BOUNCED' &&
          renAfterBounce?.lastError === 'Mailbox does not exist' &&
          renAfterBounce?.bounceCode === '5.1.1' &&
          leadAfterRenBounce.notificationLog.activationEmailStatus === 'DELIVERED'
      );

      // 11h. Concurrent ZeptoMail webhook delivery on softbounce -> retry recovery (DELIVERED) & provider retry on FAILED webhook event
      const retryLead = await JobAssistanceLead.create({
        name: 'Zepto Retry User',
        email: 'zepto.retry@smven.com',
        phone: '+919876543266',
        workingProfile: 'Engineer',
        experience: '1–3 years',
        paymentPlan: 'MONTHLY_AUTOPAY',
        paymentStatus: 'PAID',
        subscriptionStatus: 'ACTIVE',
        razorpaySubscriptionId: `sub_zm_retry_${Date.now()}`,
      });
      createdLeadIds.push(retryLead._id.toString());
      const thirdEmail = await deliverTrackedLeadNotification({
        leadId: retryLead._id,
        flagField: 'activationEmailSentAt',
        notificationKey: 'ACTIVATION',
        notificationType: 'ACTIVATION',
        recipientType: 'CANDIDATE',
        sendFn: () =>
          sendJobAssistanceConfirmationEmail({
            name: retryLead.name,
            email: retryLead.email,
            subscriptionId: retryLead.razorpaySubscriptionId,
            amount: 299,
          }),
      });
      const thirdReqId = thirdEmail.providerRequestId;
      const softEvtId = `zm_soft_${Date.now()}`;
      const [cZm1, cZm2] = await Promise.all([
        sendZeptoWebhook({
          webhook_request_id: softEvtId,
          event_name: ['softbounce'],
          event_message: [{ request_id: thirdReqId, bounce_details: { type: 'Soft bounce', reason: 'Mailbox full' } }],
        }),
        sendZeptoWebhook({
          webhook_request_id: softEvtId,
          event_name: ['softbounce'],
          event_message: [{ request_id: thirdReqId, bounce_details: { type: 'Soft bounce', reason: 'Mailbox full' } }],
        }),
      ]);
      const statusesConcZm = [cZm1.status, cZm2.status].sort();
      const leadAfterSoft = await JobAssistanceLead.findById(retryLead._id);
      assert(
        'Concurrent ZeptoMail softbounce handles atomically and sets FAILED',
        (statusesConcZm.includes(200)) &&
          leadAfterSoft.notificationLog.activationEmailStatus === 'FAILED'
      );

      // Simulate failed webhook record recovery when ZeptoMail retries the same webhook_request_id
      const failedZmEvtId = `zm_retry_recov_${Date.now()}`;
      createdZeptoEventIds.push(failedZmEvtId);
      await ZeptoMailWebhookEvent.create({
        eventId: failedZmEvtId,
        event: 'delivered',
        providerRequestId: thirdReqId,
        status: 'FAILED',
      });
      const retryZmRes = await sendZeptoWebhook({
        webhook_request_id: failedZmEvtId,
        event_name: ['delivered'],
        event_message: [{ request_id: thirdReqId, email_info: { request_id: thirdReqId, delivered_time: new Date(Date.now() + 5000).toISOString() } }],
      });
      const leadAfterRecover = await JobAssistanceLead.findById(retryLead._id);
      assert(
        'Provider retry on previously FAILED webhook event reclaims & recovers FAILED -> DELIVERED',
        retryZmRes.status === 200 &&
          leadAfterRecover.notificationLog.activationEmailStatus === 'DELIVERED'
      );
    }

    // 12. Accountless Email+OTP Subscription Management End-to-End Suite
    {
      const manageEmail = 'manage.portal@smven.com';
      const managePhoneE164 = '+919876543255';
      const otherEmail = 'other.subscriber@smven.com';
      const expOtpKey = `ja_manage_email:${manageEmail}`;
      createdOtpContacts.push(expOtpKey, `ja_manage_email:${otherEmail}`);

      // Create historical CANCELLED + current ACTIVE subscription for the same subscriber email
      const histLead = await JobAssistanceLead.create({
        name: 'Manage Portal User',
        email: manageEmail,
        phone: managePhoneE164,
        workingProfile: 'DevOps Engineer',
        experience: '3–5 years',
        paymentPlan: 'MONTHLY_AUTOPAY',
        paymentStatus: 'PAID',
        subscriptionStatus: 'CANCELLED',
        razorpayPlanId: process.env.RAZORPAY_JOB_ASSISTANCE_PLAN_ID,
        razorpaySubscriptionId: `sub_hist_${Date.now()}`,
        paidCyclesCount: 2,
        cancelledAt: new Date(Date.now() - 86400 * 1000 * 35),
      });
      createdLeadIds.push(histLead._id.toString());

      const currSubId = `sub_curr_manage_${Date.now()}`;
      mockSubscriptionStore.set(currSubId, {
        id: currSubId,
        entity: 'subscription',
        plan_id: process.env.RAZORPAY_JOB_ASSISTANCE_PLAN_ID,
        status: 'active',
        total_count: 120,
        paid_count: 1,
        current_start: Math.floor(Date.now() / 1000),
        current_end: Math.floor(Date.now() / 1000) + 30 * 86400,
        charge_at: Math.floor(Date.now() / 1000) + 30 * 86400,
        has_scheduled_changes: false,
      });
      const currLead = await JobAssistanceLead.create({
        name: 'Manage Portal User',
        email: manageEmail,
        phone: managePhoneE164,
        workingProfile: 'DevOps Engineer',
        experience: '3–5 years',
        paymentPlan: 'MONTHLY_AUTOPAY',
        paymentStatus: 'PAID',
        subscriptionStatus: 'ACTIVE',
        razorpayPlanId: process.env.RAZORPAY_JOB_ASSISTANCE_PLAN_ID,
        razorpaySubscriptionId: currSubId,
        paidCyclesCount: 1,
        paidThroughAt: new Date(Date.now() + 30 * 86400 * 1000),
        currentPeriodEnd: new Date(Date.now() + 30 * 86400 * 1000),
        nextBillingAt: new Date(Date.now() + 30 * 86400 * 1000),
        paymentHistory: [
          {
            razorpayPaymentId: `pay_manage_hist_${Date.now()}`,
            razorpaySubscriptionId: currSubId,
            baseAmount: 253.39,
            gstRate: 18,
            gstAmount: 45.61,
            amount: 299,
            amountPaise: 29900,
            currency: 'INR',
            status: 'CAPTURED',
            paymentType: 'INITIAL',
            billingCycle: 1,
            paidAt: new Date(),
          },
        ],
      });
      createdLeadIds.push(currLead._id.toString());

      // 12a. Unknown email receives generic response & NEVER sends ZeptoMail OTP (no enumeration)
      const countBeforeUnknown = sentManageEmailOtps.length;
      const unknownLookupRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'unknown.person@smven.com' }),
      });
      const unknownLookupJson = await unknownLookupRes.json();

      // 12b. Registered email receives Email OTP via ZeptoMail without exposing OTP or PII
      const knownLookupRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: '  Manage.Portal@smven.com  ' }),
      });
      const knownLookupJson = await knownLookupRes.json();
      assert(
        'Unknown vs Registered email lookup return identical non-enumerating 200 and Email OTP sends ONLY to registered email',
        unknownLookupRes.status === 200 &&
          knownLookupRes.status === 200 &&
          unknownLookupJson.message === knownLookupJson.message &&
          !('otp' in knownLookupJson) &&
          sentManageEmailOtps.length === countBeforeUnknown + 1 &&
          sentManageEmailOtps[sentManageEmailOtps.length - 1].email === manageEmail
      );

      // 12c. OTP sent to email A cannot verify email B
      const otpForManageEmail = sentManageEmailOtps[sentManageEmailOtps.length - 1].otp;
      const crossEmailOtpRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: otherEmail, otp: otpForManageEmail }),
      });
      assert('OTP sent to one email cannot verify a different email address', crossEmailOtpRes.status === 400);

      // 12d. Incorrect OTP & 5th-attempt lockout -> 400 then 429 + deletes OTP
      const wrong1 = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: manageEmail, otp: '000001' }),
      });
      assert('Incorrect Email OTP rejected with HTTP 400', wrong1.status === 400);

      for (let i = 0; i < 3; i += 1) {
        await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/verify-otp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: manageEmail, otp: '000002' }),
        });
      }
      const wrong5 = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: manageEmail, otp: '000003' }),
      });
      assert('5th invalid Email OTP triggers brute-force lockout HTTP 429 and deletes OTP', wrong5.status === 429);

      // 12e. Expired OTP rejected with HTTP 400
      await OTP.create({
        contact: expOtpKey,
        channel: 'email',
        otp: '654321',
        expiresAt: new Date(Date.now() - 60 * 1000),
      });
      const expVerifyRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: manageEmail, otp: '654321' }),
      });
      assert('Expired Email OTP rejected with HTTP 400', expVerifyRes.status === 400);

      // 12f. Fresh OTP verification issues 15m scoped manageToken & returns multiple historical subscriptions + masked email
      const freshOtp = '778899';
      await OTP.create({
        contact: expOtpKey,
        channel: 'email',
        otp: freshOtp,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });
      const verifyManageRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: manageEmail, otp: freshOtp }),
      });
      const verifyManageJson = await verifyManageRes.json();
      const decodedManageToken = jwt.verify(verifyManageJson.manageToken, jwtSecret);
      assert(
        'Valid Email OTP issues scoped manageToken, masks email, and returns historical subscriptions',
        verifyManageRes.status === 200 &&
          Boolean(verifyManageJson.manageToken) &&
          decodedManageToken.purpose === 'job_assistance_manage' &&
          verifyManageJson.candidate?.maskedEmail === 'm***l@smven.com' &&
          verifyManageJson.subscriptions?.length === 2
      );
      const manageToken = verifyManageJson.manageToken;

      // 12g. Token retrieval, token expiry, & unauthorized cross-customer cancellation
      const tokenLookupRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${manageToken}` },
        body: JSON.stringify({}),
      });
      assert('Authenticated subscription lookup with manageToken returns HTTP 200', tokenLookupRes.status === 200);

      const expiredManageToken = jwt.sign(
        { contact: manageEmail, verifiedAt: Date.now() - 3600000, purpose: 'job_assistance_manage' },
        jwtSecret,
        { expiresIn: '1ms' }
      );
      await new Promise((r) => setTimeout(r, 10));
      const expTokenRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/lookup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${expiredManageToken}` },
        body: JSON.stringify({}),
      });
      assert('Expired manageToken rejected with HTTP 401', expTokenRes.status === 401);

      const otherUserToken = jwt.sign(
        { contact: otherEmail, verifiedAt: Date.now(), purpose: 'job_assistance_manage' },
        jwtSecret,
        { expiresIn: '15m' }
      );
      const crossUserCancelRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherUserToken}` },
        body: JSON.stringify({ subscriptionId: currSubId, cancelImmediately: true }),
      });
      assert('Cross-customer subscription cancellation rejected with HTTP 403', crossUserCancelRes.status === 403);

      // 12h. End-of-cycle cancellation -> Duplicate idempotent cancellation -> Immediate cancellation
      const cycleEndCancelRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${manageToken}` },
        body: JSON.stringify({ subscriptionId: currSubId, cancelImmediately: false }),
      });
      const cycleEndJson = await cycleEndCancelRes.json();

      const dupCycleCancelRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${manageToken}` },
        body: JSON.stringify({ subscriptionId: currSubId, cancelImmediately: false }),
      });
      const dupCycleJson = await dupCycleCancelRes.json();

      const immCancelRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${manageToken}` },
        body: JSON.stringify({ subscriptionId: currSubId, cancelImmediately: true }),
      });
      const immJson = await immCancelRes.json();

      const dupImmCancelRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${manageToken}` },
        body: JSON.stringify({ subscriptionId: currSubId, cancelImmediately: true }),
      });
      const dupImmJson = await dupImmCancelRes.json();

      assert(
        'Cycle-end cancel, idempotent duplicate cancel, and immediate cancel work cleanly',
        cycleEndCancelRes.status === 200 &&
          cycleEndJson.lead?.cancelAtCycleEnd === true &&
          dupCycleCancelRes.status === 200 &&
          dupCycleJson.idempotent === true &&
          immCancelRes.status === 200 &&
          immJson.lead?.subscriptionStatus === 'CANCELLED' &&
          dupImmCancelRes.status === 200 &&
          dupImmJson.alreadyCancelled === true
      );

      // 12i. Existing registration Email OTP verification flow (/api/verify-otp -> /register) remains unaffected
      const regEmailOtpContact = 'reg.email.otp@smven.com';
      createdOtpContacts.push(regEmailOtpContact);
      await OTP.create({
        contact: regEmailOtpContact,
        channel: 'email',
        otp: '246810',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });
      const regVerifyOtpRes = await fetch(`http://localhost:${PORT}/api/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact: regEmailOtpContact, otp: '246810' }),
      });
      const regVerifyOtpJson = await regVerifyOtpRes.json();
      await Student.deleteOne({ email: regEmailOtpContact });
      assert(
        'Existing registration Email OTP flow (/api/verify-otp) remains unaffected',
        regVerifyOtpRes.status === 200 &&
          regVerifyOtpJson.success === true &&
          regVerifyOtpJson.verifiedContact === regEmailOtpContact &&
          Boolean(regVerifyOtpJson.verificationToken)
      );

      // 12j. Verify all Job Assistance candidate emails (confirmation, renewal, failed, cancelled, Email OTP) display clickable HTTPS SMVEN logo & ₹299 GST-inclusive pricing
      await sendJobAssistancePaymentFailedEmail({
        name: 'Manage Portal User',
        email: manageEmail,
        subscriptionId: currSubId,
        subscriptionStatus: 'PENDING',
        amount: 299,
        failureReason: 'Test payment failure reason',
      });
      const hasAllFiveTypes = capturedCandidateEmailHtml.length >= 5;
      const allHaveBrandLogo = capturedCandidateEmailHtml.every(
        (item) =>
          item.html.includes('href="https://smven.com/"') &&
          item.html.includes('src="https://smven.com/Logo.1.png"') &&
          item.html.includes('alt="Smart Mate Ventures (SMVEN) Logo"') &&
          item.html.includes('299') &&
          !item.html.includes('352.82')
      );
      assert(
        'All Job Assistance candidate emails (activation, renewal, failed, cancelled, OTP) include clickable HTTPS SMVEN logo and ₹299 GST-inclusive pricing',
        hasAllFiveTypes && allHaveBrandLogo
      );

      // 12k. IP Rate limiting check on manage Email OTP endpoint
      let saw429RateLimit = false;
      for (let i = 0; i < 12; i += 1) {
        const rlRes = await fetch(`http://localhost:${PORT}/api/job-assistance/subscription/lookup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'unknown.person@smven.com' }),
        });
        if (rlRes.status === 429) {
          saw429RateLimit = true;
          break;
        }
      }
      assert('Rate limiting enforces HTTP 429 on excessive Email OTP lookup bursts', saw429RateLimit);
    }

    // Cleanup
    for (const id of createdLeadIds) {
      await JobAssistanceLead.findByIdAndDelete(id);
    }
    if (createdEventIds.length > 0) {
      await JobAssistanceWebhookEvent.deleteMany({ eventId: { $in: createdEventIds } });
    }
    if (createdZeptoEventIds.length > 0) {
      await ZeptoMailWebhookEvent.deleteMany({ eventId: { $in: createdZeptoEventIds } });
    }
    if (createdOtpContacts.length > 0) {
      await OTP.deleteMany({ contact: { $in: createdOtpContacts } });
    }
  } finally {
    setJobAssistanceEmailSenderForTesting(null);
    setRazorpayClientForTesting(null);
    await new Promise((resolve) => server.close(resolve));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }

  console.log('\n====================================================');
  if (allPassed) {
    console.log('✓ ALL JOB ASSISTANCE SUBSCRIPTION INTEGRATION TESTS PASSED!');
  } else {
    console.error('✗ SOME JOB ASSISTANCE SUBSCRIPTION TESTS FAILED!');
    process.exit(1);
  }
  console.log('====================================================\n');
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
