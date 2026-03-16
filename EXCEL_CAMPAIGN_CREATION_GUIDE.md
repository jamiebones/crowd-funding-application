# Excel-Based Campaign Creation with Business Details

## Overview

This guide explains how to create campaigns from an Excel/CSV file with integrated business plan details. The system supports bulk campaign creation with comprehensive business information.

## Excel File Structure

### Required Campaign Columns

| Column Name | Type | Required | Validation | Example |
|-------------|------|----------|------------|---------|
| `title` | Text | ✅ Yes | 5-100 characters | "Clean Water Initiative" |
| `category` | Number or Text | ✅ Yes | 0-8 or category name | 5 or "Health" |
| `goal` | Number | ✅ Yes | 0.01 - 1,000,000 BNB | 50 |
| `duration` | Number | ✅ Yes | 1-365 days | 60 |
| `description` | Text | ✅ Yes | Campaign details | "Providing clean water..." |

### Category Mapping
```
0 = Technology
1 = Arts
2 = Community
3 = Education
4 = Environment
5 = Health
6 = Social
7 = Charity
8 = Other
```

### Optional Business Details Columns

#### Team & Leadership
- `who1` (Text, Required) - Primary Team Member
- `who2` (Text, Optional) - Team Member 2
- `who3` (Text, Optional) - Team Member 3
- `ownership` (Number, Optional) - Ownership %

#### Overview
- `quantity` (Text, Optional) - Quantity estimated
- `introVideo` (URL, Optional) - Intro video URL
- `wishDreamPrayer` (Text, Optional) - Vision statement
- `urgent` (Boolean, Optional) - Urgent priority (TRUE/FALSE)
- `rank` (Number, Optional) - Priority rank

#### Product/Service (What)
- `what1` (Text, Required) - Primary product/service
- `what2` (Text, Optional) - Secondary product/service
- `what3` (Text, Optional) - Additional product/service
- `what4` (Text, Optional) - Additional product/service

#### Value Proposition (Why)
- `why1` (Text, Required) - Primary value proposition
- `why2` (Text, Optional) - Secondary value proposition
- `why3` (Text, Optional) - Additional value proposition

#### Strategy & Execution
- `how` (Text, Required) - Strategy/methodology
- `where` (Text, Required) - Target market/location
- `when` (Text, Required) - Timeline
- `strategies` (Text, Required) - Business strategies

#### Development Stages
- `concept` (Text, Required) - Concept description
- `mvp` (Text, Optional) - MVP status
- `launchV1` (Text, Optional) - Launch v1 status
- `currentVersion` (Text, Optional) - Current version

#### Market Analysis
- `tamBillions` (Number, Optional) - Total Addressable Market (billions)
- `targetReach2028Billions` (Number, Optional) - Target reach by 2028 (billions)

#### Customer Metrics
- `reachedEst` (Number, Optional) - Customers reached (estimate)
- `subsEst` (Number, Optional) - Subscribers (estimate)
- `convertedEst` (Number, Optional) - Converted customers (estimate)
- `upsoldEst` (Number, Optional) - Upsold customers (estimate)
- `advocatesEst` (Number, Optional) - Brand advocates (estimate)
- `partnersEst` (Number, Optional) - Partners (estimate)

#### Unit Economics
- `cpaEst` (Number, Optional) - Cost Per Acquisition (estimate)
- `targetCPA` (Number, Optional) - Target CPA
- `aspEst` (Number, Optional) - Average Selling Price (estimate)
- `targetASP` (Number, Optional) - Target ASP
- `cltv` (Number, Optional) - Customer Lifetime Value

#### Entrepreneur Segments
- `entrepreneursTier4` (Number, Optional) - Tier 4 entrepreneurs
- `entrepreneursTier4Target` (Text, Optional) - Tier 4 target
- `entrepreneursTier3` (Number, Optional) - Tier 3 entrepreneurs
- `entrepreneursTier3Target` (Text, Optional) - Tier 3 target
- `entrepreneursTier2` (Number, Optional) - Tier 2 entrepreneurs
- `entrepreneursTier2Target` (Text, Optional) - Tier 2 target
- `entrepreneursTier1` (Number, Optional) - Tier 1 entrepreneurs
- `entrepreneursTier1Target` (Text, Optional) - Tier 1 target

