# Testing Guide: Pending Campaign Feature

## Prerequisites
- MongoDB connection active
- BSC Testnet wallet with test BNB
- Frontend running on `localhost:3000`

## Test Scenarios

### Test 1: Normal Flow (No Pending Campaign)
**Expected:** Standard campaign creation without interruption

1. Connect wallet to app
2. Navigate to `/new-project`
3. **Verify:** Loading screen briefly appears
4. **Verify:** No modal appears, form is empty
5. Fill Step 1: Title, Category, Goal, Duration → Next
6. Fill Step 2: Description, upload 1-2 images
7. Click "Continue to Review"
8. **Verify:** Upload progress bar shows
9. **Verify:** Console logs "✅ Draft saved successfully"
10. **Check DB:** `db.pendingcampaigns.findOne({ ownerAddress: "YOUR_ADDRESS" })`
11. **Verify:** Document exists with your data
12. Review Step 3 → Create Campaign
13. **Verify:** Transaction succeeds
14. **Verify:** Success page shows
15. **Check DB:** `db.pendingcampaigns.findOne({ ownerAddress: "YOUR_ADDRESS" })`
16. **Verify:** Document deleted (null)

---

### Test 2: Abandon & Return Flow
**Expected:** Draft auto-fills form, user completes campaign

1. Connect wallet
2. Navigate to `/new-project`
3. Fill Step 1 → Next
4. Fill Step 2, upload media
5. Wait for "✅ Draft saved successfully" in console
6. **Close browser tab** (simulate abandonment)
7. Open new tab, navigate to `/new-project`
8. **Verify:** Modal appears: "Pending Campaign Found"
9. **Verify:** Campaign title shown in modal
10. Click "Continue & Submit to Blockchain"
11. **Verify:** Form auto-filled with saved data
12. **Verify:** Jumped to Step 3 (review page)
13. **Verify:** All data displayed correctly
14. Create Campaign → Success
15. **Check DB:** Draft deleted

---

### Test 3: Discard Pending Campaign
**Expected:** Draft deleted, form reset

1. Connect wallet
2. Navigate to `/new-project`
3. Fill steps 1-2, wait for draft save
4. Close tab
5. Return to `/new-project`
6. **Verify:** Modal appears
7. Click "Discard & Start New"
8. **Verify:** Modal closes
9. **Verify:** Form is empty/reset
10. **Check DB:** Draft deleted
11. Fill new campaign, complete normally
12. **Verify:** New draft created during upload

---

### Test 4: Try to Edit Steps with Pending Campaign
**Expected:** Warning shown, redirected to review

1. Have a pending campaign (follow Test 2 steps 1-6)
2. Return to `/new-project`
3. Click "Continue & Submit"
4. At Step 3, try clicking "← Back"
5. **Verify:** Warning banner appears:
   - "Content Already Uploaded"
   - "Go to Review →" button
6. Click "Go to Review"
7. **Verify:** Redirected back to Step 3

---

### Test 5: Server Wallet Creation
**Expected:** Draft saved with serverWallet address

1. Admin creates server wallet via `/admin`
2. Copy server wallet address
3. Navigate to `/new-project?serverWallet=0x...`
4. **Verify:** Blue banner shows server wallet address
5. Fill steps 1-2, wait for draft save
6. **Check DB:** `db.pendingcampaigns.findOne({ ownerAddress: "SERVER_WALLET_ADDRESS" })`
7. **Verify:** Draft exists with `serverWallet` field
8. Close tab, return with same URL
9. **Verify:** Modal appears, campaign auto-fills
10. Complete → Success
11. **Check DB:** Draft deleted

---

### Test 6: Multiple Campaigns (Should Prevent)
**Expected:** Only one pending campaign per address

1. Connect wallet
2. Create pending campaign (steps 1-2, then abandon)
3. **Check DB:** One document exists
4. Return to `/new-project`
5. **Verify:** Modal forces you to complete or discard
6. **Test:** Cannot create second pending campaign

---

### Test 7: Network Error Handling
**Expected:** Non-blocking, user flow continues

**Simulate Draft Save Error:**
1. Open DevTools → Network tab
2. Add breakpoint or block `/api/pending-campaigns` POST
3. Fill steps 1-2, upload media
4. **Verify:** Console shows warning (not error)
5. **Verify:** User still proceeds to Step 3
6. **Verify:** Can complete campaign normally

**Simulate Cleanup Error:**
1. Create pending campaign
2. Return, click "Continue & Submit"
3. At Step 3, block `/api/pending-campaigns` DELETE
4. Submit to blockchain
5. **Verify:** Success page still shows
6. **Verify:** Console shows warning about cleanup
7. **Check DB:** Draft still exists (can be cleaned manually)

---

