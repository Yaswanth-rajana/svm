import crypto from "crypto";
import Razorpay from "razorpay";
import { maskEmail } from "../utils/logger.js";

export const JOB_ASSISTANCE_PRICE_INR = 299;
export const JOB_ASSISTANCE_PRICE_PAISE = 29900;
export const JOB_ASSISTANCE_GST_RATE = 18;
export const JOB_ASSISTANCE_BASE_PRICE_PAISE = Math.round(
  (JOB_ASSISTANCE_PRICE_PAISE * 100) / (100 + JOB_ASSISTANCE_GST_RATE)
); // 25339 paise (₹253.39 taxable value)
export const JOB_ASSISTANCE_BASE_PRICE_INR = Number(
  (JOB_ASSISTANCE_BASE_PRICE_PAISE / 100).toFixed(2)
); // ₹253.39
export const JOB_ASSISTANCE_GST_PAISE =
  JOB_ASSISTANCE_PRICE_PAISE - JOB_ASSISTANCE_BASE_PRICE_PAISE; // 4561 paise (₹45.61 GST)
export const JOB_ASSISTANCE_GST_INR = Number(
  (JOB_ASSISTANCE_GST_PAISE / 100).toFixed(2)
); // ₹45.61
export const JOB_ASSISTANCE_PLAN_PERIOD = "monthly";
export const JOB_ASSISTANCE_PLAN_INTERVAL = 1;

export function formatInrAmount(amount) {
  const num = Number(amount);
  return Number.isFinite(num) ? num.toFixed(2) : "0.00";
}

/**
 * Computes the GST-inclusive taxable value and GST component from a total amount in paise.
 * Never adds GST on top of the total charge.
 */
export function computeInclusiveGstBreakdown(
  totalPaise = JOB_ASSISTANCE_PRICE_PAISE,
  gstRate = JOB_ASSISTANCE_GST_RATE
) {
  const safeTotalPaise = Math.max(0, Math.round(Number(totalPaise) || 0));
  const safeRate = Number.isFinite(Number(gstRate)) && Number(gstRate) >= 0 ? Number(gstRate) : JOB_ASSISTANCE_GST_RATE;
  const taxablePaise =
    safeRate > 0 ? Math.round((safeTotalPaise * 100) / (100 + safeRate)) : safeTotalPaise;
  const gstPaise = safeTotalPaise - taxablePaise;

  return {
    baseAmount: Number((taxablePaise / 100).toFixed(2)),
    baseAmountPaise: taxablePaise,
    gstRate: safeRate,
    gstAmount: Number((gstPaise / 100).toFixed(2)),
    gstAmountPaise: gstPaise,
    amount: Number((safeTotalPaise / 100).toFixed(2)),
    amountPaise: safeTotalPaise,
  };
}

export function resolveLeadPricingBreakdown(lead) {
  const rawPaise = Number(lead?.amountPaise);
  const rawInr = Number(lead?.amount);
  const effectivePaise =
    Number.isFinite(rawPaise) && rawPaise > 0
      ? Math.round(rawPaise)
      : Number.isFinite(rawInr) && rawInr > 0
      ? Math.round(rawInr * 100)
      : JOB_ASSISTANCE_PRICE_PAISE;

  const hasExplicitBreakdown =
    lead?.baseAmount != null &&
    lead?.gstAmount != null &&
    Math.round((Number(lead.baseAmount) + Number(lead.gstAmount)) * 100) === effectivePaise;

  if (hasExplicitBreakdown) {
    return {
      baseAmount: Number(Number(lead.baseAmount).toFixed(2)),
      gstRate: Number.isFinite(Number(lead.gstRate))
        ? Number(lead.gstRate)
        : JOB_ASSISTANCE_GST_RATE,
      gstAmount: Number(Number(lead.gstAmount).toFixed(2)),
      amount: Number((effectivePaise / 100).toFixed(2)),
      amountPaise: effectivePaise,
    };
  }

  const calculated = computeInclusiveGstBreakdown(
    effectivePaise,
    lead?.gstRate ?? JOB_ASSISTANCE_GST_RATE
  );
  return {
    baseAmount: calculated.baseAmount,
    gstRate: calculated.gstRate,
    gstAmount: calculated.gstAmount,
    amount: calculated.amount,
    amountPaise: calculated.amountPaise,
  };
}

