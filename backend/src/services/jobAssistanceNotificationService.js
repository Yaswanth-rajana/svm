import crypto from "crypto";
import JobAssistanceLead from "../models/JobAssistanceLead.js";
import { retryOnVersionConflict } from "./jobAssistanceSubscriptionService.js";

const CLAIM_LEASE_TTL_MS = 60 * 1000;

function upsertEmailDeliveryOnLead(lead, entry) {
  if (!lead.notificationLog) {
    lead.notificationLog = {};
  }
  if (!Array.isArray(lead.notificationLog.emailDeliveries)) {
    lead.notificationLog.emailDeliveries = [];
  }

  const list = lead.notificationLog.emailDeliveries;
  const idx = list.findIndex((item) => item.notificationKey === entry.notificationKey);

  if (idx !== -1) {
    const existing = list[idx];
    const nextAttempts = entry.incrementAttempt
      ? (existing.attempts || 1) + 1
      : existing.attempts || 1;
    Object.assign(existing, {
      ...entry,
      attempts: nextAttempts,
    });
    delete existing.incrementAttempt;
  } else {
    const cleanEntry = { ...entry, attempts: entry.attempts || 1 };
    delete cleanEntry.incrementAttempt;
    list.push(cleanEntry);
  }
}

/**
 * Legacy helper retained for compatibility: atomically marks a timestamp flag immediately.
 * Prefer `deliverTrackedLeadNotification` for retry-safe provider-confirmed tracking.
 */
export async function claimLeadNotificationFlag(leadId, flagField, timestamp = new Date()) {
  if (!leadId || !flagField) return false;
  const path = `notificationLog.${flagField}`;
  const updated = await JobAssistanceLead.findOneAndUpdate(
    {
      _id: leadId,
      $or: [{ [path]: { $exists: false } }, { [path]: null }],
    },
    { $set: { [path]: timestamp } },
    { new: true }
  );
  return Boolean(updated);
}

/**
 * Legacy helper retained for compatibility: atomically claims a per-event/payment notification key.
 * Prefer `deliverTrackedLeadNotification` for retry-safe provider-confirmed tracking.
 */
export async function claimLeadNotificationKey(leadId, keyField, keyValue) {
  if (!leadId || !keyField || !keyValue) return false;
  const path = `notificationLog.${keyField}`;
  const updated = await JobAssistanceLead.findOneAndUpdate(
    {
      _id: leadId,
      [path]: { $ne: keyValue },
    },
    { $set: { [path]: keyValue } },
    { new: true }
  );
  return Boolean(updated);
}

async function acquireNotificationLease({
  leadId,
  flagField,
  keyField,
  keyValue,
}) {
  if (!leadId || (!flagField && (!keyField || !keyValue))) {
    return { acquired: false, token: null };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + CLAIM_LEASE_TTL_MS);
  const token = crypto.randomUUID();

  if (flagField) {
    const flagPath = `notificationLog.${flagField}`;
    const leasePath = `notificationLog.inFlightClaims.${flagField}`;
    const setPayload = {
      [leasePath]: { token, claimedAt: now, expiresAt },
    };
    if (flagField === "activationEmailSentAt") {
      setPayload["notificationLog.activationEmailStatus"] = "CLAIMED";
      setPayload["notificationLog.activationEmailClaimedAt"] = now;
    }

    const updated = await JobAssistanceLead.findOneAndUpdate(
      {
        _id: leadId,
        $and: [
          { $or: [{ [flagPath]: { $exists: false } }, { [flagPath]: null }] },
          {
            $or: [
              { [`${leasePath}.expiresAt`]: { $exists: false } },
              { [`${leasePath}.expiresAt`]: { $lt: now } },
            ],
          },
        ],
      },
      { $set: setPayload },
      { new: true }
    );

    return {
      acquired: Boolean(updated),
      token: updated ? token : null,
      claimedAt: now,
    };
  }

  const keyPath = `notificationLog.${keyField}`;
  const leasePath = `notificationLog.inFlightKeyClaims.${keyField}`;
  const updated = await JobAssistanceLead.findOneAndUpdate(
    {
      _id: leadId,
      [keyPath]: { $ne: keyValue },
      $or: [
        { [`${leasePath}.keyValue`]: { $ne: keyValue } },
        { [`${leasePath}.expiresAt`]: { $exists: false } },
        { [`${leasePath}.expiresAt`]: { $lt: now } },
      ],
    },
    {
      $set: {
        [leasePath]: { keyValue, token, claimedAt: now, expiresAt },
      },
    },
    { new: true }
  );

  return {
    acquired: Boolean(updated),
    token: updated ? token : null,
    claimedAt: now,
  };
}

