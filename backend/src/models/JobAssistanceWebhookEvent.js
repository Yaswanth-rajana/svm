import mongoose from "mongoose";

const jobAssistanceWebhookEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
    },
    event: {
      type: String,
      required: true,
      index: true,
    },
    subscriptionId: {
      type: String,
      index: true,
    },
    paymentId: {
      type: String,
      index: true,
    },
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobAssistanceLead",
    },
    eventCreatedAt: {
      type: Number,
    },
    status: {
      type: String,
      enum: ["PROCESSING", "PROCESSED", "IGNORED", "FAILED"],
      default: "PROCESSING",
      index: true,
    },
    processingToken: {
      type: String,
    },
    processingStartedAt: {
      type: Date,
    },
    errorMessage: {
      type: String,
    },
    processedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    collection: "job_assistance_webhook_events",
  }
);

export default mongoose.model("JobAssistanceWebhookEvent", jobAssistanceWebhookEventSchema);
