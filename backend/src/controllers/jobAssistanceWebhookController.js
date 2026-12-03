import crypto from "crypto";
import JobAssistanceLead from "../models/JobAssistanceLead.js";
import JobAssistanceWebhookEvent from "../models/JobAssistanceWebhookEvent.js";
import {
  sendJobAssistanceConfirmationEmail,
  sendJobAssistanceRenewalEmail,
  sendJobAssistancePaymentFailedEmail,
  sendJobAssistanceCancelledEmail,
  sendJobAssistanceAdminEmail,
} from "../services/emailService.js";
import {
  JOB_ASSISTANCE_BASE_PRICE_INR,
  JOB_ASSISTANCE_GST_RATE,
  JOB_ASSISTANCE_GST_INR,
  JOB_ASSISTANCE_PRICE_INR,
  JOB_ASSISTANCE_PRICE_PAISE,
  resolveLeadPricingBreakdown,
  getRazorpayClient,
  hasConfirmedFullPayment,
  verifyWebhookSignature,
  applyRazorpaySubscriptionFields,
  upsertPaymentHistoryEntry,
  retryOnVersionConflict,
  generateReceiptNumber,
  unixToDate,
} from "../services/jobAssistanceSubscriptionService.js";
import { deliverTrackedLeadNotification } from "../services/jobAssistanceNotificationService.js";

const PROCESSING_LOCK_TTL_MS = 2 * 60 * 1000; // Reclaim abandoned PROCESSING lock after 2 minutes

function deriveFallbackEventId(body, rawBody) {
  const event = body?.event || "unknown";
  const createdAt = body?.created_at || "";
  const subId = body?.payload?.subscription?.entity?.id || "";
  const payId = body?.payload?.payment?.entity?.id || "";
  const hash = crypto
    .createHash("sha256")
    .update(rawBody || JSON.stringify(body || {}))
    .digest("hex")
    .slice(0, 16);
  return `derived_${event}_${subId || payId || "na"}_${createdAt}_${hash}`;
}

async function findCorrelatedLead({
  subscriptionId,
  paymentId,
  invoiceId,
  orderId,
  notesLeadId,
  serviceNote,
}) {
  if (subscriptionId) {
    const bySub = await JobAssistanceLead.findOne({ razorpaySubscriptionId: subscriptionId });
    if (bySub) {
      return {
        lead: bySub,
        resolvedSubscriptionId: bySub.razorpaySubscriptionId,
        resolvedInvoiceId: invoiceId,
        correlationSource: "SUBSCRIPTION_ID",
      };
    }
  }

  if (notesLeadId && (!serviceNote || serviceNote === "job-assistance")) {
    try {
      const byId = await JobAssistanceLead.findById(notesLeadId);
      if (byId && byId.paymentPlan === "MONTHLY_AUTOPAY") {
        if (subscriptionId && byId.razorpaySubscriptionId && byId.razorpaySubscriptionId !== subscriptionId) {
          return {
            lead: null,
            mismatchReason: "Webhook subscription_id does not match correlated lead subscription.",
          };
        }
        return {
          lead: byId,
          resolvedSubscriptionId: byId.razorpaySubscriptionId || subscriptionId,
          resolvedInvoiceId: invoiceId,
          correlationSource: "NOTES_LEAD_ID",
        };
      }
    } catch {
      // ignore invalid ObjectId notes
    }
  }

  if (paymentId) {
    const byPayment = await JobAssistanceLead.findOne({
      paymentPlan: "MONTHLY_AUTOPAY",
      $or: [
        { razorpayPaymentId: paymentId },
        { "paymentHistory.razorpayPaymentId": paymentId },
      ],
    });
    if (byPayment) {
      if (
        subscriptionId &&
        byPayment.razorpaySubscriptionId &&
        byPayment.razorpaySubscriptionId !== subscriptionId
      ) {
        return {
          lead: null,
          mismatchReason: "Payment webhook subscription_id does not match stored lead subscription.",
        };
      }
      return {
        lead: byPayment,
        resolvedSubscriptionId: byPayment.razorpaySubscriptionId,
        resolvedInvoiceId: invoiceId,
        correlationSource: "PAYMENT_ID",
      };
    }
  }

  if (invoiceId) {
    const byInvoice = await JobAssistanceLead.findOne({
      paymentPlan: "MONTHLY_AUTOPAY",
      $or: [
        { razorpayInvoiceId: invoiceId },
        { "paymentHistory.razorpayInvoiceId": invoiceId },
      ],
    });
    if (byInvoice) {
      if (
        subscriptionId &&
        byInvoice.razorpaySubscriptionId &&
        byInvoice.razorpaySubscriptionId !== subscriptionId
      ) {
        return {
          lead: null,
          mismatchReason: "Invoice webhook subscription_id does not match stored lead subscription.",
        };
      }
      return {
        lead: byInvoice,
        resolvedSubscriptionId: byInvoice.razorpaySubscriptionId,
        resolvedInvoiceId: invoiceId,
        correlationSource: "INVOICE_ID",
      };
    }

    // Fallback: query Razorpay Invoice API to resolve authoritative subscription_id for Job Assistance invoices
    const { client: razorpay } = getRazorpayClient();
    if (razorpay?.invoices?.fetch) {
      try {
        const rzpInvoice = await razorpay.invoices.fetch(invoiceId);
        const invSubId = rzpInvoice?.subscription_id;
        if (invSubId) {
          if (paymentId && rzpInvoice.payment_id && rzpInvoice.payment_id !== paymentId) {
            return {
              lead: null,
              mismatchReason: "Invoice payment_id does not match webhook payment_id.",
            };
          }
          if (orderId && rzpInvoice.order_id && rzpInvoice.order_id !== orderId) {
            return {
              lead: null,
              mismatchReason: "Invoice order_id does not match webhook order_id.",
            };
          }
          const byInvSub = await JobAssistanceLead.findOne({
            razorpaySubscriptionId: invSubId,
            paymentPlan: "MONTHLY_AUTOPAY",
          });
          if (byInvSub) {
            return {
              lead: byInvSub,
              resolvedSubscriptionId: invSubId,
              resolvedInvoiceId: rzpInvoice.id || invoiceId,
              correlationSource: "RAZORPAY_INVOICE_LOOKUP",
            };
          }
        }
      } catch (invErr) {
        console.warn(`⚠️ [JA Webhook] Razorpay invoice lookup warning (${invoiceId}):`, invErr.message);
      }
    }
  }

  return { lead: null };
}