async function persistNotificationStage({
  leadId,
  flagField,
  keyField,
  keyValue,
  token,
  stage,
  notificationKey,
  notificationType,
  recipientType,
  recipientEmail,
  claimedAt,
  result,
}) {
  await retryOnVersionConflict(async () => {
    const lead = await JobAssistanceLead.findById(leadId);
    if (!lead) return;
    if (!lead.notificationLog) lead.notificationLog = {};

    const now = new Date();
    const isActivation = flagField === "activationEmailSentAt";
    const resolvedRecipientEmail =
      recipientEmail ||
      (recipientType === "ADMIN"
        ? (process.env.ADMIN_EMAIL || "").trim().toLowerCase() || undefined
        : lead.email);

    if (stage === "SUBMITTED") {
      const existing = (lead.notificationLog.emailDeliveries || []).find(
        (d) => d.notificationKey === notificationKey
      );
      upsertEmailDeliveryOnLead(lead, {
        notificationKey,
        notificationType,
        recipientType,
        ...(resolvedRecipientEmail ? { recipientEmail: resolvedRecipientEmail } : {}),
        status: "SUBMITTED",
        claimedAt: claimedAt || existing?.claimedAt || now,
        submittedAt: now,
        lastError: undefined,
        incrementAttempt: Boolean(existing),
      });
      if (isActivation) {
        lead.notificationLog.activationEmailStatus = "SUBMITTED";
        lead.notificationLog.activationEmailSubmittedAt = now;
        lead.notificationLog.activationEmailLastError = undefined;
      }
      await lead.save();
      return;
    }

    if (stage === "PROVIDER_ACCEPTED") {
      const acceptedAt = result?.acceptedAt || now;
      if (flagField) {
        lead.notificationLog[flagField] = acceptedAt;
        if (
          lead.notificationLog.inFlightClaims?.[flagField]?.token === token ||
          lead.notificationLog.inFlightClaims?.[flagField]
        ) {
          const claims = { ...(lead.notificationLog.inFlightClaims || {}) };
          delete claims[flagField];
          lead.notificationLog.inFlightClaims = Object.keys(claims).length ? claims : undefined;
        }
      } else if (keyField && keyValue) {
        lead.notificationLog[keyField] = keyValue;
        if (lead.notificationLog.inFlightKeyClaims?.[keyField]?.token === token) {
          const claims = { ...(lead.notificationLog.inFlightKeyClaims || {}) };
          delete claims[keyField];
          lead.notificationLog.inFlightKeyClaims = Object.keys(claims).length ? claims : undefined;
        }
      }

      upsertEmailDeliveryOnLead(lead, {
        notificationKey,
        notificationType,
        recipientType,
        ...(resolvedRecipientEmail ? { recipientEmail: resolvedRecipientEmail } : {}),
        status: "PROVIDER_ACCEPTED",
        provider: "zeptomail",
        providerRequestId: result?.providerRequestId || undefined,
        providerMessage: result?.providerMessage || "Accepted by ZeptoMail",
        httpStatus: result?.httpStatus || 200,
        submittedAt: result?.submittedAt || undefined,
        acceptedAt,
        lastError: undefined,
      });

      if (isActivation) {
        lead.notificationLog.activationEmailStatus = "PROVIDER_ACCEPTED";
        lead.notificationLog.activationEmailRequestId = result?.providerRequestId || undefined;
        lead.notificationLog.activationEmailHttpStatus = result?.httpStatus || 200;
        lead.notificationLog.activationEmailAcceptedAt = acceptedAt;
        lead.notificationLog.activationEmailFailedAt = undefined;
        lead.notificationLog.activationEmailLastError = undefined;
      }

      await lead.save();
      return;
    }

    if (stage === "FAILED") {
      const failedAt = result?.failedAt || now;
      const errMessage = result?.errorMessage || "Email provider request failed";

      // Release in-flight lease WITHOUT marking flag/key complete so retries can recover cleanly
      if (flagField && lead.notificationLog.inFlightClaims?.[flagField]?.token === token) {
        const claims = { ...(lead.notificationLog.inFlightClaims || {}) };
        delete claims[flagField];
        lead.notificationLog.inFlightClaims = Object.keys(claims).length ? claims : undefined;
      } else if (keyField && lead.notificationLog.inFlightKeyClaims?.[keyField]?.token === token) {
        const claims = { ...(lead.notificationLog.inFlightKeyClaims || {}) };
        delete claims[keyField];
        lead.notificationLog.inFlightKeyClaims = Object.keys(claims).length ? claims : undefined;
      }

      upsertEmailDeliveryOnLead(lead, {
        notificationKey,
        notificationType,
        recipientType,
        status: "FAILED",
        provider: "zeptomail",
        providerRequestId: result?.providerRequestId || undefined,
        httpStatus: result?.httpStatus ?? undefined,
        submittedAt: result?.submittedAt || undefined,
        failedAt,
        lastError: errMessage,
      });

      if (isActivation) {
        lead.notificationLog.activationEmailStatus = "FAILED";
        lead.notificationLog.activationEmailHttpStatus = result?.httpStatus ?? undefined;
        lead.notificationLog.activationEmailFailedAt = failedAt;
        lead.notificationLog.activationEmailLastError = errMessage;
      }

      await lead.save();
    }
  });
}