const DEFAULT_TOTAL_COUNT = 120; // 10 years monthly; configurable up to 1200 (Razorpay max 100 yrs)
const DEFAULT_PENDING_GRACE_DAYS = 3;
const WEAK_JWT_SECRETS = new Set([
  "smven-secret-key-12345",
  "change_this_secret",
  "secret",
  "changeme",
]);

export function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || "").trim();
  const isProd = process.env.NODE_ENV === "production";

  if (!secret) {
    throw new Error("JWT_SECRET environment variable is required.");
  }
  if (isProd && (secret.length < 32 || WEAK_JWT_SECRETS.has(secret))) {
    throw new Error("JWT_SECRET is too weak or uses a default placeholder in production.");
  }
  return secret;
}

export function getConfiguredPlanId() {
  return (process.env.RAZORPAY_JOB_ASSISTANCE_PLAN_ID || "").trim();
}

export function getSubscriptionTotalCount() {
  const raw = Number.parseInt(
    process.env.RAZORPAY_JOB_ASSISTANCE_TOTAL_COUNT || String(DEFAULT_TOTAL_COUNT),
    10
  );
  if (Number.isFinite(raw) && raw >= 2 && raw <= 1200) {
    return raw;
  }
  return DEFAULT_TOTAL_COUNT;
}

export function getPendingGracePeriodDays() {
  const raw = Number.parseInt(
    process.env.JOB_ASSISTANCE_PENDING_GRACE_DAYS ?? String(DEFAULT_PENDING_GRACE_DAYS),
    10
  );
  if (Number.isFinite(raw) && raw >= 0 && raw <= 14) {
    return raw;
  }
  return DEFAULT_PENDING_GRACE_DAYS;
}

let sharedTestRazorpayClient = null;

/**
 * Configures an optional mock Razorpay client across Job Assistance controllers & webhooks during tests.
 */
export function setSharedRazorpayClientForTesting(mockClient) {
  sharedTestRazorpayClient = mockClient || null;
}

export function getRazorpayClient() {
  if (sharedTestRazorpayClient) {
    return {
      client: sharedTestRazorpayClient,
      keyId: (process.env.RAZORPAY_KEY_ID || "rzp_test_mock").trim(),
      keySecret: (process.env.RAZORPAY_KEY_SECRET || "mock_secret").trim(),
    };
  }
  const keyId = (process.env.RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!keyId || !keySecret) {
    return { client: null, keyId: "", keySecret: "" };
  }
  const client = new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
  return { client, keyId, keySecret };
}

/**
 * Generates an audit receipt number for Job Assistance payments.
 */
export function generateReceiptNumber(leadId) {
  const safeId = String(leadId || "").slice(-6).toUpperCase();
  const timestamp = Date.now().toString().slice(-6);
  return `REC-JOB-${safeId}-${timestamp}`;
}

/**
 * Timing-safe verification of Razorpay Subscription Checkout signature.
 * Per Razorpay docs: HMAC-SHA256 of `${razorpay_payment_id}|${razorpay_subscription_id}` using Key Secret.
 */
export function verifySubscriptionCheckoutSignature({
  paymentId,
  subscriptionId,
  signature,
  keySecret,
}) {
  if (!paymentId || !subscriptionId || !signature || !keySecret) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(signature).trim(), "utf8");

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Timing-safe verification of Razorpay Webhook X-Razorpay-Signature against raw request body.
 */
export function verifyWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (!rawBody || !signature || !webhookSecret) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(signature).trim(), "utf8");

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

const RZP_STATUS_MAP = {
  created: "CREATED",
  authenticated: "AUTHENTICATED",
  active: "ACTIVE",
  pending: "PENDING",
  halted: "HALTED",
  paused: "PAUSED",
  cancelled: "CANCELLED",
  completed: "COMPLETED",
  expired: "EXPIRED",
};

