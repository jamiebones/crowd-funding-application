import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/db/connection';
import FlaggedCampaign from '@/lib/db/models/FlaggedCampaign';

/**
 * GET /api/flagged-campaigns/check
 * Public endpoint to check if a campaign is flagged
 * 
 * Query params:
 * - address: Single campaign address
 * - addresses: Comma-separated list of campaign addresses (for batch check)
 */
export async function GET(request: NextRequest) {
    try {
        const searchParams = request.nextUrl.searchParams;
        const singleAddress = searchParams.get('address');
        const multipleAddresses = searchParams.get('addresses');

        if (!singleAddress && !multipleAddresses) {
            return NextResponse.json(
                { success: false, error: 'Either address or addresses parameter is required' },
                { status: 400 }
            );
        }

        await connectDB();

        // Single address check
        if (singleAddress) {
            const flagged = await FlaggedCampaign.findOne({
                campaignAddress: singleAddress.toLowerCase(),
            });

            return NextResponse.json({
                success: true,
                address: singleAddress.toLowerCase(),
                isFlagged: !!flagged,
            });
        }

        // Multiple addresses check (batch)
        if (multipleAddresses) {
            const addressList = multipleAddresses
                .split(',')
                .map(addr => addr.trim().toLowerCase())
                .filter(addr => addr.length > 0);

            if (addressList.length === 0) {
                return NextResponse.json(
                    { success: false, error: 'No valid addresses provided' },
                    { status: 400 }
                );
            }

            // Limit batch size to prevent abuse
            if (addressList.length > 100) {
                return NextResponse.json(
                    { success: false, error: 'Maximum 100 addresses per batch request' },
                    { status: 400 }
                );
            }

            // Find all flagged campaigns from the list
            const flaggedCampaigns = await FlaggedCampaign.find({
                campaignAddress: { $in: addressList },
            }).select('campaignAddress');

            // Create a set of flagged addresses for O(1) lookup
            const flaggedSet = new Set(
                flaggedCampaigns.map(fc => fc.campaignAddress)
            );

            // Build result map
            const results: Record<string, boolean> = {};
            addressList.forEach(addr => {
                results[addr] = flaggedSet.has(addr);
            });

            return NextResponse.json({
                success: true,
                flaggedAddresses: Array.from(flaggedSet),
                results,
            });
        }

        return NextResponse.json(
            { success: false, error: 'Invalid request' },
            { status: 400 }
        );

    } catch (error) {
        console.error('Error checking flagged status:', error);
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to check flagged status',
            },
            { status: 500 }
        );
    }
}
