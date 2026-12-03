export function formatDisplayDate(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getPricingDisplay(data = {}) {
  const totalNum = Number(data?.amount);
  const resolvedTotal = Number.isFinite(totalNum) && totalNum > 0 ? totalNum : 299;
  const totalPaise = Math.round(resolvedTotal * 100);
  const gstRateNum = Number.isFinite(Number(data?.gstRate)) ? Number(data.gstRate) : 18;
  const hasExplicitBreakdown =
    data?.baseAmount != null &&
    data?.gstAmount != null &&
    Math.round((Number(data.baseAmount) + Number(data.gstAmount)) * 100) === totalPaise;

  const basePaise = hasExplicitBreakdown
    ? Math.round(Number(data.baseAmount) * 100)
    : gstRateNum > 0
    ? Math.round((totalPaise * 100) / (100 + gstRateNum))
    : totalPaise;
  const gstPaise = hasExplicitBreakdown ? Math.round(Number(data.gstAmount) * 100) : totalPaise - basePaise;

  const totalDisplay =
    totalPaise % 100 === 0 ? String(Math.round(totalPaise / 100)) : (totalPaise / 100).toFixed(2);

  return {
    baseAmount: (basePaise / 100).toFixed(2),
    gstRate: gstRateNum,
    gstAmount: (gstPaise / 100).toFixed(2),
    totalAmount: totalDisplay,
    totalAmountFormatted: (totalPaise / 100).toFixed(2),
    hasGst: gstRateNum > 0 && gstPaise > 0,
  };
}

export function getStatusPresentation(data = {}) {
  const amountLabel = `₹${getPricingDisplay(data).totalAmount}`;
  if (data.paymentPlan === 'MONTHLY_SINGLE') {
    const isPaid = data.paymentStatus === 'PAID';
    return {
      isLegacySingle: true,
      isPaymentConfirmed: isPaid,
      badge: isPaid ? 'One-Time Payment Confirmed' : 'Payment Pending',
      headline: isPaid
        ? 'Your Job Assistance Registration is Confirmed!'
        : 'Job Assistance Registration Pending Payment',
      subtext: isPaid
        ? 'Thank you for registering with SMVEN Job Assistance (one-time payment for Month 1).'
        : 'Your one-time Job Assistance payment has not been confirmed yet.',
      accent: isPaid ? 'emerald' : 'amber',
    };
  }

  const status = data.subscriptionStatus || 'CREATED';
  const isPaid = data.paymentStatus === 'PAID';
  const isCancelScheduled = Boolean(data.cancelAtCycleEnd && status !== 'CANCELLED');

  if (isCancelScheduled) {
    return {
      isLegacySingle: false,
      isPaymentConfirmed: isPaid,
      badge: 'Cancellation Scheduled',
      headline: 'Subscription Cancellation Scheduled',
      subtext: `Your subscription will remain active until ${
        formatDisplayDate(data.scheduledCancelAt || data.currentPeriodEnd || data.paidThroughAt) ||
        'the end of this billing cycle'
      }, with no further renewals.`,
      accent: 'amber',
    };
  }

  if (status === 'ACTIVE' && !isPaid) {
    if (data.paymentStatus === 'FAILED') {
      return {
        isLegacySingle: false,
        isPaymentConfirmed: false,
        badge: 'Payment Failed',
        headline: 'Subscription Payment Failed',
        subtext:
          `Your ${amountLabel} payment could not be captured. Please retry payment or update your AutoPay method before activation completes.`,
        accent: 'rose',
      };
    }
    return {
      isLegacySingle: false,
      isPaymentConfirmed: false,
      badge: 'Payment Confirmation Pending',
      headline: `Awaiting ${amountLabel} Payment Confirmation`,
      subtext:
        `Your AutoPay setup was received, and we are waiting for Razorpay to confirm ${amountLabel} payment capture before activating your subscription.`,
      accent: 'amber',
    };
  }

  switch (status) {
    case 'ACTIVE':
      return {
        isLegacySingle: false,
        isPaymentConfirmed: true,
        badge: 'Subscription Active (AutoPay)',
        headline: 'Your Job Assistance Subscription is Active!',
        subtext:
          `Your ${amountLabel}/month AutoPay subscription is active. Our career team will review your profile and onboard you.`,
        accent: 'emerald',
      };
    case 'AUTHENTICATED':
      return {
        isLegacySingle: false,
        isPaymentConfirmed: isPaid,
        badge: isPaid ? 'Payment Captured — Finalizing' : 'Mandate Authorized — Activating',
        headline: 'AutoPay Mandate Authorized!',
        subtext: isPaid
          ? `Your ${amountLabel} payment is captured and your subscription is finalizing activation.`
          : `We have verified your Razorpay mandate authorization. Final activation completes once ${amountLabel} payment capture is confirmed.`,
        accent: 'blue',
      };
    case 'PENDING':
      return {
        isLegacySingle: false,
        isPaymentConfirmed: isPaid,
        badge: 'Payment Pending (Retry Scheduled)',
        headline: 'Subscription Payment Pending',
        subtext:
          'A recurring payment attempt is pending confirmation or retry. You can resolve or update your AutoPay method below.',
        accent: 'amber',
      };
    case 'HALTED':
      return {
        isLegacySingle: false,
        isPaymentConfirmed: false,
        badge: 'Subscription Halted',
        headline: 'Subscription Halted Due to Payment Failure',
        subtext:
          'Automatic retries were exhausted. Please update your payment method to reactivate Job Assistance.',
        accent: 'rose',
      };
    case 'FAILED':
      return {
        isLegacySingle: false,
        isPaymentConfirmed: false,
        badge: 'Payment Failed',
        headline: 'Subscription Payment Failed',
        subtext:
          `Your initial ${amountLabel} subscription payment failed or was not captured. Please re-register or contact support.`,
        accent: 'rose',
      };
    case 'CANCELLED':
      return {
        isLegacySingle: false,
        isPaymentConfirmed: isPaid,
        badge: 'Subscription Cancelled',
        headline: 'Your Subscription Has Been Cancelled',
        subtext: `No further ${amountLabel}/month charges will be collected.`,
        accent: 'gray',
      };
    default:
      return {
        isLegacySingle: false,
        isPaymentConfirmed: false,
        badge: 'Authorization Processing',
        headline: 'Subscription Authorization Received',
        subtext: 'We are syncing final subscription and payment confirmation with Razorpay.',
        accent: 'blue',
      };
  }
}