export function mapRazorpaySubscriptionStatus(rzpStatus) {
  if (!rzpStatus || typeof rzpStatus !== "string") return undefined;
  return RZP_STATUS_MAP[rzpStatus.toLowerCase()];
}

export function unixToDate(ts) {
  if (typeof ts !== "number" || !Number.isFinite(ts) || ts <= 0) {
    return undefined;
  }
  return new Date(ts * 1000);
}

const STATUS_PROGRESSION_RANK = {
  NONE: 0,
  FAILED: 1,
  CREATED: 2,
  AUTHENTICATED: 3,
  ACTIVE: 4,
  PAUSED: 4,
  PENDING: 5,
  HALTED: 6,
  CANCELLED: 7,
  COMPLETED: 7,
  EXPIRED: 7,
};

export function hasConfirmedFullPayment(lead, rzpSub = null, options = {}) {
  if (options.paymentConfirmed === true) return true;
  if (options.paymentConfirmed === false) return false;
  if (!lead) return false;

  if (lead.paymentStatus === "PAID") return true;

  const expectedPaise =
    Number(lead.amountPaise) > 0 ? Number(lead.amountPaise) : JOB_ASSISTANCE_PRICE_PAISE;
  const hasCapturedFullHistory =
    Array.isArray(lead.paymentHistory) &&
    lead.paymentHistory.some(
      (p) => p.status === "CAPTURED" && Number(p.amountPaise) === expectedPaise
    );
  if (hasCapturedFullHistory) return true;

  const isExplicitlyUnpaid = ["NONE", "PENDING", "FAILED"].includes(lead.paymentStatus);
  if (!isExplicitlyUnpaid && options.allowRzpPaidCount !== false && Number(rzpSub?.paid_count || 0) >= 1) {
    return true;
  }

  return false;
}

/**
 * Updates a lead document from a verified Razorpay Subscription entity.
 * Prevents stale out-of-order deliveries or non-recovery snapshots from downgrading
 * terminal, halted, or higher-ranked lifecycle states, never promotes ACTIVE when
 * the initial payment is uncaptured/unpaid, and never advances paidThroughAt
 * during unpaid PENDING/HALTED states.
 */