/**
 * Atomically claims, dispatches, awaits ZeptoMail acceptance, and persists delivery metadata.
 * Prevents duplicate sends across concurrent webhook/verify calls while allowing retries after failures.
 */
export async function deliverTrackedLeadNotification({
  leadId,
  flagField,
  keyField,
  keyValue,
  notificationKey,
  notificationType,
  recipientType = "CANDIDATE",
  recipientEmail,
  sendFn,
}) {
  const effectiveKey =
    notificationKey ||
    (flagField ? `${notificationType || flagField}` : `${notificationType || keyField}:${keyValue}`);

  const { acquired, token, claimedAt } = await acquireNotificationLease({
    leadId,
    flagField,
    keyField,
    keyValue,
  });

  if (!acquired) {
    return {
      claimed: false,
      sent: false,
      deduplicated: true,
      status: "DEDUPLICATED",
    };
  }

  await persistNotificationStage({
    leadId,
    flagField,
    keyField,
    keyValue,
    token,
    stage: "SUBMITTED",
    notificationKey: effectiveKey,
    notificationType: notificationType || effectiveKey,
    recipientType,
    recipientEmail,
    claimedAt,
  });

  let sendResult;
  try {
    sendResult = await sendFn();
  } catch (err) {
    sendResult = {
      success: false,
      status: "FAILED",
      httpStatus: err?.response?.status ?? null,
      errorMessage: err?.message || "Unexpected email dispatch error",
      failedAt: new Date(),
    };
  }

  if (sendResult?.success) {
    await persistNotificationStage({
      leadId,
      flagField,
      keyField,
      keyValue,
      token,
      stage: "PROVIDER_ACCEPTED",
      notificationKey: effectiveKey,
      notificationType: notificationType || effectiveKey,
      recipientType,
      recipientEmail,
      claimedAt,
      result: sendResult,
    });
    return {
      claimed: true,
      sent: true,
      deduplicated: false,
      ...sendResult,
    };
  }

  await persistNotificationStage({
    leadId,
    flagField,
    keyField,
    keyValue,
    token,
    stage: "FAILED",
    notificationKey: effectiveKey,
    notificationType: notificationType || effectiveKey,
    recipientType,
    recipientEmail,
    claimedAt,
    result: sendResult,
  });

  return {
    claimed: true,
    sent: false,
    deduplicated: false,
    retryable: true,
    ...(sendResult || { status: "FAILED" }),
  };
}
