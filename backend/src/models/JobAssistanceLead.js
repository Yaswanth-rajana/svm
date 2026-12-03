import mongoose from "mongoose";

const resumeSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true },
    storedKey: { type: String, required: true },
    fileUrl: { type: String },
    fileSize: { type: Number, required: true },
    mimeType: { type: String, default: "application/pdf" },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const attributionSchema = new mongoose.Schema(
  {
    utm_source: { type: String, trim: true, maxlength: 200 },
    utm_medium: { type: String, trim: true, maxlength: 200 },
    utm_campaign: { type: String, trim: true, maxlength: 500 },
    utm_content: { type: String, trim: true, maxlength: 500 },
    utm_term: { type: String, trim: true, maxlength: 500 },
    fbclid: { type: String, trim: true, maxlength: 1000 },
    landingPage: { type: String, trim: true, maxlength: 2000 },
    referrer: { type: String, trim: true, maxlength: 2000 },
    capturedAt: { type: Date },
  },
  { _id: false }
);

const paymentHistorySchema = new mongoose.Schema(
  {
    razorpayPaymentId: { type: String, trim: true },
    razorpayInvoiceId: { type: String, trim: true },
    razorpaySubscriptionId: { type: String, trim: true },
    baseAmount: { type: Number },
    gstRate: { type: Number },
    gstAmount: { type: Number },
    amount: { type: Number, required: true }, // INR (e.g. 299)
    amountPaise: { type: Number, required: true }, // Paise (e.g. 29900)
    currency: { type: String, default: "INR" },
    status: {
      type: String,
      enum: ["AUTHORIZED", "CAPTURED", "FAILED", "REFUNDED"],
      required: true,
    },
    paymentType: {
      type: String,
      enum: ["AUTH", "INITIAL", "RENEWAL", "RETRY", "ONE_TIME"],
      default: "RENEWAL",
    },
    billingCycle: { type: Number },
    method: { type: String, trim: true }, // e.g. upi, card, emandate (no sensitive credentials)
    failureReason: { type: String, trim: true },
    failureCode: { type: String, trim: true },
    paidAt: { type: Date },
    failedAt: { type: Date },
    webhookEventId: { type: String, trim: true },
  },
  { _id: false }
);

const emailDeliveryEventSchema = new mongoose.Schema(
  {
    webhookRequestId: { type: String, trim: true },
    eventName: { type: String, trim: true },
    previousStatus: { type: String, trim: true },
    resultingStatus: { type: String, trim: true },
    providerEventAt: { type: Date },
    receivedAt: { type: Date },
    reason: { type: String, trim: true },
    bounceCode: { type: String, trim: true },
    ignoredReason: { type: String, trim: true },
  },
  { _id: false }
);

const emailDeliverySchema = new mongoose.Schema(
  {
    notificationKey: { type: String, required: true, trim: true },
    notificationType: { type: String, required: true, trim: true },
    recipientType: { type: String, enum: ["CANDIDATE", "ADMIN"], default: "CANDIDATE" },
    recipientEmail: { type: String, trim: true, lowercase: true },
    status: {
      type: String,
      enum: [
        "CLAIMED",
        "SUBMITTED",
        "PROVIDER_ACCEPTED",
        "DELIVERED",
        "FAILED",
        "BOUNCED",
      ],
      required: true,
    },
    provider: { type: String, default: "zeptomail" },
    providerRequestId: { type: String, trim: true },
    providerMessage: { type: String, trim: true },
    httpStatus: { type: Number },
    attempts: { type: Number, default: 1 },
    claimedAt: { type: Date },
    submittedAt: { type: Date },
    acceptedAt: { type: Date },
    deliveredAt: { type: Date },
    failedAt: { type: Date },
    bouncedAt: { type: Date },
    lastWebhookEvent: { type: String, trim: true },
    lastWebhookRequestId: { type: String, trim: true },
    providerEventAt: { type: Date },
    lastWebhookReceivedAt: { type: Date },
    bounceType: { type: String, trim: true },
    bounceCode: { type: String, trim: true },
    lastError: { type: String, trim: true },
    eventHistory: { type: [emailDeliveryEventSchema], default: [] },
  },
  { _id: false }
);

const notificationLogSchema = new mongoose.Schema(
  {
    activationEmailSentAt: { type: Date },
    activationEmailStatus: {
      type: String,
      enum: [
        "NONE",
        "CLAIMED",
        "SUBMITTED",
        "PROVIDER_ACCEPTED",
        "DELIVERED",
        "FAILED",
        "BOUNCED",
      ],
      default: "NONE",
    },
    activationEmailRequestId: { type: String, trim: true },
    activationEmailHttpStatus: { type: Number },
    activationEmailClaimedAt: { type: Date },
    activationEmailSubmittedAt: { type: Date },
    activationEmailAcceptedAt: { type: Date },
    activationEmailDeliveredAt: { type: Date },
    activationEmailBouncedAt: { type: Date },
    activationEmailFailedAt: { type: Date },
    activationEmailLastWebhookAt: { type: Date },
    activationEmailLastError: { type: String, trim: true },
    lastRenewalNotifiedPaymentId: { type: String },
    lastFailureNotifiedKey: { type: String },
    cancelScheduledEmailSentAt: { type: Date },
    cancellationEmailSentAt: { type: Date },
    haltedEmailSentAt: { type: Date },
    adminActivationEmailSentAt: { type: Date },
    inFlightClaims: { type: mongoose.Schema.Types.Mixed, default: undefined },
    inFlightKeyClaims: { type: mongoose.Schema.Types.Mixed, default: undefined },
    emailDeliveries: { type: [emailDeliverySchema], default: [] },
  },
  { _id: false }
);

const jobAssistanceLeadSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 255,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    workingProfile: {
      type: String,
      required: true,
      trim: true,
    },
    experience: {
      type: String,
      required: true,
      trim: true,
    },
    preferredRole: {
      type: String,
      required: false,
      trim: true,
      default: "General / Not Specified",
    },
    preferredLocation: {
      type: String,
      required: false,
      trim: true,
      maxlength: 200,
      default: "Not Specified",
    },
    resume: {
      type: resumeSchema,
      required: false,
      default: undefined,
    },
    service: {
      type: String,
      default: "job-assistance",
    },
    baseAmount: {
      type: Number,
      default: 253.39,
    },
    gstRate: {
      type: Number,
      default: 18,
    },
    gstAmount: {
      type: Number,
      default: 45.61,
    },
    amount: {
      type: Number,
      default: 299,
    },
    amountPaise: {
      type: Number,
      required: true,
      default: 29900,
    },
    currency: {
      type: String,
      default: "INR",
    },
    paymentPlan: {
      type: String,
      enum: ["MONTHLY_SINGLE", "MONTHLY_AUTOPAY"],
      default: "MONTHLY_AUTOPAY",
    },
    paymentStatus: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED"],
      default: "PENDING",
    },

    // Legacy one-time order fields (preserved for existing records)
    razorpayOrderId: {
      type: String,
      index: true,
    },
    razorpayPaymentId: {
      type: String,
      index: true,
    },
    razorpaySignature: {
      type: String,
    },

    // Recurring Razorpay Subscription fields
    razorpaySubscriptionId: {
      type: String,
      unique: true,
      sparse: true,
    },
    razorpayPlanId: {
      type: String,
      index: true,
    },
    razorpayCustomerId: {
      type: String,
    },
    subscriptionStatus: {
      type: String,
      enum: [
        "NONE",
        "CREATED",
        "AUTHENTICATED",
        "ACTIVE",
        "PENDING",
        "HALTED",
        "PAUSED",
        "CANCELLED",
        "COMPLETED",
        "EXPIRED",
        "FAILED",
      ],
      default: "NONE",
      index: true,
    },
    subscriptionAuthenticatedAt: {
      type: Date,
    },
    subscriptionStartedAt: {
      type: Date,
    },
    currentPeriodStart: {
      type: Date,
    },
    currentPeriodEnd: {
      type: Date,
    },
    paidThroughAt: {
      type: Date,
    },
    nextBillingAt: {
      type: Date,
    },
    cancelledAt: {
      type: Date,
    },
    cancelAtCycleEnd: {
      type: Boolean,
      default: false,
    },
    scheduledCancelAt: {
      type: Date,
    },
    lastPaymentAt: {
      type: Date,
    },
    lastPaymentStatus: {
      type: String,
      enum: ["NONE", "AUTHORIZED", "CAPTURED", "FAILED", "REFUNDED"],
      default: "NONE",
    },
    paidCyclesCount: {
      type: Number,
      default: 0,
    },
    authAttemptsCount: {
      type: Number,
      default: 0,
    },
    shortUrl: {
      type: String,
    },
    lastWebhookEventCreatedAt: {
      type: Number, // Razorpay event unix timestamp to ignore stale out-of-order deliveries
    },
    paymentHistory: {
      type: [paymentHistorySchema],
      default: [],
    },
    notificationLog: {
      type: notificationLogSchema,
      default: () => ({}),
    },

    receiptNumber: {
      type: String,
      unique: true,
      sparse: true,
    },
    paymentDate: {
      type: Date,
    },
    paymentMethod: {
      type: String,
    },
    recurringConsentAccepted: {
      type: Boolean,
      default: false,
    },
    recurringConsentAcceptedAt: {
      type: Date,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    verificationToken: {
      type: String,
    },
    attribution: {
      type: attributionSchema,
      default: undefined,
    },
    failureReason: {
      type: String,
    },
    notes: {
      type: String,
    },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
    collection: "job_assistance_leads",
  }
);

jobAssistanceLeadSchema.index({ phone: 1, createdAt: -1 });
jobAssistanceLeadSchema.index({ email: 1, createdAt: -1 });
jobAssistanceLeadSchema.index(
  { "paymentHistory.razorpayPaymentId": 1 },
  { unique: true, sparse: true }
);

export default mongoose.model("JobAssistanceLead", jobAssistanceLeadSchema);