export function applyRazorpaySubscriptionFields(lead, rzpSub, options = {}) {
  if (!lead || !rzpSub) return;
  const { allowRecovery = false, advancePaidThrough = false } = options;

  const rawIncomingStatus = mapRazorpaySubscriptionStatus(rzpSub.status);
  const currentStatus = lead.subscriptionStatus || "NONE";
  const paymentConfirmed = hasConfirmedFullPayment(lead, rzpSub, options);

  // Never promote a subscription to ACTIVE unless a captured full-cycle payment is confirmed
  const incomingStatus =
    rawIncomingStatus === "ACTIVE" && !paymentConfirmed ? "AUTHENTICATED" : rawIncomingStatus;

  if (incomingStatus) {
    const isTerminal = ["CANCELLED", "COMPLETED", "EXPIRED"].includes(currentStatus);
    const currentRank = STATUS_PROGRESSION_RANK[currentStatus] ?? 0;
    const incomingRank = STATUS_PROGRESSION_RANK[incomingStatus] ?? 0;

    if (isTerminal) {
      if (incomingStatus === currentStatus) {
        lead.subscriptionStatus = incomingStatus;
      }
    } else if (allowRecovery) {
      // Recovery events (`subscription.activated`, `subscription.charged`, `subscription.resumed`)
      // can restore ACTIVE from PENDING, HALTED, or PAUSED only when payment is confirmed
      if (incomingStatus !== "ACTIVE" || paymentConfirmed) {
        lead.subscriptionStatus = incomingStatus;
      }
    } else if (incomingRank >= currentRank) {
      // Normal forward progression (e.g. CREATED -> AUTHENTICATED -> ACTIVE -> PENDING -> HALTED -> CANCELLED)
      // Note: allow PAUSED <-> ACTIVE only with allowRecovery or equal rank when not HALTED
      if (!(currentStatus === "PENDING" && incomingStatus === "PAUSED")) {
        lead.subscriptionStatus = incomingStatus;
      }
    }
  }

  if (rzpSub.plan_id) lead.razorpayPlanId = rzpSub.plan_id;
  if (rzpSub.customer_id) lead.razorpayCustomerId = rzpSub.customer_id;
  if (rzpSub.short_url) lead.shortUrl = rzpSub.short_url;

  if (typeof rzpSub.paid_count === "number") {
    lead.paidCyclesCount = Math.max(lead.paidCyclesCount || 0, rzpSub.paid_count);
  }
  if (typeof rzpSub.auth_attempts === "number") {
    lead.authAttemptsCount = Math.max(lead.authAttemptsCount || 0, rzpSub.auth_attempts);
  }

  const startAt = unixToDate(rzpSub.start_at);
  const currentStart = unixToDate(rzpSub.current_start);
  const currentEnd = unixToDate(rzpSub.current_end);
  const chargeAt = unixToDate(rzpSub.charge_at);
  const endedAt = unixToDate(rzpSub.ended_at);
  const scheduledAt = unixToDate(rzpSub.change_scheduled_at);

  if (startAt && !lead.subscriptionStartedAt && (lead.subscriptionStatus === "ACTIVE" || paymentConfirmed)) {
    lead.subscriptionStartedAt = startAt;
  }
  if (currentStart) lead.currentPeriodStart = currentStart;
  if (currentEnd) lead.currentPeriodEnd = currentEnd;

  // Only advance paidThroughAt when a paid cycle is explicitly confirmed (never on PENDING/FAILED/auth-only)
  if (advancePaidThrough && paymentConfirmed && currentEnd) {
    const currentPaidMs = lead.paidThroughAt ? new Date(lead.paidThroughAt).getTime() : 0;
    if (currentEnd.getTime() > currentPaidMs) {
      lead.paidThroughAt = currentEnd;
    }
  }

  if (
    lead.subscriptionStatus === "CANCELLED" ||
    lead.subscriptionStatus === "COMPLETED" ||
    lead.subscriptionStatus === "EXPIRED"
  ) {
    lead.nextBillingAt = undefined;
    if (endedAt && !lead.cancelledAt && lead.subscriptionStatus === "CANCELLED") {
      lead.cancelledAt = endedAt;
    }
    if (lead.subscriptionStatus === "CANCELLED" && !lead.cancelAtCycleEnd) {
      lead.scheduledCancelAt = undefined;
    }
  } else if (chargeAt) {
    lead.nextBillingAt = chargeAt;
  }

  if (rzpSub.has_scheduled_changes === true && scheduledAt) {
    lead.cancelAtCycleEnd = true;
    lead.scheduledCancelAt = scheduledAt;
  } else if (rzpSub.has_scheduled_changes === false && lead.subscriptionStatus === "ACTIVE") {
    lead.cancelAtCycleEnd = false;
    lead.scheduledCancelAt = undefined;
  }
}

const PAYMENT_STATUS_RANK = {
  FAILED: 1,
  AUTHORIZED: 2,
  CAPTURED: 3,
  REFUNDED: 4,
};

/**
 * Inserts or updates a payment history entry idempotently keyed by razorpayPaymentId.
 */
