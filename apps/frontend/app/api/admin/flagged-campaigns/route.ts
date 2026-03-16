import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/connection';
import FlaggedCampaign, { FlagReason } from '@/lib/db/models/FlaggedCampaign';
import { createPublicClient, http } from 'viem';
import { bsc, bscTestnet } from 'viem/chains';
import FACTORY_CONTRACT from '@/abis/CrowdFundingFactory.json';
import { FACTORY_ADDRESS } from '@/lib/constants';

const FACTORY_ABI = FACTORY_CONTRACT.abi;

// Create public client for reading contract data
const chain = process.env.NEXT_PUBLIC_CHAIN_ID === '56' ? bsc : bscTestnet;
const publicClient = createPublicClient({
    chain,
    transport: http(),
});

/**
 * Verify if the requesting address is the factory owner (admin)
 */
async function verifyAdmin(address: string): Promise<boolean> {
    try {
        const factoryOwner = await publicClient.readContract({
            address: FACTORY_ADDRESS,
            abi: FACTORY_ABI,
            functionName: 'owner',
        });

        return address.toLowerCase() === (factoryOwner as string).toLowerCase();
    } catch (error) {
        console.error('Error verifying admin:', error);
        return false;
    }
}

/**
 * GET /api/admin/flagged-campaigns
 * List all flagged campaigns (admin only)
 */
export async function GET(request: NextRequest) {
    try {
        const searchParams = request.nextUrl.searchParams;
        const adminAddress = searchParams.get('adminAddress');
        const reason = searchParams.get('reason') as FlagReason | null;
        const page = parseInt(searchParams.get('page') || '1');
        const limit = parseInt(searchParams.get('limit') || '20');

        if (!adminAddress) {
            return NextResponse.json(
                { success: false, error: 'Admin address is required' },
                { status: 400 }
            );
        }

        // Verify admin
        const isAdmin = await verifyAdmin(adminAddress);
        if (!isAdmin) {
            return NextResponse.json(
                { success: false, error: 'Unauthorized. Only factory owner can access flagged campaigns.' },
                { status: 403 }
            );
        }

        await connectDB();

        // Build query
        const query: any = {};
        if (reason) {
            query.reason = reason;
        }

        // Get total count
        const total = await FlaggedCampaign.countDocuments(query);

        // Get paginated results
        const flaggedCampaigns = await FlaggedCampaign.find(query)
            .sort({ flaggedAt: -1 })
            .skip((page - 1) * limit)
            .limit(limit);

        return NextResponse.json({
            success: true,
            flaggedCampaigns,
            pagination: {
                total,
                page,
                limit,
                totalPages: Math.ceil(total / limit),
            },
        });

    } catch (error) {
        console.error('Error fetching flagged campaigns:', error);
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to fetch flagged campaigns',
            },
            { status: 500 }
        );
    }
}

/**
 * POST /api/admin/flagged-campaigns
 * Flag a campaign (admin only)
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const {
            adminAddress,
            campaignAddress,
            reason,
            notes,
            campaignTitle,
            campaignOwner,
        } = body;

        // Validate required fields
        if (!adminAddress || !campaignAddress || !reason) {
            return NextResponse.json(
                { success: false, error: 'Missing required fields: adminAddress, campaignAddress, reason' },
                { status: 400 }
            );
        }

        // Validate reason
        const validReasons: FlagReason[] = ['SCAM', 'INAPPROPRIATE', 'ABANDONED', 'VIOLATION', 'OTHER'];
        if (!validReasons.includes(reason)) {
            return NextResponse.json(
                { success: false, error: `Invalid reason. Must be one of: ${validReasons.join(', ')}` },
                { status: 400 }
            );
        }

        // Verify admin
        const isAdmin = await verifyAdmin(adminAddress);
        if (!isAdmin) {
            return NextResponse.json(
                { success: false, error: 'Unauthorized. Only factory owner can flag campaigns.' },
                { status: 403 }
            );
        }

        await connectDB();

        // Check if already flagged
        const existing = await FlaggedCampaign.findOne({
            campaignAddress: campaignAddress.toLowerCase(),
        });

        if (existing) {
            return NextResponse.json(
                { success: false, error: 'Campaign is already flagged' },
                { status: 409 }
            );
        }

        // Create flag record
        const flaggedCampaign = await FlaggedCampaign.create({
            campaignAddress: campaignAddress.toLowerCase(),
            reason,
            notes,
            flaggedBy: adminAddress.toLowerCase(),
            campaignTitle,
            campaignOwner: campaignOwner?.toLowerCase(),
        });

        return NextResponse.json({
            success: true,
            message: 'Campaign flagged successfully',
            flaggedCampaign,
        });

    } catch (error) {
        console.error('Error flagging campaign:', error);

        // Handle duplicate key error
        if ((error as any).code === 11000) {
            return NextResponse.json(
                { success: false, error: 'Campaign is already flagged' },
                { status: 409 }
            );
        }

        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to flag campaign',
            },
            { status: 500 }
        );
    }
}

/**
 * DELETE /api/admin/flagged-campaigns
 * Unflag a campaign (admin only)
 */
export async function DELETE(request: NextRequest) {
    try {
        const searchParams = request.nextUrl.searchParams;
        const adminAddress = searchParams.get('adminAddress');
        const campaignAddress = searchParams.get('campaignAddress');

        if (!adminAddress || !campaignAddress) {
            return NextResponse.json(
                { success: false, error: 'adminAddress and campaignAddress are required' },
                { status: 400 }
            );
        }

        // Verify admin
        const isAdmin = await verifyAdmin(adminAddress);
        if (!isAdmin) {
            return NextResponse.json(
                { success: false, error: 'Unauthorized. Only factory owner can unflag campaigns.' },
                { status: 403 }
            );
        }

        await connectDB();

        const result = await FlaggedCampaign.findOneAndDelete({
            campaignAddress: campaignAddress.toLowerCase(),
        });

        if (!result) {
            return NextResponse.json(
                { success: false, error: 'Campaign is not flagged' },
                { status: 404 }
            );
        }

        return NextResponse.json({
            success: true,
            message: 'Campaign unflagged successfully',
        });

    } catch (error) {
        console.error('Error unflagging campaign:', error);
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to unflag campaign',
            },
            { status: 500 }
        );
    }
}
