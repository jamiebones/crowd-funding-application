import mongoose, { Schema, model, models, Document } from 'mongoose';

/**
 * PendingCampaign Model
 * 
 * Stores draft campaign data when media is uploaded to Arweave but before blockchain creation.
 * This prevents data loss if users abandon the form after uploading media.
 * 
 * Lifecycle:
 * 1. Created when Arweave upload completes (Step 2)
 * 2. Auto-filled when user returns to create project page
 * 3. Deleted when campaign successfully created on blockchain
 */

export interface IPendingCampaign extends Document {
    ownerAddress: string; // User's wallet address
    
    // Step 1 data
    title: string;
    category: number;
    goal: string; // In BNB
    duration: number; // In days
    
    // Step 2 data
    description: string;
    arweaveTxId: string; // Arweave transaction ID for uploaded content
    
    // Metadata
    createdAt: Date;
    updatedAt: Date;
    
    // Optional: Server wallet (if created via server wallet)
    serverWallet?: string;
}

const PendingCampaignSchema = new Schema<IPendingCampaign>(
    {
        ownerAddress: {
            type: String,
            required: true,
            lowercase: true,
            index: true, // Index for fast lookup
        },
        title: {
            type: String,
            required: true,
            trim: true,
        },
        category: {
            type: Number,
            required: true,
            min: 0,
            max: 8, // 9 categories (0-8)
        },
        goal: {
            type: String,
            required: true,
        },
        duration: {
            type: Number,
            required: true,
            min: 1,
            max: 365,
        },
        description: {
            type: String,
            required: true,
        },
        arweaveTxId: {
            type: String,
            required: true,
            trim: true,
        },
        serverWallet: {
            type: String,
            lowercase: true,
        },
    },
    {
        timestamps: true,
    }
);

// Ensure only one pending campaign per owner
PendingCampaignSchema.index({ ownerAddress: 1 }, { unique: true });

// Export the model
const PendingCampaign =
    models.PendingCampaign || model<IPendingCampaign>('PendingCampaign', PendingCampaignSchema);

export default PendingCampaign;
