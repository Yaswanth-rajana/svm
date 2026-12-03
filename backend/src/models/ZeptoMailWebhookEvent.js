import mongoose from "mongoose";

const zeptoMailWebhookEventSchema = new mongoose.Schema(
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
    providerRequestId: {
      type: String,
      index: true,
    },
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobAssistanceLead",
    },
    notificationKey: {
      type: String,
    },
    providerEventAt: {
      type: Date,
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
    collection: "zeptomail_webhook_events",
  }
);

export default mongoose.model("ZeptoMailWebhookEvent", zeptoMailWebhookEventSchema);
