import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/connection';
import PendingCampaign from '@/lib/db/models/PendingCampaign';

/**
 * GET /api/pending-campaigns?address=0x123...
 * Fetch pending campaign for a specific wallet address
 */
export async function GET(request: NextRequest) {
    try {
        const searchParams = request.nextUrl.searchParams;
        const address = searchParams.get('address');

        if (!address) {
            return NextResponse.json(
                { success: false, error: 'Wallet address is required' },
                { status: 400 }
            );
        }

        await connectDB();

        const pendingCampaign = await PendingCampaign.findOne({
            ownerAddress: address.toLowerCase(),
        });

        return NextResponse.json({
            success: true,
            hasPending: !!pendingCampaign,
            campaign: pendingCampaign || null,
        });

    } catch (error) {
        console.error('Error fetching pending campaign:', error);
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to fetch pending campaign',
            },
            { status: 500 }
        );
    }
}

/**
 * POST /api/pending-campaigns
 * Create or update a pending campaign (save draft)
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const {
            ownerAddress,
            title,
            category,
            goal,
            duration,
            description,
            arweaveTxId,
            serverWallet,
        } = body;

        // Validate required fields
        if (!ownerAddress || !title || category === undefined || !goal || !duration || !description || !arweaveTxId) {
            return NextResponse.json(
                { success: false, error: 'Missing required fields' },
                { status: 400 }
            );
        }

        await connectDB();

        // Upsert: update if exists, create if not
        const pendingCampaign = await PendingCampaign.findOneAndUpdate(
            { ownerAddress: ownerAddress.toLowerCase() },
            {
                ownerAddress: ownerAddress.toLowerCase(),
                title,
                category,
                goal,
                duration,
                description,
                arweaveTxId,
                serverWallet: serverWallet?.toLowerCase(),
            },
            {
                upsert: true, // Create if doesn't exist
                new: true, // Return updated document
                runValidators: true,
            }
        );

        return NextResponse.json({
            success: true,
            message: 'Draft saved successfully',
            campaign: pendingCampaign,
        });

    } catch (error) {
        console.error('Error saving pending campaign:', error);
        
        // Handle unique constraint violation (shouldn't happen with upsert, but just in case)
        if ((error as any).code === 11000) {
            return NextResponse.json(
                { success: false, error: 'A pending campaign already exists for this address' },
                { status: 409 }
            );
        }

        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to save pending campaign',
            },
            { status: 500 }
        );
    }
}

/**
 * DELETE /api/pending-campaigns?address=0x123...
 * Delete a pending campaign (after successful blockchain creation or user cancellation)
 */
export async function DELETE(request: NextRequest) {
    try {
        const searchParams = request.nextUrl.searchParams;
        const address = searchParams.get('address');

        if (!address) {
            return NextResponse.json(
                { success: false, error: 'Wallet address is required' },
                { status: 400 }
            );
        }

        await connectDB();

        const result = await PendingCampaign.findOneAndDelete({
            ownerAddress: address.toLowerCase(),
        });

        if (!result) {
            return NextResponse.json(
                { success: false, error: 'No pending campaign found' },
                { status: 404 }
            );
        }

        return NextResponse.json({
            success: true,
            message: 'Pending campaign deleted successfully',
        });

    } catch (error) {
        console.error('Error deleting pending campaign:', error);
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to delete pending campaign',
            },
            { status: 500 }
        );
    }
}