/**
 * Atomically claims a Razorpay webhook event for processing.
 * Prevents concurrent PROCESSING execution while permitting retry of FAILED or stale-locked events.
 */
async function claimWebhookEventAtomically({
  eventId,
  eventName,
  subscriptionId,
  paymentId,
  eventCreatedAt,
}) {
  const now = new Date();
  const lockCutoff = new Date(Date.now() - PROCESSING_LOCK_TTL_MS);
  const processingToken = crypto.randomUUID();

  // Step 1: Attempt atomic reclaim if event previously FAILED or its PROCESSING lock expired
  const reclaimed = await JobAssistanceWebhookEvent.findOneAndUpdate(
    {
      eventId,
      $or: [
        { status: "FAILED" },
        { status: "PROCESSING", processingStartedAt: { $lt: lockCutoff } },
      ],
    },
    {
      $set: {
        status: "PROCESSING",
        processingToken,
        processingStartedAt: now,
        errorMessage: null,
      },
    },
    { new: true }
  );

  if (reclaimed) {
    return { action: "CLAIMED", eventRecord: reclaimed, processingToken };
  }

  // Step 2: Attempt atomic initial insert for a brand-new eventId
  try {
    const created = await JobAssistanceWebhookEvent.create({
      eventId,
      event: eventName,
      subscriptionId,
      paymentId,
      eventCreatedAt,
      status: "PROCESSING",
      processingToken,
      processingStartedAt: now,
    });
    return { action: "CLAIMED", eventRecord: created, processingToken };
  } catch (err) {
    if (err?.code !== 11000) {
      throw err;
    }

    const existing = await JobAssistanceWebhookEvent.findOne({ eventId });
    if (existing && (existing.status === "PROCESSED" || existing.status === "IGNORED")) {
      return { action: "DUPLICATE_DONE", eventRecord: existing };
    }

    return { action: "CONCURRENT_PROCESSING", eventRecord: existing };
  }
}

/**
 * @desc    Dedicated Razorpay Webhook Handler for Job Assistance Subscriptions
 * @route   POST /api/job-assistance/webhook
 * @access  Public (Verified via HMAC-SHA256 using raw request body)
 */