export function upsertPaymentHistoryEntry(lead, entry) {
  if (!lead || !entry) return;
  if (!Array.isArray(lead.paymentHistory)) {
    lead.paymentHistory = [];
  }

  const entryAmountPaise = entry.amountPaise ?? JOB_ASSISTANCE_PRICE_PAISE;
  const entryAmountInr = entry.amount ?? Number((entryAmountPaise / 100).toFixed(2));
  const entryBreakdown =
    entry.baseAmount != null && entry.gstAmount != null
      ? {
          baseAmount: Number(Number(entry.baseAmount).toFixed(2)),
          gstRate: entry.gstRate ?? JOB_ASSISTANCE_GST_RATE,
          gstAmount: Number(Number(entry.gstAmount).toFixed(2)),
        }
      : computeInclusiveGstBreakdown(entryAmountPaise, entry.gstRate ?? JOB_ASSISTANCE_GST_RATE);

  const normalizedEntry = {
    ...(entry.razorpayPaymentId ? { razorpayPaymentId: entry.razorpayPaymentId } : {}),
    ...(entry.razorpayInvoiceId ? { razorpayInvoiceId: entry.razorpayInvoiceId } : {}),
    ...(entry.razorpaySubscriptionId ? { razorpaySubscriptionId: entry.razorpaySubscriptionId } : {}),
    baseAmount: entryBreakdown.baseAmount,
    gstRate: entryBreakdown.gstRate,
    gstAmount: entryBreakdown.gstAmount,
    amount: entryAmountInr,
    amountPaise: entryAmountPaise,
    currency: entry.currency || "INR",
    status: entry.status,
    paymentType: entry.paymentType || "RENEWAL",
    ...(typeof entry.billingCycle === "number" ? { billingCycle: entry.billingCycle } : {}),
    ...(entry.method ? { method: entry.method } : {}),
    ...(entry.failureReason ? { failureReason: entry.failureReason } : {}),
    ...(entry.failureCode ? { failureCode: entry.failureCode } : {}),
    ...(entry.paidAt ? { paidAt: entry.paidAt } : {}),
    ...(entry.failedAt ? { failedAt: entry.failedAt } : {}),
    ...(entry.webhookEventId ? { webhookEventId: entry.webhookEventId } : {}),
  };

  if (normalizedEntry.razorpayPaymentId) {
    const existingIdx = lead.paymentHistory.findIndex(
      (item) => item.razorpayPaymentId === normalizedEntry.razorpayPaymentId
    );
    if (existingIdx !== -1) {
      const existing = lead.paymentHistory[existingIdx];
      const existingRank = PAYMENT_STATUS_RANK[existing.status] || 0;
      const incomingRank = PAYMENT_STATUS_RANK[normalizedEntry.status] || 0;
      if (incomingRank >= existingRank) {
        Object.assign(existing, normalizedEntry);
      }
      return;
    }
  }

  lead.paymentHistory.push(normalizedEntry);
}

/**
 * Retries a Mongoose load-mutate-save operation when optimistic concurrency detects a VersionError.
 */
export async function retryOnVersionConflict(operation, maxAttempts = 4) {
  let attempt = 0;
  while (attempt < maxAttempts) {
    try {
      return await operation();
    } catch (err) {
      attempt += 1;
      const isVersionErr = err?.name === "VersionError" || err?.code === 11000;
      if (!isVersionErr || attempt >= maxAttempts) {
        throw err;
      }
    }
  }
}

/**
 * Determines whether the customer currently has active Job Assistance access
 * based on confirmed subscription state and bounded grace period over paidThroughAt.
 */
export function computeHasActiveAccess(lead, nowMs = Date.now()) {
  if (!lead) return false;
  if (lead.paymentPlan === "MONTHLY_SINGLE") {
    return lead.paymentStatus === "PAID";
  }

  if (lead.subscriptionStatus === "ACTIVE") {
    return !["NONE", "PENDING", "FAILED"].includes(lead.paymentStatus);
  }

  if (lead.subscriptionStatus === "COMPLETED" && lead.paidThroughAt) {
    return new Date(lead.paidThroughAt).getTime() > nowMs;
  }

  // Bounded grace period over the LAST PAID cycle end (`paidThroughAt`), NEVER unpaid `currentPeriodEnd`
  if (lead.subscriptionStatus === "PENDING" && lead.paidThroughAt) {
    const graceMs = getPendingGracePeriodDays() * 24 * 60 * 60 * 1000;
    return nowMs <= new Date(lead.paidThroughAt).getTime() + graceMs;
  }

  return false;
}

