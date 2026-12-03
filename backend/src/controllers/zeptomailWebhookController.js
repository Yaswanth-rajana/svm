import crypto from "crypto";
import JobAssistanceLead from "../models/JobAssistanceLead.js";
import ZeptoMailWebhookEvent from "../models/ZeptoMailWebhookEvent.js";
import { retryOnVersionConflict } from "../services/jobAssistanceSubscriptionService.js";

const PROCESSING_LOCK_TTL_MS = 2 * 60 * 1000;
const DEFAULT_TOLERANCE_MS = 5 * 60 * 1000;

const ZEPTO_EVENT_TO_STATUS = {
  delivered: "DELIVERED",
  email_delivered: "DELIVERED",
  hardbounce: "BOUNCED",
  hard_bounce: "BOUNCED",
  softbounce: "FAILED",
  soft_bounce: "FAILED",
  bounce_failed: "FAILED",
  failed: "FAILED",
};

function safeMaskRequestId(reqId) {
  const s = String(reqId || "").trim();
  if (!s) return "n/a";
  if (s.length <= 12) return s;
  return `${s.slice(0, 6)}...${s.slice(-6)}`;
}

/**
 * Parses ZeptoMail `producer-signature` header:
 * `ts=<unix_ms>;s=<url_encoded_base64_hmac>;s-algorithm=HmacSHA256`
 */
export function parseProducerSignature(headerValue) {
  if (!headerValue || typeof headerValue !== "string") return null;
  const parts = {};
  for (const segment of headerValue.split(";")) {
    const idx = segment.indexOf("=");
    if (idx === -1) continue;
    const key = segment.slice(0, idx).trim().toLowerCase();
    const rawVal = segment.slice(idx + 1).trim();
    if (key) {
      parts[key] = rawVal;
    }
  }
  if (!parts.ts || !parts.s) return null;

  let decodedSig = parts.s;
  try {
    decodedSig = decodeURIComponent(parts.s);
  } catch {
    // retain raw value if malformed URI escape
  }

  const parsedTs = Number(parts.ts);
  if (!Number.isFinite(parsedTs) || parsedTs <= 0) return null;
  const timestampMs = parsedTs < 1e12 ? parsedTs * 1000 : parsedTs;

  const algRaw = String(parts["s-algorithm"] || "").toLowerCase().replace(/[-_]/g, "");
  return {
    timestampMs,
    signature: decodedSig,
    algorithm: algRaw,
  };
}

/**
 * Constant-time verification of ZeptoMail Mail Agent `producer-signature` against raw request body.
 */
export function verifyZeptoMailSignature({
  rawBody,
  signatureHeader,
  webhookSecret,
  toleranceMs = DEFAULT_TOLERANCE_MS,
  nowMs = Date.now(),
}) {
  if (typeof rawBody !== "string" || !signatureHeader || !webhookSecret) {
    return { valid: false, reason: "Missing signature, payload, or secret" };
  }

  const parsed = parseProducerSignature(signatureHeader);
  if (!parsed) {
    return { valid: false, reason: "Malformed producer-signature header" };
  }

  if (parsed.algorithm && parsed.algorithm !== "hmacsha256" && parsed.algorithm !== "sha256") {
    return { valid: false, reason: "Unsupported signature algorithm" };
  }

  if (Number.isFinite(toleranceMs) && toleranceMs > 0) {
    if (Math.abs(nowMs - parsed.timestampMs) > toleranceMs) {
      return { valid: false, reason: "Webhook timestamp outside tolerance window" };
    }
  }

  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("base64");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(parsed.signature), "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return { valid: false, reason: "Signature mismatch" };
  }

  const matches = crypto.timingSafeEqual(expectedBuf, actualBuf);
  return matches
    ? { valid: true, timestampMs: parsed.timestampMs }
    : { valid: false, reason: "Signature mismatch" };
}

function parseProviderTimestamp(val, fallbackMs) {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) {
    return new Date(val < 1e12 ? val * 1000 : val);
  }
  if (typeof val === "string" && val.trim()) {
    const asNum = Number(val);
    if (Number.isFinite(asNum) && asNum > 0) {
      return new Date(asNum < 1e12 ? asNum * 1000 : asNum);
    }
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  if (Number.isFinite(fallbackMs) && fallbackMs > 0) {
    return new Date(fallbackMs);
  }
  return new Date();
}

