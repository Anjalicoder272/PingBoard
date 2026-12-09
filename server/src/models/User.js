import mongoose from "mongoose";
import crypto from "node:crypto";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    // Empty for accounts created with Google/GitHub until they set a password.
    passwordHash: { type: String, default: null },
    googleId: { type: String, default: undefined },
    githubId: { type: String, default: undefined },
    avatarUrl: { type: String, default: "" },
    // Public status page lives at /status/<statusSlug>; random so it can't be guessed from the email.
    statusSlug: { type: String, unique: true, default: () => crypto.randomBytes(5).toString("hex") },
    statusPageTitle: { type: String, trim: true, maxlength: 80, default: "" },
    alertEmails: { type: Boolean, default: true },
  },
  { timestamps: true },
);

userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ githubId: 1 }, { unique: true, sparse: true });

userSchema.methods.toJSON = function toJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    statusSlug: this.statusSlug,
    statusPageTitle: this.statusPageTitle,
    alertEmails: this.alertEmails,
    avatarUrl: this.avatarUrl,
    hasPassword: Boolean(this.passwordHash),
    connected: { google: Boolean(this.googleId), github: Boolean(this.githubId) },
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model("User", userSchema);
