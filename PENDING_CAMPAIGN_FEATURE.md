# Pending Campaign Feature Implementation

## Overview
This feature prevents data and Arweave storage loss when users upload campaign media but abandon the form before completing blockchain submission. It automatically saves drafts and enforces completion.

## Problem Solved
- **Before:** Users could upload media to Arweave (incurring storage costs) then abandon the form, wasting resources and losing data
- **After:** Campaign data is saved as a draft when media is uploaded, and users must complete or discard pending campaigns before creating new ones

## Architecture

### 1. Database Model
**File:** `apps/frontend/lib/db/models/PendingCampaign.ts`

Stores draft campaign data:
- `ownerAddress` - Wallet address (indexed, unique)
- `title`, `category`, `goal`, `duration` - Step 1 data
- `description`, `arweaveTxId` - Step 2 data with Arweave TX ID
- `serverWallet` - Optional server wallet address
- Timestamps automatically managed

### 2. API Endpoints
**File:** `apps/frontend/app/api/pending-campaigns/route.ts`

**GET** `/api/pending-campaigns?address=0x...`
- Fetch pending campaign for wallet address
- Returns `{ success, hasPending, campaign }`

**POST** `/api/pending-campaigns`
- Create or update pending campaign (upsert)
- Called automatically after Arweave upload
- Body: `{ ownerAddress, title, category, goal, duration, description, arweaveTxId, serverWallet? }`

**DELETE** `/api/pending-campaigns?address=0x...`
- Delete pending campaign
- Called after successful blockchain creation or manual discard

### 3. Upload Flow (Step 2)
**File:** `apps/frontend/components/create-campaign/StepTwo.tsx`

**Changes:**
- Added `useAccount` hook to get user address
- After successful Arweave upload, automatically saves draft:
  ```typescript
  // Save draft to database
  await fetch('/api/pending-campaigns', {
    method: 'POST',
    body: JSON.stringify({
      ownerAddress: serverWallet || address,
      ...formData,
      arweaveTxId: result.transactionId
    })
  });
  ```
- Non-blocking: If draft save fails, user flow continues (logged to console)

### 4. Page Load Check (Create Campaign Page)
**File:** `apps/frontend/app/new-project/page.tsx`

**New State:**
- `pendingCampaignLoading` - Shows loading screen while checking
- `hasPendingCampaign` - Whether pending campaign exists
- `showPendingModal` - Controls modal visibility

**useEffect on Mount:**
1. Checks API for pending campaign by wallet address
2. If found:
   - Auto-fills form with pending data
   - Shows modal with two options:
     - **Continue & Submit** - Goes to Step 3 (review)
     - **Discard & Start New** - Deletes draft, resets form
3. If not found, proceeds normally

**Modal UI:**
- Blocks form interaction until user decides
- Shows pending campaign title
- Clear messaging about requirement to complete or discard

**Validation:**
- Users with pending campaigns are redirected to Step 3 if they try to access Step 1 or 2
- Warning banner shown with "Go to Review" button

### 5. Cleanup After Success (Step 3)
**File:** `apps/frontend/components/create-campaign/StepThree.tsx`

**New Function:**
```typescript
const cleanupPendingCampaign = async () => {
  await fetch(`/api/pending-campaigns?address=${ownerAddress}`, {
    method: 'DELETE'
  });
};
```

**Called:**
- After successful blockchain transaction (user wallet)
- After server wallet transaction confirmation
- Before calling `onSuccess()` callback

**Error Handling:**
- Non-blocking: Logs error but doesn't prevent success flow
- User sees success even if cleanup fails (prevents bad UX)

## User Flow

### Scenario 1: New User (No Pending Campaign)
1. Visit `/new-project`
2. See loading screen (checks for pending)
3. No pending found → Normal form flow
4. Fill Step 1 → Fill Step 2 → Upload to Arweave
5. **Draft saved automatically**
6. Review Step 3 → Submit to blockchain
7. **Draft deleted automatically**
8. Success!

### Scenario 2: User Returns After Abandoning
1. Visit `/new-project`
2. See loading screen
3. **Pending campaign found!**
4. **Modal appears:** "Pending Campaign Found"
   - Campaign: "My Awesome Project"
   - Content stored on Arweave
5. **User Clicks "Continue & Submit"**
   - Form auto-filled with saved data
   - Jumps to Step 3 (review)