function deriveFallbackEventId(body, rawBody) {
  const evt = Array.isArray(body?.event_name) ? body.event_name.join(",") : String(body?.event_name || "unknown");
  const reqId =
    body?.event_message?.[0]?.request_id ||
    body?.event_message?.[0]?.email_info?.request_id ||
    "na";
  const hash = crypto
    .createHash("sha256")
    .update(rawBody || JSON.stringify(body || {}))
    .digest("hex")
    .slice(0, 16);
  return `zm_derived_${evt}_${reqId}_${hash}`;
}

async function claimZeptoMailWebhookEventAtomically({
  eventId,
  eventName,
  providerRequestId,
  providerEventAt,
}) {
  const now = new Date();
  const lockCutoff = new Date(Date.now() - PROCESSING_LOCK_TTL_MS);
  const processingToken = crypto.randomUUID();

  const reclaimed = await ZeptoMailWebhookEvent.findOneAndUpdate(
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

  try {
    const created = await ZeptoMailWebhookEvent.create({
      eventId,
      event: eventName,
      providerRequestId,
      providerEventAt,
      status: "PROCESSING",
      processingToken,
      processingStartedAt: now,
    });
    return { action: "CLAIMED", eventRecord: created, processingToken };
  } catch (err) {
    if (err?.code !== 11000) throw err;

    const existing = await ZeptoMailWebhookEvent.findOne({ eventId });
    if (existing && (existing.status === "PROCESSED" || existing.status === "IGNORED")) {
      return { action: "DUPLICATE_DONE", eventRecord: existing };
    }
    return { action: "CONCURRENT_PROCESSING", eventRecord: existing };
  }
}

/**
 * Evaluates and applies the delivery status transition state machine on a single notification entry.
 */
function applyDeliveryTransition(entry, {
  targetStatus,
  webhookRequestId,
  eventName,
  providerEventAt,
  receivedAt,
  reason,
  bounceType,
  bounceCode,
}) {
  const previousStatus = entry.status;
  let ignoredReason = null;

  const isExistingOlder =
    providerEventAt &&
    entry.providerEventAt &&
    providerEventAt.getTime() < new Date(entry.providerEventAt).getTime();

  if (previousStatus === "BOUNCED") {
    ignoredReason =
      targetStatus === "BOUNCED"
        ? "Duplicate bounce event ignored"
        : `Blocked ${targetStatus} transition after terminal BOUNCED`;
  } else if (previousStatus === "DELIVERED") {
    ignoredReason =
      targetStatus === "DELIVERED"
        ? "Duplicate delivery event ignored"
        : `Blocked ${targetStatus} transition after confirmed DELIVERED`;
  } else if (isExistingOlder) {
    ignoredReason = "Older providerEventAt timestamp ignored";
  }

  const resultingStatus = ignoredReason ? previousStatus : targetStatus;

  if (!Array.isArray(entry.eventHistory)) {
    entry.eventHistory = [];
  }
  entry.eventHistory.push({
    webhookRequestId,
    eventName,
    previousStatus,
    resultingStatus,
    providerEventAt,
    receivedAt,
    ...(reason ? { reason } : {}),
    ...(bounceCode ? { bounceCode } : {}),
    ...(ignoredReason ? { ignoredReason } : {}),
  });

  entry.lastWebhookEvent = eventName;
  entry.lastWebhookRequestId = webhookRequestId;
  entry.lastWebhookReceivedAt = receivedAt;

  if (!ignoredReason) {
    entry.status = targetStatus;
    if (
      !entry.providerEventAt ||
      (providerEventAt && providerEventAt.getTime() >= new Date(entry.providerEventAt).getTime())
    ) {
      entry.providerEventAt = providerEventAt;
    }

    if (targetStatus === "DELIVERED") {
      entry.deliveredAt = entry.deliveredAt || providerEventAt || receivedAt;
      entry.lastError = undefined;
    } else if (targetStatus === "BOUNCED") {
      entry.bouncedAt = entry.bouncedAt || providerEventAt || receivedAt;
      if (reason) entry.lastError = reason;
      if (bounceType) entry.bounceType = bounceType;
      if (bounceCode) entry.bounceCode = bounceCode;
    } else if (targetStatus === "FAILED") {
      entry.failedAt = providerEventAt || receivedAt;
      if (reason) entry.lastError = reason;
      if (bounceType) entry.bounceType = bounceType;
      if (bounceCode) entry.bounceCode = bounceCode;
    }
  }

  return { previousStatus, resultingStatus, ignoredReason };
}

const VERIFICATION_EVENT_NAMES = new Set([
  "ping",
  "verify",
  "verification",
  "webhook_verification",
  "url_verification",
  "test",
  "webhook_test",
]);

function isConnectivityVerificationRequest(body, rawBody, eventNames) {
  if (rawBody.trim() === "") return true;
  if (body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0) {
    return true;
  }
  if (
    eventNames.length > 0 &&
    eventNames.every((name) => VERIFICATION_EVENT_NAMES.has(name)) &&
    (body.event_message === undefined || Array.isArray(body.event_message))
  ) {
    return true;
  }
  return false;
}

/**
 * @desc    Dedicated ZeptoMail Delivery & Bounce Webhook Handler for Job Assistance Notifications
 * @route   POST /api/job-assistance/zeptomail/webhook
 * @access  Public (Authenticated via `producer-signature` HMAC-SHA256)
 */
export const handleZeptoMailWebhook = async (req, res) => {
  const webhookSecret = (process.env.ZEPTO_WEBHOOK_SECRET || "").trim();
  const signatureHeader = req.headers["producer-signature"];
  const hasRawBody = typeof req.rawBody === "string";
  const isZeroByteEmptyBody =
    !hasRawBody &&
    (req.headers["content-length"] === "0" || !req.headers["content-length"]) &&
    (!req.body || (typeof req.body === "object" && !Array.isArray(req.body) && Object.keys(req.body).length === 0));
  const rawBody = hasRawBody ? req.rawBody : isZeroByteEmptyBody ? "" : null;

  if (!webhookSecret) {
    console.error("❌ [ZeptoMail Webhook] ZEPTO_WEBHOOK_SECRET is not configured.");
    return res.status(500).json({
      success: false,
      message: "ZeptoMail webhook secret is not configured.",
    });
  }

  if (!signatureHeader) {
    return res.status(401).json({
      success: false,
      message: "Missing producer-signature header.",
    });
  }

  if (rawBody === null) {
    return res.status(400).json({
      success: false,
      message: "Missing raw request body.",
    });
  }

  const toleranceMs = Number.parseInt(process.env.ZEPTO_WEBHOOK_TOLERANCE_MS || String(DEFAULT_TOLERANCE_MS), 10);
  const sigCheck = verifyZeptoMailSignature({
    rawBody,
    signatureHeader,
    webhookSecret,
    toleranceMs: Number.isFinite(toleranceMs) && toleranceMs > 0 ? toleranceMs : DEFAULT_TOLERANCE_MS,
  });

  if (!sigCheck.valid) {
    console.error(`❌ [ZeptoMail Webhook] Signature verification failed: ${sigCheck.reason}`);
    return res.status(401).json({
      success: false,
      message: "Invalid ZeptoMail webhook signature.",
    });
  }

  const body = req.body ?? {};
  if (typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({
      success: false,
      message: "Malformed ZeptoMail webhook payload.",
    });
  }

  const rawEvents = Array.isArray(body.event_name)
    ? body.event_name
    : typeof body.event_name === "string"
    ? [body.event_name]
    : [];
  const eventNames = rawEvents.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean);

  // Legitimate HMAC-signed connectivity/verification ping returns HTTP 200 without DB writes
  if (isConnectivityVerificationRequest(body, rawBody, eventNames)) {
    return res.status(200).json({
      success: true,
      verified: true,
      message: "ZeptoMail webhook connectivity verified.",
    });
  }

  if (eventNames.length === 0 || !Array.isArray(body.event_message) || body.event_message.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Malformed ZeptoMail webhook event structure.",
    });
  }

  const primaryEventName = eventNames[0];
  const targetStatus =
    eventNames.map((name) => ZEPTO_EVENT_TO_STATUS[name]).find(Boolean) || null;

  const firstMsg = body.event_message[0] || {};
  const firstRequestId =
    firstMsg.request_id || firstMsg.email_info?.request_id || body.request_id || undefined;
  const eventId =
    String(body.webhook_request_id || "").trim() || deriveFallbackEventId(body, rawBody);

  const firstEventAt = parseProviderTimestamp(
    firstMsg.email_info?.bounced_time ||
      firstMsg.email_info?.delivered_time ||
      firstMsg.email_info?.processed_time ||
      firstMsg.event_data?.time ||
      firstMsg.email_info?.action_time,
    sigCheck.timestampMs
  );

  let claimResult;
  try {
    claimResult = await claimZeptoMailWebhookEventAtomically({
      eventId,
      eventName: primaryEventName,
      providerRequestId: firstRequestId,
      providerEventAt: firstEventAt,
    });
  } catch (claimErr) {
    console.error("❌ [ZeptoMail Webhook] Error claiming event:", claimErr.message);
    return res.status(500).json({ success: false, message: "Internal webhook claim error." });
  }

  if (claimResult.action === "DUPLICATE_DONE") {
    return res.status(200).json({
      success: true,
      duplicate: true,
      message: "ZeptoMail webhook event already processed.",
    });
  }

  if (claimResult.action === "CONCURRENT_PROCESSING") {
    return res.status(409).json({
      success: false,
      retryable: true,
      message: "ZeptoMail webhook event is currently being processed.",
    });
  }

  const { eventRecord, processingToken } = claimResult;

  try {
    if (!targetStatus) {
      await ZeptoMailWebhookEvent.findOneAndUpdate(
        { _id: eventRecord._id, processingToken },
        {
          $set: {
            status: "IGNORED",
            errorMessage: `Non-delivery event type: ${primaryEventName}`,
            processedAt: new Date(),
          },
        }
      );
      return res.status(200).json({
        success: true,
        ignored: true,
        message: "Non-delivery ZeptoMail event acknowledged.",
      });
    }

    const receivedAt = new Date();
    let matchedCount = 0;
    let firstLeadId = null;
    let firstNotificationKey = null;

    for (const msg of body.event_message) {
      if (!msg || typeof msg !== "object") continue;

      const reqId = String(
        msg.request_id || msg.email_info?.request_id || body.request_id || ""
      ).trim();

      if (!reqId) continue;

      // Correlate STRICTLY by stored ZeptoMail providerRequestId (never by email address alone)
      const initialLead = await JobAssistanceLead.findOne({
        $or: [
          { "notificationLog.emailDeliveries.providerRequestId": reqId },
          { "notificationLog.activationEmailRequestId": reqId },
        ],
      });

      if (!initialLead) {
        console.warn(
          `⚠️ [ZeptoMail Webhook] Unknown providerRequestId ${safeMaskRequestId(reqId)} for event ${primaryEventName}`
        );
        continue;
      }

      const providerEventAt = parseProviderTimestamp(
        msg.email_info?.bounced_time ||
          msg.email_info?.delivered_time ||
          msg.email_info?.processed_time ||
          msg.event_data?.time ||
          msg.email_info?.action_time,
        sigCheck.timestampMs
      );
      const reason =
        msg.bounce_details?.reason ||
        msg.event_data?.reason ||
        msg.event_data?.diagnostic_message ||
        msg.reason ||
        undefined;
      const bounceType = msg.bounce_details?.type || msg.event_data?.bounce_type || undefined;
      const bounceCode = msg.bounce_details?.code || msg.event_data?.code || undefined;

      await retryOnVersionConflict(async () => {
        const lead = await JobAssistanceLead.findById(initialLead._id);
        if (!lead) return;
        if (!lead.notificationLog) lead.notificationLog = {};
        if (!Array.isArray(lead.notificationLog.emailDeliveries)) {
          lead.notificationLog.emailDeliveries = [];
        }

        let entry = lead.notificationLog.emailDeliveries.find(
          (item) => item.providerRequestId === reqId
        );

        // Backfill entry if a legacy record only stored activationEmailRequestId
        if (!entry && lead.notificationLog.activationEmailRequestId === reqId) {
          lead.notificationLog.emailDeliveries.push({
            notificationKey: "ACTIVATION",
            notificationType: "ACTIVATION",
            recipientType: "CANDIDATE",
            recipientEmail: lead.email,
            status:
              lead.notificationLog.activationEmailStatus &&
              lead.notificationLog.activationEmailStatus !== "NONE"
                ? lead.notificationLog.activationEmailStatus
                : "PROVIDER_ACCEPTED",
            provider: "zeptomail",
            providerRequestId: reqId,
            acceptedAt: lead.notificationLog.activationEmailAcceptedAt || lead.notificationLog.activationEmailSentAt,
          });
          entry = lead.notificationLog.emailDeliveries[lead.notificationLog.emailDeliveries.length - 1];
        }

        if (!entry) return;

        matchedCount += 1;
        if (!firstLeadId) firstLeadId = lead._id;
        if (!firstNotificationKey) firstNotificationKey = entry.notificationKey;

        applyDeliveryTransition(entry, {
          targetStatus,
          webhookRequestId: eventId,
          eventName: primaryEventName,
          providerEventAt,
          receivedAt,
          reason,
          bounceType,
          bounceCode,
        });

        // Mirror to top-level activation fields ONLY when the matched notification IS ACTIVATION
        if (
          entry.notificationKey === "ACTIVATION" ||
          lead.notificationLog.activationEmailRequestId === reqId
        ) {
          lead.notificationLog.activationEmailStatus = entry.status;
          lead.notificationLog.activationEmailLastWebhookAt = receivedAt;
          if (entry.status === "DELIVERED") {
            lead.notificationLog.activationEmailDeliveredAt = entry.deliveredAt;
            lead.notificationLog.activationEmailLastError = undefined;
          } else if (entry.status === "BOUNCED") {
            lead.notificationLog.activationEmailBouncedAt = entry.bouncedAt;
            if (entry.lastError) lead.notificationLog.activationEmailLastError = entry.lastError;
          } else if (entry.status === "FAILED") {
            lead.notificationLog.activationEmailFailedAt = entry.failedAt;
            if (entry.lastError) lead.notificationLog.activationEmailLastError = entry.lastError;
          }
        }

        await lead.save();
      });
    }

    if (matchedCount === 0) {
      await ZeptoMailWebhookEvent.findOneAndUpdate(
        { _id: eventRecord._id, processingToken },
        {
          $set: {
            status: "IGNORED",
            errorMessage: "No matching Job Assistance notification found for providerRequestId",
            processedAt: new Date(),
          },
        }
      );
      return res.status(200).json({
        success: true,
        ignored: true,
        message: "No matching email notification found for event.",
      });
    }

    await ZeptoMailWebhookEvent.findOneAndUpdate(
      { _id: eventRecord._id, processingToken },
      {
        $set: {
          status: "PROCESSED",
          leadId: firstLeadId,
          notificationKey: firstNotificationKey,
          processedAt: new Date(),
        },
      }
    );

    console.log(
      `✉️ [ZeptoMail Webhook] Processed ${primaryEventName} (reqId=${safeMaskRequestId(firstRequestId)}) -> ${targetStatus}`
    );

    return res.status(200).json({
      success: true,
      event: primaryEventName,
      status: targetStatus,
    });
  } catch (error) {
    console.error("❌ [ZeptoMail Webhook] Processing failure:", error.message);
    try {
      await ZeptoMailWebhookEvent.findOneAndUpdate(
        { _id: eventRecord._id, processingToken },
        {
          $set: {
            status: "FAILED",
            errorMessage: error.message || "Unknown processing error",
          },
        }
      );
    } catch {
      // ignore tracking save error
    }
    return res.status(500).json({
      success: false,
      message: "ZeptoMail webhook processing failed; safe to retry.",
    });
  }
};
