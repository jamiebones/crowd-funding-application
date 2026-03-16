import { useState, useEffect, useCallback } from 'react';

/**
 * Hook to check if a single campaign is flagged
 */
export function useFlaggedCheck(campaignAddress: string | undefined) {
    const [isFlagged, setIsFlagged] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!campaignAddress) {
            setIsLoading(false);
            return;
        }

        const checkFlagged = async () => {
            setIsLoading(true);
            setError(null);

            try {
                const response = await fetch(
                    `/api/flagged-campaigns/check?address=${campaignAddress}`
                );
                const data = await response.json();

                if (data.success) {
                    setIsFlagged(data.isFlagged);
                } else {
                    setError(data.error || 'Failed to check flagged status');
                }
            } catch (err) {
                console.error('Error checking flagged status:', err);
                setError(err instanceof Error ? err.message : 'Network error');
            } finally {
                setIsLoading(false);
            }
        };

        checkFlagged();
    }, [campaignAddress]);

    return { isFlagged, isLoading, error };
}

/**
 * Hook to batch check multiple campaigns for flagged status
 */
export function useFlaggedBatchCheck(campaignAddresses: string[]) {
    const [flaggedAddresses, setFlaggedAddresses] = useState<Set<string>>(new Set());
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!campaignAddresses || campaignAddresses.length === 0) {
            setIsLoading(false);
            return;
        }

        const checkFlagged = async () => {
            setIsLoading(true);
            setError(null);

            try {
                const addressList = campaignAddresses.join(',');
                const response = await fetch(
                    `/api/flagged-campaigns/check?addresses=${addressList}`
                );
                const data = await response.json();

                if (data.success) {
                    setFlaggedAddresses(new Set(data.flaggedAddresses || []));
                } else {
                    setError(data.error || 'Failed to check flagged status');
                }
            } catch (err) {
                console.error('Error checking flagged status:', err);
                setError(err instanceof Error ? err.message : 'Network error');
            } finally {
                setIsLoading(false);
            }
        };

        checkFlagged();
    }, [campaignAddresses.join(',')]); // Join for stable dependency

    const isFlagged = useCallback(
        (address: string) => flaggedAddresses.has(address.toLowerCase()),
        [flaggedAddresses]
    );

    return { flaggedAddresses, isFlagged, isLoading, error };
}

/**
 * Hook for admin to manage flagged campaigns
 */
export function useAdminFlaggedCampaigns(adminAddress: string | undefined) {
    const [flaggedCampaigns, setFlaggedCampaigns] = useState<any[]>([]);
    const [pagination, setPagination] = useState({
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
    });
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const fetchFlaggedCampaigns = useCallback(
        async (page: number = 1, reason?: string) => {
            if (!adminAddress) return;

            setIsLoading(true);
            setError(null);

            try {
                let url = `/api/admin/flagged-campaigns?adminAddress=${adminAddress}&page=${page}`;
                if (reason) {
                    url += `&reason=${reason}`;
                }

                const response = await fetch(url);
                const data = await response.json();

                if (data.success) {
                    setFlaggedCampaigns(data.flaggedCampaigns);
                    setPagination(data.pagination);
                } else {
                    setError(data.error || 'Failed to fetch flagged campaigns');
                }
            } catch (err) {
                console.error('Error fetching flagged campaigns:', err);
                setError(err instanceof Error ? err.message : 'Network error');
            } finally {
                setIsLoading(false);
            }
        },
        [adminAddress]
    );

    const flagCampaign = useCallback(
        async (
            campaignAddress: string,
            reason: string,
            notes?: string,
            campaignTitle?: string,
            campaignOwner?: string
        ) => {
            if (!adminAddress) {
                return { success: false, error: 'Not authenticated' };
            }

            try {
                const response = await fetch('/api/admin/flagged-campaigns', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        adminAddress,
                        campaignAddress,
                        reason,
                        notes,
                        campaignTitle,
                        campaignOwner,
                    }),
                });

                const data = await response.json();

                if (data.success) {
                    // Refresh the list
                    await fetchFlaggedCampaigns(pagination.page);
                }

                return data;
            } catch (err) {
                console.error('Error flagging campaign:', err);
                return {
                    success: false,
                    error: err instanceof Error ? err.message : 'Network error',
                };
            }
        },
        [adminAddress, fetchFlaggedCampaigns, pagination.page]
    );

    const unflagCampaign = useCallback(
        async (campaignAddress: string) => {
            if (!adminAddress) {
                return { success: false, error: 'Not authenticated' };
            }

            try {
                const response = await fetch(
                    `/api/admin/flagged-campaigns?adminAddress=${adminAddress}&campaignAddress=${campaignAddress}`,
                    { method: 'DELETE' }
                );

                const data = await response.json();

                if (data.success) {
                    // Refresh the list
                    await fetchFlaggedCampaigns(pagination.page);
                }

                return data;
            } catch (err) {
                console.error('Error unflagging campaign:', err);
                return {
                    success: false,
                    error: err instanceof Error ? err.message : 'Network error',
                };
            }
        },
        [adminAddress, fetchFlaggedCampaigns, pagination.page]
    );

    // Initial fetch
    useEffect(() => {
        if (adminAddress) {
            fetchFlaggedCampaigns(1);
        }
    }, [adminAddress, fetchFlaggedCampaigns]);

    return {
        flaggedCampaigns,
        pagination,
        isLoading,
        error,
        fetchFlaggedCampaigns,
        flagCampaign,
        unflagCampaign,
    };
}

/**
 * Filter out flagged campaigns from a list
 * Utility function that works with useFlaggedBatchCheck
 */
export function filterFlaggedCampaigns<T extends { id: string }>(
    campaigns: T[],
    flaggedSet: Set<string>
): T[] {
    return campaigns.filter(
        campaign => !flaggedSet.has(campaign.id.toLowerCase())
    );
}
