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
      required: true,
      trim: true,
      enum: [
        "Cloud Engineer",
        "DevOps Engineer",
        "Server Engineer",
        "Virtualization Engineer",
        "Storage Engineer",
        "Backup Engineer",
        "Other",
      ],
    },
    preferredLocation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    resume: {
      type: resumeSchema,
      required: true,
    },
    service: {
      type: String,
      default: "job-assistance",
    },
    amount: {
      type: Number,
      default: 299,
    },
    amountPaise: {
      type: Number,
      default: 29900,
    },
    currency: {
      type: String,
      default: "INR",
    },
    paymentPlan: {
      type: String,
      default: "MONTHLY_SINGLE",
    },
    paymentStatus: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED"],
      default: "PENDING",
    },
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
    isVerified: {
      type: Boolean,
      default: true,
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
    collection: "job_assistance_leads",
  }
);

jobAssistanceLeadSchema.index({ phone: 1, createdAt: -1 });
jobAssistanceLeadSchema.index({ email: 1, createdAt: -1 });

export default mongoose.model("JobAssistanceLead", jobAssistanceLeadSchema);
