import mongoose from "mongoose";

const jobAssistanceRegistrationLockSchema = new mongoose.Schema(
  {
    lockKey: {
      type: String,
      required: true,
      unique: true,
    },
    ownerToken: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },
    },
  },
  {
    timestamps: true,
    collection: "job_assistance_registration_locks",
  }
);

export default mongoose.model(
  "JobAssistanceRegistrationLock",
  jobAssistanceRegistrationLockSchema
);