### Test 8: Wallet Disconnection
**Expected:** Graceful handling

1. Connect wallet
2. Fill Step 1 → Next
3. **Disconnect wallet** mid-form
4. **Verify:** App doesn't crash
5. Reconnect wallet
6. **Verify:** Can continue (draft saved to old address)

---

### Test 9: Multiple Tabs Same Wallet
**Expected:** Unique constraint prevents conflicts

1. Open 2 tabs with same wallet
2. In Tab 1: Fill steps 1-2, create draft
3. In Tab 2: Refresh `/new-project`
4. **Verify:** Modal appears in Tab 2
5. In Tab 1: Try to navigate forward
6. **Verify:** Tab 1 also sees pending campaign
7. **Test:** Both tabs reference same draft

---

## Database Queries for Testing

### Check All Pending Campaigns
```javascript
db.pendingcampaigns.find().pretty()
```

### Check Specific Address
```javascript
db.pendingcampaigns.findOne({ 
  ownerAddress: "0x...".toLowerCase() 
})
```

### Count Pending Campaigns
```javascript
db.pendingcampaigns.countDocuments()
```

### Delete All Pending (Reset Testing)
```javascript
db.pendingcampaigns.deleteMany({})
```

### Check Index
```javascript
db.pendingcampaigns.getIndexes()
// Should show index on ownerAddress (unique: true)
```

---

## Console Logs to Watch For

### Success Messages:
- `✅ Draft saved successfully` (StepTwo after upload)
- `✅ Pending campaign cleaned up successfully` (StepThree after blockchain)
- `✅ MongoDB connected successfully to database: crowdfunding`

### Warning Messages:
- `Failed to save draft: ...` (Non-blocking error)
- `Failed to cleanup pending campaign: ...` (Non-blocking error)

### Error Messages:
- API errors should show in Network tab
- TypeScript errors should not exist

---

## API Testing (Postman/curl)

### GET Pending Campaign
```bash
curl http://localhost:3000/api/pending-campaigns?address=0xYourAddress
```

### POST Create Pending
```bash
curl -X POST http://localhost:3000/api/pending-campaigns \
  -H "Content-Type: application/json" \
  -d '{
    "ownerAddress": "0xYourAddress",
    "title": "Test Campaign",
    "category": 0,
    "goal": "1.0",
    "duration": 30,
    "description": "Test description",
    "arweaveTxId": "test-arweave-id"
  }'
```

### DELETE Pending
```bash
curl -X DELETE http://localhost:3000/api/pending-campaigns?address=0xYourAddress
```

---

## Expected Database Schema

```javascript
{
  "_id": ObjectId("..."),
  "ownerAddress": "0xdd0574c2407af09368ceab34a02e332e7ad41c4b",
  "title": "My Awesome Project",
  "category": 0,
  "goal": "5.0",
  "duration": 60,
  "description": "This is a test campaign...",
  "arweaveTxId": "eYK6kzWQPsP8qfyqTqV1IYl3WKjFMPQfLb_4NF8cqP0",
  "serverWallet": null,
  "createdAt": ISODate("2026-02-03T10:30:00.000Z"),
  "updatedAt": ISODate("2026-02-03T10:30:00.000Z"),
  "__v": 0
}
```

---

## Troubleshooting

### Modal doesn't appear
- Check browser console for errors
- Verify MongoDB connection
- Check API response: `/api/pending-campaigns?address=YOUR_ADDRESS`

### Draft not saved
- Check console for "✅ Draft saved successfully"
- Verify Arweave upload completed
- Check Network tab for API call
- Verify MongoDB connection

### Draft not deleted after success
- Check console for cleanup message
- May fail silently (non-blocking)
- Manually delete: `db.pendingcampaigns.deleteOne({ ownerAddress: "..." })`

### Form not auto-filling
- Check modal appeared and was dismissed
- Verify API returned campaign data
- Check `formData` state in React DevTools

---

## Performance Testing

### Load Test Pending Campaigns
1. Create 100 pending campaigns (different addresses)
2. Check query performance:
   ```javascript
   db.pendingcampaigns.find({ ownerAddress: "0x..." }).explain("executionStats")
   ```
3. Verify index is used
4. Response time should be <50ms

### Concurrent Draft Updates
1. Two users with different addresses
2. Both upload at same time
3. **Verify:** Both drafts saved successfully
4. **Verify:** No conflicts or race conditions

---

## Success Criteria

- ✅ All 9 test scenarios pass
- ✅ No TypeScript errors
- ✅ No console errors during normal flow
- ✅ Database operations complete successfully
- ✅ UI/UX is smooth and intuitive
- ✅ Non-blocking errors don't disrupt user flow
- ✅ Drafts are cleaned up after success
- ✅ Users can't bypass pending campaign requirement