#### Revenue & Financial Metrics
- `revenueImpactedBillions` (Number, Optional) - Revenue impacted (billions)
- `revenueMillions` (Number, Optional) - Current revenue (millions)
- `netProfitPercent` (Number, Optional) - Net profit percentage
- `revenue2026Millions` (Number, Optional) - 2026 revenue projection (millions)
- `revenue2027Millions` (Number, Optional) - 2027 revenue projection (millions)
- `revenue2028Millions` (Number, Optional) - 2028 revenue projection (millions)

#### Profitability Metrics
- `netProfitPercentProjection` (Number, Optional) - Net profit % projection
- `grossProfitPercent` (Number, Optional) - Gross profit percentage
- `fcfEst` (Number, Optional) - Free Cash Flow estimate

#### Valuation
- `valuePerEntrepreneurThousands` (Number, Optional) - Value per entrepreneur (thousands)
- `value2024MillionsEst` (Number, Optional) - 2024 valuation (millions)
- `value2025MillionsEst` (Number, Optional) - 2025 valuation (millions)
- `value2026MillionsEst` (Number, Optional) - 2026 valuation (millions)
- `value2027MillionsEst` (Number, Optional) - 2027 valuation (millions)
- `value2028BillionsEst` (Number, Optional) - 2028 valuation (billions)

#### Financing
- `nettDebtThousands` (Number, Optional) - Net debt (thousands)
- `ask2026` (Number, Optional) - 2026 funding ask
- `offer2026` (Text, Optional) - 2026 offer details
- `highlights` (Text, Optional) - Key highlights

## Excel Template Example

