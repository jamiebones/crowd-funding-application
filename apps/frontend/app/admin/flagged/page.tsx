'use client';

import { useRouter } from 'next/navigation';
import { useAccount, useReadContract } from 'wagmi';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  Shield,
  ShieldX,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  Search,
  ExternalLink,
  Flag,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Filter
} from 'lucide-react';
import FACTORY_CONTRACT from '@/abis/CrowdFundingFactory.json';
import { FACTORY_ADDRESS, BLOCK_EXPLORER } from '@/lib/constants';
import { useAdminFlaggedCampaigns } from '@/lib/hooks/useFlaggedCampaigns';
import { FlagReason } from '@/lib/db/models/FlaggedCampaign';

const FACTORY_ABI = FACTORY_CONTRACT.abi;

const FLAG_REASONS: { value: FlagReason; label: string; color: string }[] = [
  { value: 'SCAM', label: 'Scam / Fraud', color: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200' },
  { value: 'INAPPROPRIATE', label: 'Inappropriate Content', color: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200' },
  { value: 'ABANDONED', label: 'Abandoned Project', color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200' },
  { value: 'VIOLATION', label: 'Terms Violation', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200' },
  { value: 'OTHER', label: 'Other', color: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200' },
];

export default function FlaggedCampaignsPage() {
  const router = useRouter();
  const { address, isConnected } = useAccount();
  const [showFlagModal, setShowFlagModal] = useState(false);
  const [flagFormData, setFlagFormData] = useState({
    campaignAddress: '',
    reason: 'SCAM' as FlagReason,
    notes: '',
    campaignTitle: '',
    campaignOwner: '',
  });
  const [filterReason, setFilterReason] = useState<FlagReason | ''>('');
  const [searchAddress, setSearchAddress] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Read factory owner
  const { data: factoryOwner, isLoading: ownerLoading } = useReadContract({
    address: FACTORY_ADDRESS,
    abi: FACTORY_ABI,
    functionName: 'owner',
  });

  // Check if user is owner
  const isOwner = address && factoryOwner && address.toLowerCase() === (factoryOwner as string).toLowerCase();

  // Get flagged campaigns
  const {
    flaggedCampaigns,
    pagination,
    isLoading,
    error,
    fetchFlaggedCampaigns,
    flagCampaign,
    unflagCampaign,
  } = useAdminFlaggedCampaigns(isOwner ? address : undefined);

  // Redirect if not connected or not owner
  useEffect(() => {
    if (!isConnected) {
      router.push('/');
    } else if (isConnected && factoryOwner && !isOwner) {
      router.push('/');
    }
  }, [isConnected, factoryOwner, isOwner, router]);

  const handleFlagSubmit = async () => {
    if (!flagFormData.campaignAddress || !flagFormData.reason) return;

    setActionLoading('flag');
    setActionError(null);
    setActionSuccess(null);

    const result = await flagCampaign(
      flagFormData.campaignAddress,
      flagFormData.reason,
      flagFormData.notes,
      flagFormData.campaignTitle,
      flagFormData.campaignOwner
    );

    setActionLoading(null);

    if (result.success) {
      setActionSuccess('Campaign flagged successfully');
      setShowFlagModal(false);
      setFlagFormData({
        campaignAddress: '',
        reason: 'SCAM',
        notes: '',
        campaignTitle: '',
        campaignOwner: '',
      });
    } else {
      setActionError(result.error || 'Failed to flag campaign');
    }
  };

  const handleUnflag = async (campaignAddress: string) => {
    setActionLoading(campaignAddress);
    setActionError(null);
    setActionSuccess(null);

    const result = await unflagCampaign(campaignAddress);

    setActionLoading(null);

    if (result.success) {
      setActionSuccess('Campaign unflagged successfully');
    } else {
      setActionError(result.error || 'Failed to unflag campaign');
    }
  };

  const handleFilterChange = (reason: FlagReason | '') => {
    setFilterReason(reason);
    fetchFlaggedCampaigns(1, reason || undefined);
  };

  const handlePageChange = (page: number) => {
    fetchFlaggedCampaigns(page, filterReason || undefined);
  };

  // Get reason badge color
  const getReasonBadge = (reason: FlagReason) => {
    const reasonInfo = FLAG_REASONS.find(r => r.value === reason);
    return reasonInfo || FLAG_REASONS[4]; // Default to OTHER
  };

  // Format date
  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Show loading state while checking ownership
  if (!isConnected || ownerLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-12 w-12 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600 dark:text-gray-400">Verifying access...</p>
        </div>
      </div>
    );
  }

  // Show unauthorized if not owner
  if (!isOwner) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="bg-red-100 dark:bg-red-900 rounded-full h-20 w-20 flex items-center justify-center mx-auto mb-4">
            <Shield className="h-10 w-10 text-red-600 dark:text-red-400" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
            Unauthorized Access
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mb-6">
            This page is restricted to platform administrators only.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
          >
            Go to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 mb-4">
            <Link href="/admin" className="hover:text-blue-600">
              Admin Dashboard
            </Link>
            <span>/</span>
            <span>Flagged Campaigns</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShieldX className="h-8 w-8 text-red-600" />
              <div>
                <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
                  Flagged Campaigns
                </h1>
                <p className="text-gray-600 dark:text-gray-400">
                  Manage campaigns that have been flagged for review
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowFlagModal(true)}
              className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg transition-colors"
            >
              <Flag className="h-4 w-4" />
              Flag Campaign
            </button>
          </div>
        </div>

        {/* Success/Error Messages */}
        {actionSuccess && (
          <div className="mb-6 p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg flex items-center gap-3">
            <ShieldCheck className="h-5 w-5 text-green-600" />
            <span className="text-green-800 dark:text-green-200">{actionSuccess}</span>
            <button
              onClick={() => setActionSuccess(null)}
              className="ml-auto text-green-600 hover:text-green-800"
            >
              ×
            </button>
          </div>
        )}

        {actionError && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-red-600" />
            <span className="text-red-800 dark:text-red-200">{actionError}</span>
            <button
              onClick={() => setActionError(null)}
              className="ml-auto text-red-600 hover:text-red-800"
            >
              ×
            </button>
          </div>
        )}

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm p-4">
            <p className="text-sm text-gray-600 dark:text-gray-400">Total Flagged</p>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">
              {pagination.total}
            </p>
          </div>
          {FLAG_REASONS.slice(0, 3).map((reason) => (
            <div key={reason.value} className="bg-white dark:bg-gray-800 rounded-lg shadow-sm p-4">
              <p className="text-sm text-gray-600 dark:text-gray-400">{reason.label}</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">
                {flaggedCampaigns.filter(fc => fc.reason === reason.value).length}
              </p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm p-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Reason Filter */}
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-gray-500" />
              <select
                value={filterReason}
                onChange={(e) => handleFilterChange(e.target.value as FlagReason | '')}
                className="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
              >
                <option value="">All Reasons</option>
                {FLAG_REASONS.map((reason) => (
                  <option key={reason.value} value={reason.value}>
                    {reason.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Search by Address */}
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={searchAddress}
                onChange={(e) => setSearchAddress(e.target.value)}
                placeholder="Search by campaign address..."
                className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
              />
            </div>
          </div>
        </div>

        {/* Flagged Campaigns Table */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="p-12 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600 mx-auto mb-4" />
              <p className="text-gray-600 dark:text-gray-400">Loading flagged campaigns...</p>
            </div>
          ) : error ? (
            <div className="p-12 text-center">
              <AlertTriangle className="h-8 w-8 text-red-600 mx-auto mb-4" />
              <p className="text-red-600">{error}</p>
            </div>
          ) : flaggedCampaigns.length === 0 ? (
            <div className="p-12 text-center">
              <ShieldCheck className="h-12 w-12 text-green-600 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                No Flagged Campaigns
              </h3>
              <p className="text-gray-600 dark:text-gray-400">
                All campaigns are currently in good standing.
              </p>
            </div>
          ) : (
            <>
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Campaign
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Reason
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Flagged By
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Date
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-300 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {flaggedCampaigns
                    .filter((fc) =>
                      searchAddress
                        ? fc.campaignAddress.toLowerCase().includes(searchAddress.toLowerCase())
                        : true
                    )
                    .map((flaggedCampaign) => {
                      const reasonBadge = getReasonBadge(flaggedCampaign.reason);
                      return (
                        <tr key={flaggedCampaign._id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50">
                          <td className="px-6 py-4">
                            <div>
                              <p className="text-sm font-medium text-gray-900 dark:text-white">
                                {flaggedCampaign.campaignTitle || 'Unknown Campaign'}
                              </p>
                              <a
                                href={`${BLOCK_EXPLORER}/address/${flaggedCampaign.campaignAddress}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                              >
                                {flaggedCampaign.campaignAddress.slice(0, 10)}...
                                {flaggedCampaign.campaignAddress.slice(-8)}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${reasonBadge.color}`}>
                              {reasonBadge.label}
                            </span>
                            {flaggedCampaign.notes && (
                              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 max-w-xs truncate">
                                {flaggedCampaign.notes}
                              </p>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-sm text-gray-600 dark:text-gray-300 font-mono">
                              {flaggedCampaign.flaggedBy.slice(0, 6)}...
                              {flaggedCampaign.flaggedBy.slice(-4)}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-sm text-gray-600 dark:text-gray-300">
                              {formatDate(flaggedCampaign.flaggedAt)}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Link
                                href={`/projects/${flaggedCampaign.campaignAddress}`}
                                className="text-blue-600 hover:text-blue-800 text-sm"
                              >
                                View
                              </Link>
                              <button
                                onClick={() => handleUnflag(flaggedCampaign.campaignAddress)}
                                disabled={actionLoading === flaggedCampaign.campaignAddress}
                                className="inline-flex items-center gap-1 text-green-600 hover:text-green-800 text-sm disabled:opacity-50"
                              >
                                {actionLoading === flaggedCampaign.campaignAddress ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <ShieldCheck className="h-4 w-4" />
                                )}
                                Unflag
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>

              {/* Pagination */}
              {pagination.totalPages > 1 && (
                <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-700 flex items-center justify-between">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Showing {(pagination.page - 1) * pagination.limit + 1} to{' '}
                    {Math.min(pagination.page * pagination.limit, pagination.total)} of{' '}
                    {pagination.total} flagged campaigns
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handlePageChange(pagination.page - 1)}
                      disabled={pagination.page === 1}
                      className="p-2 rounded-lg border border-gray-300 dark:border-gray-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="text-sm text-gray-600 dark:text-gray-400">
                      Page {pagination.page} of {pagination.totalPages}
                    </span>
                    <button
                      onClick={() => handlePageChange(pagination.page + 1)}
                      disabled={pagination.page === pagination.totalPages}
                      className="p-2 rounded-lg border border-gray-300 dark:border-gray-600 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 dark:hover:bg-gray-700"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Flag Modal */}
        {showFlagModal && (
          <div
            className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
            onClick={() => setShowFlagModal(false)}
          >
            <div
              className="bg-white dark:bg-gray-800 rounded-lg max-w-md w-full p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                <Flag className="h-5 w-5 text-red-600" />
                Flag Campaign
              </h3>

              <div className="space-y-4">
                {/* Campaign Address */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Campaign Address *
                  </label>
                  <input
                    type="text"
                    value={flagFormData.campaignAddress}
                    onChange={(e) =>
                      setFlagFormData((prev) => ({ ...prev, campaignAddress: e.target.value }))
                    }
                    placeholder="0x..."
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>

                {/* Campaign Title (optional) */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Campaign Title (optional)
                  </label>
                  <input
                    type="text"
                    value={flagFormData.campaignTitle}
                    onChange={(e) =>
                      setFlagFormData((prev) => ({ ...prev, campaignTitle: e.target.value }))
                    }
                    placeholder="Campaign name for reference"
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>

                {/* Reason */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Reason *
                  </label>
                  <select
                    value={flagFormData.reason}
                    onChange={(e) =>
                      setFlagFormData((prev) => ({ ...prev, reason: e.target.value as FlagReason }))
                    }
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    {FLAG_REASONS.map((reason) => (
                      <option key={reason.value} value={reason.value}>
                        {reason.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Additional Notes
                  </label>
                  <textarea
                    value={flagFormData.notes}
                    onChange={(e) =>
                      setFlagFormData((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    placeholder="Provide additional details about why this campaign is being flagged..."
                    rows={3}
                    className="w-full px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowFlagModal(false)}
                  className="flex-1 px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleFlagSubmit}
                  disabled={!flagFormData.campaignAddress || !flagFormData.reason || actionLoading === 'flag'}
                  className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {actionLoading === 'flag' ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Flagging...
                    </>
                  ) : (
                    <>
                      <Flag className="h-4 w-4" />
                      Flag Campaign
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