export const handleJobAssistanceWebhook = async (req, res) => {
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  const signature = req.headers["x-razorpay-signature"];
  const rawBody = req.rawBody;

  if (!webhookSecret) {
    console.error("❌ [JA Webhook] RAZORPAY_WEBHOOK_SECRET is not configured.");
    return res.status(500).json({
      success: false,
      message: "Webhook secret is not configured.",
    });
  }

  if (!signature || !rawBody) {
    return res.status(400).json({
      success: false,
      message: "Missing webhook signature or raw request body.",
    });
  }

  const isSignatureValid = verifyWebhookSignature({
    rawBody,
    signature,
    webhookSecret,
  });

  if (!isSignatureValid) {
    console.error("❌ [JA Webhook] Invalid webhook signature rejected.");
    return res.status(400).json({
      success: false,
      message: "Invalid webhook signature.",
    });
  }

  const body = req.body || {};
  const eventName = body.event || "";
  const eventCreatedAt = typeof body.created_at === "number" ? body.created_at : undefined;
  const payload = body.payload || {};
  const subscriptionEntity = payload.subscription?.entity || null;
  const paymentEntity = payload.payment?.entity || null;
  const invoiceEntity = payload.invoice?.entity || null;

  const headerEventId = String(req.headers["x-razorpay-event-id"] || "").trim();
  const eventId = headerEventId || deriveFallbackEventId(body, rawBody);

  const subscriptionId =
    subscriptionEntity?.id ||
    paymentEntity?.subscription_id ||
    invoiceEntity?.subscription_id ||
    undefined;
  const paymentId = paymentEntity?.id || undefined;
  const invoiceId = paymentEntity?.invoice_id || invoiceEntity?.id || undefined;
  const orderId = paymentEntity?.order_id || invoiceEntity?.order_id || undefined;
  const notesLeadId = subscriptionEntity?.notes?.leadId || paymentEntity?.notes?.leadId || undefined;
  const serviceNote = subscriptionEntity?.notes?.service || paymentEntity?.notes?.service || undefined;

  let claimResult;
  try {
    claimResult = await claimWebhookEventAtomically({
      eventId,
      eventName,
      subscriptionId,
      paymentId,
      eventCreatedAt,
    });
  } catch (claimErr) {
    console.error("❌ [JA Webhook] Error claiming webhook event:", claimErr.message);
    return res.status(500).json({ success: false, message: "Internal webhook claim error." });
  }

  if (claimResult.action === "DUPLICATE_DONE") {
    return res.status(200).json({
      success: true,
      duplicate: true,
      message: "Webhook event already processed.",
    });
  }

  if (claimResult.action === "CONCURRENT_PROCESSING") {
    // Return 409 so Razorpay retries if the other in-flight worker unexpectedly terminates
    return res.status(409).json({
      success: false,
      retryable: true,
      message: "Webhook event is currently being processed.",
    });
  }

  const { eventRecord, processingToken } = claimResult;

  try {
    const correlation = await findCorrelatedLead({
      subscriptionId,
      paymentId,
      invoiceId,
      orderId,
      notesLeadId,
      serviceNote,
    });

    const initialLead = correlation?.lead || null;
    const resolvedSubscriptionId = correlation?.resolvedSubscriptionId || subscriptionId;
    const resolvedInvoiceId = correlation?.resolvedInvoiceId || invoiceId;

    if (!initialLead) {
      await JobAssistanceWebhookEvent.findOneAndUpdate(
        { _id: eventRecord._id, processingToken },
        {
          $set: {
            status: "IGNORED",
            processedAt: new Date(),
            ...(correlation?.mismatchReason ? { errorMessage: correlation.mismatchReason } : {}),
          },
        }
      );
      return res.status(200).json({
        success: true,
        ignored: true,
        message: correlation?.mismatchReason || "No matching Job Assistance subscription found for event.",
      });
    }

    const paymentAmountPaise = Number(paymentEntity?.amount || 0);
    const effectiveAmountPaise = paymentAmountPaise > 0 ? paymentAmountPaise : JOB_ASSISTANCE_PRICE_PAISE;
    const paymentAmountInr = Number((effectiveAmountPaise / 100).toFixed(2));
    const safeMethod = paymentEntity?.method || undefined;

    // Context collected during optimistic-concurrency save to dispatch atomic email notifications afterward
    let postSaveNotificationAction = null;
    let ignoredValidationReason = null;

    const savedLead = await retryOnVersionConflict(async () => {
      const lead = await JobAssistanceLead.findById(initialLead._id);
      if (!lead) throw new Error("Correlated Job Assistance lead disappeared during processing.");

      postSaveNotificationAction = null;
      ignoredValidationReason = null;
      const now = new Date();
      const expectedChargePaise =
        Number(lead.amountPaise) > 0 ? Number(lead.amountPaise) : JOB_ASSISTANCE_PRICE_PAISE;
      const fullChargePricing =
        effectiveAmountPaise === JOB_ASSISTANCE_PRICE_PAISE
          ? {
              baseAmount: JOB_ASSISTANCE_BASE_PRICE_INR,
              gstRate: JOB_ASSISTANCE_GST_RATE,
              gstAmount: JOB_ASSISTANCE_GST_INR,
            }
          : {};

      const isStrictlyOlder =
        typeof eventCreatedAt === "number" &&
        typeof lead.lastWebhookEventCreatedAt === "number" &&
        eventCreatedAt < lead.lastWebhookEventCreatedAt;

      const isSameSecond =
        typeof eventCreatedAt === "number" &&
        typeof lead.lastWebhookEventCreatedAt === "number" &&
        eventCreatedAt === lead.lastWebhookEventCreatedAt;

      switch (eventName) {
        case "subscription.authenticated": {
          if (!isStrictlyOlder && subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity);
            if (!lead.subscriptionAuthenticatedAt) {
              lead.subscriptionAuthenticatedAt = now;
            }
            if (lead.subscriptionStatus === "CREATED") {
              lead.subscriptionStatus = "AUTHENTICATED";
            }
          }
          if (paymentEntity?.id) {
            const isCaptured = paymentEntity.status === "captured";
            const isFullInitialCharge = isCaptured && paymentAmountPaise === expectedChargePaise;
            upsertPaymentHistoryEntry(lead, {
              razorpayPaymentId: paymentEntity.id,
              razorpayInvoiceId: paymentEntity.invoice_id || invoiceEntity?.id,
              razorpaySubscriptionId: subscriptionId,
              ...(isFullInitialCharge ? fullChargePricing : {}),
              amount: paymentAmountInr,
              amountPaise: effectiveAmountPaise,
              currency: paymentEntity.currency || "INR",
              status: isCaptured ? "CAPTURED" : "AUTHORIZED",
              paymentType: isFullInitialCharge ? "INITIAL" : "AUTH",
              billingCycle: isFullInitialCharge ? Math.max(1, subscriptionEntity?.paid_count || 1) : 0,
              method: safeMethod,
              paidAt: unixToDate(paymentEntity.created_at) || now,
              webhookEventId: eventId,
            });
            if (isFullInitialCharge) {
              lead.paymentStatus = "PAID";
              lead.lastPaymentStatus = "CAPTURED";
              lead.lastPaymentAt = unixToDate(paymentEntity.created_at) || now;
              if (!lead.paymentDate) lead.paymentDate = lead.lastPaymentAt;
              if (subscriptionEntity?.current_end) {
                const paidEnd = unixToDate(subscriptionEntity.current_end);
                if (paidEnd) lead.paidThroughAt = paidEnd;
              }
            }
          }
          break;
        }

        case "subscription.activated": {
          const allowActivateRecovery = !isStrictlyOlder && !(isSameSecond && ["HALTED", "CANCELLED"].includes(lead.subscriptionStatus));
          const payloadPaymentCaptured =
            Boolean(paymentEntity?.id) &&
            paymentEntity.status === "captured" &&
            Number(paymentEntity.amount || 0) === expectedChargePaise &&
            (!paymentEntity.currency || paymentEntity.currency === "INR");
          const hasPaidCycle =
            hasConfirmedFullPayment(lead, subscriptionEntity, { allowRzpPaidCount: false }) ||
            payloadPaymentCaptured;

          if (allowActivateRecovery && subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity, {
              allowRecovery:
                hasPaidCycle && !["CANCELLED", "COMPLETED", "EXPIRED"].includes(lead.subscriptionStatus),
              advancePaidThrough: hasPaidCycle,
              paymentConfirmed: hasPaidCycle,
              allowRzpPaidCount: false,
            });
            if (!["CANCELLED", "COMPLETED", "EXPIRED"].includes(lead.subscriptionStatus)) {
              if (hasPaidCycle) {
                lead.subscriptionStatus = "ACTIVE";
                lead.failureReason = undefined;
                if (!lead.subscriptionStartedAt) lead.subscriptionStartedAt = now;
              } else if (lead.subscriptionStatus === "CREATED") {
                // Never promote ACTIVE or PAID solely from subscription.activated before payment capture is verified
                lead.subscriptionStatus = "AUTHENTICATED";
              }
            }
          }

          if (hasPaidCycle) {
            lead.paymentStatus = "PAID";
            if (!lead.receiptNumber) lead.receiptNumber = generateReceiptNumber(lead._id);
            if (!lead.paymentDate) lead.paymentDate = now;
            if (resolvedInvoiceId && !lead.razorpayInvoiceId) lead.razorpayInvoiceId = resolvedInvoiceId;
            postSaveNotificationAction = { type: "ACTIVATION" };
          }
          break;
        }

        case "subscription.charged": {
          const paidAt = unixToDate(paymentEntity?.created_at) || now;
          const allowChargeRecovery = !isStrictlyOlder;
          const currencyValid = !paymentEntity?.currency || paymentEntity.currency === "INR";
          const statusValid = !paymentEntity?.status || paymentEntity.status === "captured";
          const hasFullCharge =
            currencyValid &&
            statusValid &&
            (!paymentEntity || paymentAmountPaise === expectedChargePaise);

          if (!currencyValid || (paymentEntity && paymentAmountPaise !== expectedChargePaise)) {
            ignoredValidationReason = `Subscription charge payment failed currency or ₹${(expectedChargePaise / 100).toFixed(2)} amount validation.`;
            break;
          }

          if (allowChargeRecovery && subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity, {
              allowRecovery: hasFullCharge,
              advancePaidThrough: hasFullCharge,
              paymentConfirmed: hasFullCharge,
              allowRzpPaidCount: false,
            });
            if (hasFullCharge && !["CANCELLED", "COMPLETED", "EXPIRED"].includes(lead.subscriptionStatus)) {
              lead.subscriptionStatus = "ACTIVE";
            }
          }

          if (hasFullCharge) {
            lead.paymentStatus = "PAID";
            lead.lastPaymentStatus = "CAPTURED";
            lead.failureReason = undefined;
            lead.lastPaymentAt = paidAt;
            if (!lead.paymentDate) lead.paymentDate = paidAt;
            if (!lead.receiptNumber) lead.receiptNumber = generateReceiptNumber(lead._id);
            if (!lead.subscriptionStartedAt) lead.subscriptionStartedAt = paidAt;
            if (paymentEntity?.id) lead.razorpayPaymentId = paymentEntity.id;
            if (resolvedInvoiceId) lead.razorpayInvoiceId = resolvedInvoiceId;
            if (orderId) lead.razorpayOrderId = orderId;
            if (safeMethod) lead.paymentMethod = safeMethod;
          }

          const hasPriorCapturedInitial = (lead.paymentHistory || []).some(
            (p) =>
              p.status === "CAPTURED" &&
              p.paymentType === "INITIAL" &&
              p.razorpayPaymentId &&
              p.razorpayPaymentId !== paymentEntity?.id
          );
          const rawCycleNum = Number(
            subscriptionEntity?.paid_count || (hasPriorCapturedInitial ? (lead.paidCyclesCount || 1) + 1 : 1)
          );
          const isInitialCharge = !hasPriorCapturedInitial && rawCycleNum <= 1;

          if (paymentEntity?.id) {
            upsertPaymentHistoryEntry(lead, {
              razorpayPaymentId: paymentEntity.id,
              razorpayInvoiceId: paymentEntity.invoice_id || invoiceEntity?.id || resolvedInvoiceId,
              razorpaySubscriptionId: resolvedSubscriptionId,
              ...fullChargePricing,
              amount: paymentAmountInr,
              amountPaise: effectiveAmountPaise,
              currency: paymentEntity.currency || "INR",
              status: "CAPTURED",
              paymentType: isInitialCharge ? "INITIAL" : "RENEWAL",
              billingCycle: rawCycleNum,
              method: safeMethod,
              paidAt,
              webhookEventId: eventId,
            });
          }

          if (hasFullCharge) {
            postSaveNotificationAction = isInitialCharge
              ? { type: "ACTIVATION" }
              : { type: "RENEWAL", paymentId: paymentId || eventId, amount: paymentAmountInr, cycleNum: rawCycleNum };
          }
          break;
        }

        case "subscription.pending": {
          // Never advance paidThroughAt when Razorpay shifts currentPeriodEnd to the unpaid cycle!
          if (!isStrictlyOlder && subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity, {
              advancePaidThrough: false,
            });
            if (!["HALTED", "CANCELLED", "COMPLETED", "EXPIRED"].includes(lead.subscriptionStatus)) {
              lead.subscriptionStatus = "PENDING";
            }
          }
          const failureReason =
            paymentEntity?.error_description ||
            "Monthly AutoPay collection attempt failed. Razorpay will automatically retry.";
          lead.failureReason = failureReason;
          lead.lastPaymentStatus = "FAILED";

          if (paymentEntity?.id) {
            upsertPaymentHistoryEntry(lead, {
              razorpayPaymentId: paymentEntity.id,
              razorpayInvoiceId: paymentEntity.invoice_id || invoiceEntity?.id,
              razorpaySubscriptionId: subscriptionId,
              amount: paymentAmountInr,
              amountPaise: effectiveAmountPaise,
              currency: paymentEntity.currency || "INR",
              status: "FAILED",
              paymentType: "RETRY",
              billingCycle: (lead.paidCyclesCount || 0) + 1,
              method: safeMethod,
              failureReason,
              failureCode: paymentEntity.error_code || undefined,
              failedAt: unixToDate(paymentEntity.created_at) || now,
              webhookEventId: eventId,
            });
          }

          const failKey = paymentId || `pending_${subscriptionEntity?.auth_attempts || eventId}`;
          postSaveNotificationAction = {
            type: "PAYMENT_FAILED_PENDING",
            failKey,
            failureReason,
          };
          break;
        }

        case "subscription.halted": {
          if (!isStrictlyOlder && subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity, {
              advancePaidThrough: false,
            });
            if (!["CANCELLED", "COMPLETED", "EXPIRED"].includes(lead.subscriptionStatus)) {
              lead.subscriptionStatus = "HALTED";
            }
          }
          lead.paymentStatus = "FAILED";
          lead.lastPaymentStatus = "FAILED";
          const haltReason =
            paymentEntity?.error_description ||
            "All automatic recurring payment retries were exhausted. Please update your payment method.";
          lead.failureReason = haltReason;

          postSaveNotificationAction = {
            type: "HALTED",
            failureReason: haltReason,
          };
          break;
        }

        case "subscription.cancelled": {
          if (subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity);
          }
          lead.subscriptionStatus = "CANCELLED";
          lead.cancelledAt = unixToDate(subscriptionEntity?.ended_at) || lead.cancelledAt || now;
          lead.nextBillingAt = undefined;
          postSaveNotificationAction = { type: "CANCELLED" };
          break;
        }

        case "subscription.completed": {
          if (!isStrictlyOlder && subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity);
            if (lead.subscriptionStatus !== "CANCELLED") {
              lead.subscriptionStatus = "COMPLETED";
            }
            lead.nextBillingAt = undefined;
          }
          break;
        }

        case "subscription.paused": {
          if (!isStrictlyOlder && subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity);
            if (!["HALTED", "CANCELLED", "COMPLETED", "EXPIRED"].includes(lead.subscriptionStatus)) {
              lead.subscriptionStatus = "PAUSED";
            }
          }
          break;
        }

        case "subscription.resumed": {
          if (!isStrictlyOlder && subscriptionEntity) {
            applyRazorpaySubscriptionFields(lead, subscriptionEntity, { allowRecovery: true });
            if (!["CANCELLED", "COMPLETED", "EXPIRED"].includes(lead.subscriptionStatus)) {
              lead.subscriptionStatus = "ACTIVE";
              lead.failureReason = undefined;
            }
          }
          break;
        }

        case "payment.captured": {
          if (paymentEntity?.id) {
            if (
              resolvedSubscriptionId &&
              lead.razorpaySubscriptionId &&
              resolvedSubscriptionId !== lead.razorpaySubscriptionId
            ) {
              ignoredValidationReason = "Captured payment does not belong to correlated subscription.";
              break;
            }
            if (paymentEntity.currency && paymentEntity.currency !== "INR") {
              ignoredValidationReason = `Invalid captured payment currency: ${paymentEntity.currency}.`;
              break;
            }
            const isFullRecurringAmount = paymentAmountPaise === expectedChargePaise;
            const isSmallMandateAuth = paymentAmountPaise > 0 && paymentAmountPaise <= 500;
            if (!isFullRecurringAmount && !isSmallMandateAuth) {
              ignoredValidationReason = `Captured payment amount mismatch (${paymentAmountPaise} paise).`;
              break;
            }

            const capturedAt = unixToDate(paymentEntity.created_at) || now;
            const hasPriorCapturedInitial = (lead.paymentHistory || []).some(
              (p) =>
                p.status === "CAPTURED" &&
                p.paymentType === "INITIAL" &&
                p.razorpayPaymentId &&
                p.razorpayPaymentId !== paymentEntity.id
            );
            const hasPriorPaidCycle = (lead.paidCyclesCount || 0) >= 1 || hasPriorCapturedInitial;

            const paymentType = !isFullRecurringAmount
              ? "AUTH"
              : hasPriorPaidCycle
              ? "RENEWAL"
              : "INITIAL";

            upsertPaymentHistoryEntry(lead, {
              razorpayPaymentId: paymentEntity.id,
              razorpayInvoiceId: paymentEntity.invoice_id || resolvedInvoiceId,
              razorpaySubscriptionId: resolvedSubscriptionId || lead.razorpaySubscriptionId,
              ...(isFullRecurringAmount ? fullChargePricing : {}),
              amount: paymentAmountInr,
              amountPaise: effectiveAmountPaise,
              currency: paymentEntity.currency || "INR",
              status: "CAPTURED",
              paymentType,
              method: safeMethod,
              paidAt: capturedAt,
              webhookEventId: eventId,
            });

            if (isFullRecurringAmount) {
              lead.paymentStatus = "PAID";
              lead.lastPaymentStatus = "CAPTURED";
              lead.failureReason = undefined;
              lead.lastPaymentAt = capturedAt;
              if (!lead.paymentDate) lead.paymentDate = capturedAt;
              if (!lead.receiptNumber) lead.receiptNumber = generateReceiptNumber(lead._id);
              if (!lead.razorpayPaymentId) lead.razorpayPaymentId = paymentEntity.id;
              if (resolvedInvoiceId && !lead.razorpayInvoiceId) lead.razorpayInvoiceId = resolvedInvoiceId;
              if (orderId && !lead.razorpayOrderId) lead.razorpayOrderId = orderId;
              if (safeMethod) lead.paymentMethod = safeMethod;
            }
          }
          break;
        }

        case "payment.failed": {
          if (paymentEntity?.id) {
            const failReason = paymentEntity.error_description || "Recurring payment failed";
            const isRenewalFailure =
              (lead.paidCyclesCount || 0) >= 1 ||
              (lead.paymentHistory || []).some((p) => p.status === "CAPTURED" && p.paymentType === "INITIAL");

            upsertPaymentHistoryEntry(lead, {
              razorpayPaymentId: paymentEntity.id,
              razorpayInvoiceId: paymentEntity.invoice_id || resolvedInvoiceId,
              razorpaySubscriptionId: resolvedSubscriptionId || lead.razorpaySubscriptionId,
              ...(isFullRecurringAmount ? fullChargePricing : {}),
              amount: paymentAmountInr,
              amountPaise: effectiveAmountPaise,
              currency: paymentEntity.currency || "INR",
              status: "FAILED",
              paymentType: isRenewalFailure ? "RETRY" : "AUTH",
              method: safeMethod,
              failureReason: failReason,
              failureCode: paymentEntity.error_code || undefined,
              failedAt: unixToDate(paymentEntity.created_at) || now,
              webhookEventId: eventId,
            });
            lead.lastPaymentStatus = "FAILED";
            lead.failureReason = failReason;
            if (!["ACTIVE", "AUTHENTICATED"].includes(lead.subscriptionStatus)) {
              lead.paymentStatus = "FAILED";
            }

            if (isRenewalFailure) {
              postSaveNotificationAction = {
                type: "PAYMENT_FAILED_PENDING",
                failKey: paymentEntity.id,
                failureReason: failReason,
              };
            }
          }
          break;
        }

        default:
          break;
      }

      if (ignoredValidationReason) {
        return lead;
      }

      if (
        typeof eventCreatedAt === "number" &&
        (typeof lead.lastWebhookEventCreatedAt !== "number" ||
          eventCreatedAt > lead.lastWebhookEventCreatedAt)
      ) {
        lead.lastWebhookEventCreatedAt = eventCreatedAt;
      }

      await lead.save();
      return lead;
    });

    if (ignoredValidationReason) {
      await JobAssistanceWebhookEvent.findOneAndUpdate(
        { _id: eventRecord._id, processingToken },
        {
          $set: {
            status: "IGNORED",
            leadId: savedLead._id,
            ...(resolvedSubscriptionId ? { subscriptionId: resolvedSubscriptionId } : {}),
            errorMessage: ignoredValidationReason,
            processedAt: new Date(),
          },
        }
      );
      return res.status(200).json({
        success: true,
        ignored: true,
        message: ignoredValidationReason,
      });
    }

    // Atomically mark event PROCESSED before dispatching tracked notification emails
    await JobAssistanceWebhookEvent.findOneAndUpdate(
      { _id: eventRecord._id, processingToken },
      {
        $set: {
          status: "PROCESSED",
          leadId: savedLead._id,
          ...(resolvedSubscriptionId ? { subscriptionId: resolvedSubscriptionId } : {}),
          processedAt: new Date(),
        },
      }
    );

    // Atomic lease claims ensure zero duplicate emails across verify-payment + webhook races while permitting retry on failures
    if (postSaveNotificationAction) {
      const savedPricing = resolveLeadPricingBreakdown(savedLead);
      if (postSaveNotificationAction.type === "ACTIVATION") {
        await Promise.all([
          deliverTrackedLeadNotification({
            leadId: savedLead._id,
            flagField: "activationEmailSentAt",
            notificationKey: "ACTIVATION",
            notificationType: "ACTIVATION",
            recipientType: "CANDIDATE",
            sendFn: () =>
              sendJobAssistanceConfirmationEmail({
                name: savedLead.name,
                email: savedLead.email,
                preferredRole: savedLead.preferredRole,
                preferredLocation: savedLead.preferredLocation,
                receiptNumber: savedLead.receiptNumber || generateReceiptNumber(savedLead._id),
                baseAmount: savedPricing.baseAmount,
                gstRate: savedPricing.gstRate,
                gstAmount: savedPricing.gstAmount,
                amount: savedPricing.amount,
                subscriptionId: savedLead.razorpaySubscriptionId,
                subscriptionStatus: savedLead.subscriptionStatus,
                currentPeriodEnd: savedLead.currentPeriodEnd,
                nextBillingAt: savedLead.nextBillingAt,
              }),
          }),
          deliverTrackedLeadNotification({
            leadId: savedLead._id,
            flagField: "adminActivationEmailSentAt",
            notificationKey: "ADMIN_ACTIVATION",
            notificationType: "ADMIN_ALERT",
            recipientType: "ADMIN",
            sendFn: () =>
              sendJobAssistanceAdminEmail({
                name: savedLead.name,
                email: savedLead.email,
                phone: savedLead.phone,
                workingProfile: savedLead.workingProfile,
                experience: savedLead.experience,
                preferredRole: savedLead.preferredRole,
                preferredLocation: savedLead.preferredLocation,
                receiptNumber: savedLead.receiptNumber,
                baseAmount: savedPricing.baseAmount,
                gstRate: savedPricing.gstRate,
                gstAmount: savedPricing.gstAmount,
                amount: savedPricing.amount,
                resumeKey: savedLead.resume?.storedKey,
                subscriptionId: savedLead.razorpaySubscriptionId,
                subscriptionStatus: savedLead.subscriptionStatus,
              }),
          }),
        ]);
      } else if (postSaveNotificationAction.type === "RENEWAL") {
        await deliverTrackedLeadNotification({
          leadId: savedLead._id,
          keyField: "lastRenewalNotifiedPaymentId",
          keyValue: postSaveNotificationAction.paymentId,
          notificationKey: `RENEWAL:${postSaveNotificationAction.paymentId}`,
          notificationType: "RENEWAL",
          recipientType: "CANDIDATE",
          sendFn: () =>
            sendJobAssistanceRenewalEmail({
              name: savedLead.name,
              email: savedLead.email,
              subscriptionId: savedLead.razorpaySubscriptionId,
              paymentId: postSaveNotificationAction.paymentId,
              baseAmount: savedPricing.baseAmount,
              gstRate: savedPricing.gstRate,
              gstAmount: savedPricing.gstAmount,
              amount: postSaveNotificationAction.amount,
              paidCyclesCount: postSaveNotificationAction.cycleNum,
              currentPeriodEnd: savedLead.currentPeriodEnd,
              nextBillingAt: savedLead.nextBillingAt,
            }),
        });
      } else if (postSaveNotificationAction.type === "PAYMENT_FAILED_PENDING") {
        await deliverTrackedLeadNotification({
          leadId: savedLead._id,
          keyField: "lastFailureNotifiedKey",
          keyValue: postSaveNotificationAction.failKey,
          notificationKey: `PAYMENT_FAILED:${postSaveNotificationAction.failKey}`,
          notificationType: "PAYMENT_FAILED",
          recipientType: "CANDIDATE",
          sendFn: () =>
            sendJobAssistancePaymentFailedEmail({
              name: savedLead.name,
              email: savedLead.email,
              subscriptionId: savedLead.razorpaySubscriptionId,
              subscriptionStatus: savedLead.subscriptionStatus || "PENDING",
              baseAmount: savedPricing.baseAmount,
              gstRate: savedPricing.gstRate,
              gstAmount: savedPricing.gstAmount,
              amount: savedPricing.amount || JOB_ASSISTANCE_PRICE_INR,
              failureReason: postSaveNotificationAction.failureReason,
              shortUrl: savedLead.shortUrl,
            }),
        });
      } else if (postSaveNotificationAction.type === "HALTED") {
        await deliverTrackedLeadNotification({
          leadId: savedLead._id,
          flagField: "haltedEmailSentAt",
          notificationKey: "HALTED",
          notificationType: "HALTED",
          recipientType: "CANDIDATE",
          sendFn: () =>
            sendJobAssistancePaymentFailedEmail({
              name: savedLead.name,
              email: savedLead.email,
              subscriptionId: savedLead.razorpaySubscriptionId,
              subscriptionStatus: "HALTED",
              baseAmount: savedPricing.baseAmount,
              gstRate: savedPricing.gstRate,
              gstAmount: savedPricing.gstAmount,
              amount: savedPricing.amount || JOB_ASSISTANCE_PRICE_INR,
              failureReason: postSaveNotificationAction.failureReason,
              shortUrl: savedLead.shortUrl,
            }),
        });
      } else if (postSaveNotificationAction.type === "CANCELLED") {
        await deliverTrackedLeadNotification({
          leadId: savedLead._id,
          flagField: "cancellationEmailSentAt",
          notificationKey: "CANCELLED",
          notificationType: "CANCELLED",
          recipientType: "CANDIDATE",
          sendFn: () =>
            sendJobAssistanceCancelledEmail({
              name: savedLead.name,
              email: savedLead.email,
              subscriptionId: savedLead.razorpaySubscriptionId,
              subscriptionStatus: "CANCELLED",
              cancelAtCycleEnd: savedLead.cancelAtCycleEnd,
              currentPeriodEnd: savedLead.currentPeriodEnd || savedLead.paidThroughAt,
              cancelledAt: savedLead.cancelledAt,
              baseAmount: savedPricing.baseAmount,
              gstRate: savedPricing.gstRate,
              gstAmount: savedPricing.gstAmount,
              amount: savedPricing.amount,
            }),
        });
      }
    }

    console.log(
      `🔔 [JA Webhook] Processed ${eventName} (${eventId}) for subscription ${resolvedSubscriptionId || "n/a"} -> ${savedLead.subscriptionStatus}`
    );

    return res.status(200).json({
      success: true,
      event: eventName,
      subscriptionStatus: savedLead.subscriptionStatus,
    });
  } catch (error) {
    console.error("❌ [JA Webhook] Processing failure:", error.message);
    try {
      await JobAssistanceWebhookEvent.findOneAndUpdate(
        { _id: eventRecord._id, processingToken },
        {
          $set: {
            status: "FAILED",
            errorMessage: error.message || "Unknown processing error",
          },
        }
      );
    } catch {
      // ignore tracking save failure
    }
    return res.status(500).json({
      success: false,
      message: "Webhook processing failed; safe to retry.",
    });
  }
};