export function maskPhoneNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 4) return "******";
  const last4 = digits.slice(-4);
  const prefix = digits.length > 10 ? `+${digits.slice(0, digits.length - 10)} ` : "";
  return `${prefix}******${last4}`;
}

export function computeCancellationSummary(lead) {
  if (!lead) return null;
  const { amount } = resolveLeadPricingBreakdown(lead);
  const displayAmount = `₹${formatInrAmount(amount)}/month`;
  const status = lead.subscriptionStatus;
  if (status === "CANCELLED") {
    return {
      isCancelled: true,
      cancelAtCycleEnd: false,
      autoPayBehavior: `AutoPay stopped immediately. No future ${displayAmount} charges will occur.`,
      accessBehavior: "Job Assistance service access has ended.",
    };
  }
  if (lead.cancelAtCycleEnd) {
    return {
      isCancelled: false,
      cancelAtCycleEnd: true,
      autoPayBehavior: "AutoPay is scheduled to stop before the next billing cycle. You will not be charged again.",
      accessBehavior: "Your Job Assistance access remains active until the end of your current paid billing period.",
    };
  }
  return {
    isCancelled: false,
    cancelAtCycleEnd: false,
    autoPayBehavior: `${displayAmount} AutoPay renews monthly until cancelled.`,
    accessBehavior: "Active Job Assistance support continues across paid cycles.",
  };
}

/**
 * Safe DTO returned by accountless subscription management endpoints (masks phone number).
 */
export function formatManageLeadResponse(lead) {
  const base = formatLeadResponse(lead);
  if (!base) return null;
  const maskedPhone = maskPhoneNumber(lead.phone);
  const maskedEmail = maskEmail(lead.email);
  return {
    ...base,
    email: maskedEmail,
    maskedEmail,
    phone: maskedPhone,
    maskedPhone,
    planName: "SMVEN Job Assistance – Monthly AutoPay",
    cancellationSummary: computeCancellationSummary(lead),
  };
}

/**
 * Safe DTO returned by authenticated Job Assistance endpoints (never exposes secrets/tokens).
 */
export function formatLeadResponse(lead) {
  if (!lead) return null;
  const pricing = resolveLeadPricingBreakdown(lead);
  return {
    id: lead._id,
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    workingProfile: lead.workingProfile,
    experience: lead.experience,
    preferredRole: lead.preferredRole,
    preferredLocation: lead.preferredLocation,
    paymentPlan: lead.paymentPlan,
    paymentStatus: lead.paymentStatus,
    subscriptionStatus: lead.subscriptionStatus,
    hasActiveAccess: computeHasActiveAccess(lead),
    baseAmount: pricing.baseAmount,
    gstRate: pricing.gstRate,
    gstAmount: pricing.gstAmount,
    amount: pricing.amount,
    amountPaise: pricing.amountPaise,
    currency: lead.currency || "INR",
    receiptNumber: lead.receiptNumber,
    paymentDate: lead.paymentDate,
    razorpayPaymentId: lead.razorpayPaymentId,
    razorpayOrderId: lead.razorpayOrderId,
    razorpaySubscriptionId: lead.razorpaySubscriptionId,
    razorpayPlanId: lead.razorpayPlanId,
    subscriptionAuthenticatedAt: lead.subscriptionAuthenticatedAt,
    subscriptionStartedAt: lead.subscriptionStartedAt,
    currentPeriodStart: lead.currentPeriodStart,
    currentPeriodEnd: lead.currentPeriodEnd,
    paidThroughAt: lead.paidThroughAt,
    nextBillingAt: lead.nextBillingAt,
    cancelledAt: lead.cancelledAt,
    cancelAtCycleEnd: Boolean(lead.cancelAtCycleEnd),
    scheduledCancelAt: lead.scheduledCancelAt,
    lastPaymentAt: lead.lastPaymentAt,
    lastPaymentStatus: lead.lastPaymentStatus,
    paidCyclesCount: lead.paidCyclesCount || 0,
    shortUrl: lead.shortUrl,
    paymentHistory: Array.isArray(lead.paymentHistory) ? lead.paymentHistory : [],
  };
}
