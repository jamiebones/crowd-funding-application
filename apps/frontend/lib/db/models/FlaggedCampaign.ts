import mongoose, { Schema, model, models, Document } from 'mongoose';

/**
 * FlaggedCampaign Model
 * 
 * Stores campaigns that have been flagged by admins.
 * Flagged campaigns are hidden from public view on the frontend.
 * 
 * Reasons for flagging:
 * - SCAM: Fraudulent or deceptive campaign
 * - INAPPROPRIATE: Contains inappropriate content
 * - ABANDONED: Creator abandoned the project
 * - VIOLATION: Violates platform terms
 * - OTHER: Other reasons (see notes)
 */

export type FlagReason = 'SCAM' | 'INAPPROPRIATE' | 'ABANDONED' | 'VIOLATION' | 'OTHER';

export interface IFlaggedCampaign extends Document {
    campaignAddress: string; // Campaign contract address
    reason: FlagReason;
    notes?: string; // Additional details about why it was flagged
    flaggedBy: string; // Admin wallet address who flagged
    flaggedAt: Date;

    // Optional: Campaign metadata at time of flagging (for admin reference)
    campaignTitle?: string;
    campaignOwner?: string;
}

const FlaggedCampaignSchema = new Schema<IFlaggedCampaign>(
    {
        campaignAddress: {
            type: String,
            required: true,
            lowercase: true,
            unique: true, // One flag record per campaign
            index: true,
        },
        reason: {
            type: String,
            required: true,
            enum: ['SCAM', 'INAPPROPRIATE', 'ABANDONED', 'VIOLATION', 'OTHER'],
        },
        notes: {
            type: String,
            trim: true,
            maxlength: 1000,
        },
        flaggedBy: {
            type: String,
            required: true,
            lowercase: true,
        },
        flaggedAt: {
            type: Date,
            default: Date.now,
        },
        campaignTitle: {
            type: String,
            trim: true,
        },
        campaignOwner: {
            type: String,
            lowercase: true,
        },
    },
    {
        timestamps: true,
    }
);

// Index for efficient lookups
FlaggedCampaignSchema.index({ campaignAddress: 1 }, { unique: true });
FlaggedCampaignSchema.index({ flaggedAt: -1 }); // For sorting by most recent
FlaggedCampaignSchema.index({ reason: 1 }); // For filtering by reason

// Export the model
const FlaggedCampaign =
    models.FlaggedCampaign || model<IFlaggedCampaign>('FlaggedCampaign', FlaggedCampaignSchema);

export default FlaggedCampaign;