Download the template: [Download Excel Template](#)

### Minimal Example (Required Fields Only)
```csv
title,category,goal,duration,description,who1,what1,why1,how,where,when,concept,strategies
Clean Water Initiative,Health,50,60,Providing clean water to rural communities,John Smith,Water Purification Systems,Clean water saves lives,Community partnerships,Rural Africa,Q1 2026,Proven technology deployment,Community engagement
Tech Education,Education,100,90,Teaching coding to underprivileged youth,Jane Doe,Coding Bootcamps,Digital skills empower youth,Online and in-person training,Southeast Asia,Q2 2026,Curriculum development complete,Partner with local schools
```

### Complete Example (With Business Details)
```csv
title,category,goal,duration,description,who1,who2,what1,what2,why1,how,where,when,concept,tamBillions,revenueMillions,revenue2026Millions,revenue2027Millions,revenue2028Millions,ask2026,strategies
Clean Water Initiative,5,50,60,Providing clean water to rural communities using solar-powered filtration systems,John Smith (CEO),Sarah Johnson (CTO),Solar Water Filters,Community Training Programs,Clean water is a human right,Partner with local NGOs and governments,Rural Africa and Asia,2026-2028,Deploy 1000 filtration systems across 50 villages,2.5,5,15,35,75,500000,Community partnerships + Government grants + Corporate sponsors
```

## API Usage

### 1. Upload Excel File

**Endpoint:** `POST /api/campaigns/bulk-create-from-excel`

**Request:**
```typescript
Content-Type: multipart/form-data

{
  file: File (Excel .xlsx or CSV .csv)
  walletAddress: string (server wallet address)
  performedBy: string (optional - admin username)
  dryRun: boolean (optional - validate without creating)
}
```

**Response:**
```typescript
{
  success: boolean;
  data?: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    campaigns: Array<{
      rowIndex: number;
      title: string;
      campaignAddress?: string;
      arweaveTxId?: string;
      businessDetailsId?: string;
      status: 'success' | 'failed';
      error?: string;
    }>;
  };
  errors?: Array<{
    rowIndex: number;
    field: string;
    message: string;
  }>;
}
```

### 2. Check Processing Status

**Endpoint:** `GET /api/campaigns/bulk-create-status?jobId=xxx`

**Response:**
```typescript
{
  success: boolean;
  data: {
    jobId: string;
    status: 'processing' | 'completed' | 'failed';
    progress: number; // 0-100
    totalCampaigns: number;
    processedCampaigns: number;
    failedCampaigns: number;
    results: Array<{
      title: string;
      campaignAddress?: string;
      status: string;
      error?: string;
    }>;
  };
}
```

## Workflow

### Automated Flow

```mermaid
graph TD
    A[Upload Excel File] --> B[Parse & Validate Rows]
    B --> C{Valid Data?}
    C -->|No| D[Return Validation Errors]
    C -->|Yes| E[For Each Row]
    E --> F[Upload Description + Media to Arweave]
    F --> G[Create Campaign Contract]
    G --> H[Wait for Transaction]
    H --> I[Extract Campaign Address]
    I --> J[Create Business Details Record]
    J --> K{More Rows?}
    K -->|Yes| E
    K -->|No| L[Return Results]
```

### Manual Verification Flow

1. **Upload with Dry Run**
   ```bash
   POST /api/campaigns/bulk-create-from-excel
   {
     file: excel_file,
     dryRun: true
   }
   ```
   - Returns validation results without creating campaigns

2. **Review Validation Results**
   - Check for errors
   - Fix Excel file if needed
   - Re-upload with dry run

3. **Create Campaigns**
   ```bash
   POST /api/campaigns/bulk-create-from-excel
   {
     file: excel_file,
     walletAddress: "0x...",
     dryRun: false
   }
   ```

4. **Monitor Progress**
   ```bash
   GET /api/campaigns/bulk-create-status?jobId=xxx
   ```

## Data Validation Rules

### Campaign Fields
- Title: 5-100 characters, non-empty
- Category: 0-8 or valid category name
- Goal: 0.01 - 1,000,000 BNB
- Duration: 1-365 days
- Description: Non-empty

### Business Details Fields
- Required if provided: `who1`, `what1`, `why1`, `how`, `where`, `when`, `concept`, `strategies`
- Optional: All other fields
- URLs: Must be valid HTTP/HTTPS URLs
- Numbers: Must be valid numbers (not text)
- Booleans: TRUE/FALSE or 1/0

### Category Text to Number Mapping
```typescript
const CATEGORY_MAP = {
  'technology': 0,
  'tech': 0,
  'arts': 1,
  'art': 1,
  'community': 2,
  'education': 3,
  'edu': 3,
  'environment': 4,
  'env': 4,
  'health': 5,
  'social': 6,
  'charity': 7,
  'other': 8,
};
```

## Error Handling

### Row-Level Errors
- Each invalid row is reported with row number and error details
- Valid rows continue processing
- Summary includes total success/failure counts

### Transaction Errors
- Insufficient balance: Stop processing, return detailed error
- Network errors: Retry up to 3 times with exponential backoff
- Contract errors: Skip row, log error, continue processing

## Best Practices

1. **Start Small**
   - Test with 1-2 campaigns first
   - Verify Arweave upload works
   - Check business details are saved correctly

2. **Use Dry Run**
   - Always validate before creating
   - Fix all validation errors
   - Ensure wallet has sufficient balance

3. **Prepare Data**
   - Remove empty rows
   - Use consistent category names
   - Validate URLs before upload
   - Check number formats

4. **Monitor Progress**
   - Check transaction confirmations
   - Verify campaigns on subgraph
   - Verify business details in database

5. **Handle Failures**
   - Note failed row numbers
   - Fix issues in Excel
   - Re-upload only failed rows

## Security Considerations

- Only authorized server wallets can create campaigns
- Wallet audit logs track all transactions
- Business details require campaign ownership verification
- File size limits: 10MB max
- Row limits: 100 campaigns per upload

## Next Steps

1. Export your Google Sheets to Excel (.xlsx) or CSV (.csv)
2. Ensure all required columns are present
3. Validate data matches the schema above
4. Use the API endpoint or upload UI to process the file
5. Monitor progress and handle any errors

## Support

For questions or issues:
- Check validation error messages
- Review row-by-row results
- Verify wallet balance and network connectivity
- Contact admin for server wallet access