6. Review → Submit to blockchain
7. Draft deleted
8. Success!

### Scenario 3: User Wants to Start Over
1. Visit `/new-project`
2. Pending campaign modal appears
3. **User Clicks "Discard & Start New"**
4. Draft deleted from database
5. Form reset to empty
6. User can create new campaign

### Scenario 4: User Tries to Access Step 1/2 with Pending Campaign
1. User has pending campaign
2. Clicks "Continue & Submit" but navigates back
3. **Warning banner shown:**
   - "Content Already Uploaded"
   - "Your campaign content is already on Arweave"
   - "Go to Review →" button
4. User redirected to Step 3

## Benefits

### 1. Cost Savings
- No wasted Arweave storage on abandoned uploads
- Platform subsidizes storage, so this prevents unnecessary costs

### 2. Data Integrity
- Users don't lose work if browser crashes or they navigate away
- Can return days later and complete campaign

### 3. User Experience
- Automatic save (no manual "Save Draft" button needed)
- Clear guidance when returning with pending campaign
- Can't accidentally create duplicate campaigns

### 4. Resource Management
- One pending campaign per address (enforced by unique index)
- Old drafts can be cleaned up via cron job (future enhancement)

## Database Indexes

```typescript
// Unique index ensures one pending campaign per owner
PendingCampaignSchema.index({ ownerAddress: 1 }, { unique: true });
```

## Edge Cases Handled

1. **Multiple Tabs:** Unique constraint prevents conflicts
2. **Server Wallet Creation:** Uses `serverWallet` as owner address
3. **Network Errors During Save:** Non-blocking, logs warning
4. **Network Errors During Cleanup:** Non-blocking, user sees success
5. **User Disconnects Wallet:** Server wallet flow unaffected
6. **Concurrent Draft Save:** Upsert ensures no duplicates

## Future Enhancements

1. **Draft Expiration:**
   - Add `expiresAt` field
   - Cron job to delete drafts older than 30 days
   - Warning in modal: "Draft expires in X days"

2. **Multiple Drafts:**
   - Remove unique constraint
   - Let users have multiple pending campaigns
   - Show list of drafts to choose from

3. **Auto-Save During Form Fill:**
   - Save Step 1 data before Arweave upload
   - Real-time draft updates as user types

4. **Draft Recovery UI:**
   - Dedicated `/drafts` page
   - Show all pending campaigns with status
   - Edit/delete/resume options

5. **Analytics:**
   - Track abandonment rate
   - Measure completion rate of resumed drafts
   - Alert if high abandonment (UX issue?)

## Testing Checklist

- [x] Create new campaign without pending → Normal flow
- [x] Upload to Arweave → Draft saved to DB
- [x] Return to create page → Modal appears
- [x] Continue pending campaign → Auto-fill works
- [x] Submit to blockchain → Draft deleted
- [x] Discard pending campaign → Draft deleted, form reset
- [x] Try to access Step 1/2 with pending → Warning + redirect
- [x] Server wallet flow → Uses serverWallet as owner
- [x] Network error during draft save → Non-blocking
- [x] Network error during cleanup → Non-blocking

## Files Modified/Created

### Created:
1. `apps/frontend/lib/db/models/PendingCampaign.ts` - Database model
2. `apps/frontend/app/api/pending-campaigns/route.ts` - API endpoints

### Modified:
1. `apps/frontend/components/create-campaign/StepTwo.tsx` - Auto-save draft
2. `apps/frontend/app/new-project/page.tsx` - Check pending, modal UI
3. `apps/frontend/components/create-campaign/StepThree.tsx` - Cleanup after success

## Environment Variables
No new environment variables required. Uses existing MongoDB connection.

## Dependencies
No new dependencies. Uses existing:
- `mongoose` - Database ORM
- `wagmi` - Wallet integration
- `lucide-react` - Icons

## Deployment Notes
1. Ensure MongoDB is accessible (already required)
2. Database will auto-create `pendingcampaigns` collection
3. Unique index created automatically on first insert
4. No migration needed - backward compatible

## Monitoring Recommendations
1. Monitor pending campaign count over time
2. Alert if count grows abnormally (indicates UX issue)
3. Log draft save failures for debugging
4. Track draft-to-completion conversion rate
