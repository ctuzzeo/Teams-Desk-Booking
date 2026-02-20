# Teams Desk Booking App

A Microsoft Teams sidebar application for booking desks and shared workspaces in Akixi offices. The app integrates with Microsoft Places (formerly known as Office 365 Places) to manage desk reservations through Exchange Online calendar events.

## Overview

This is a full-stack web application that runs as a Teams app, allowing employees to:
- View available desks and shared workspaces
- Book desks for specific dates
- Cancel their own bookings
- See who has booked which desks
- View historical bookings

The app supports multiple office locations (currently Peterborough) with different desk layouts and booking rules.

## What It Does

### Core Features

1. **Desk Booking**
   - Book individual desks for a full day (8:00 AM - 6:00 PM)
   - View real-time availability
   - See booking status (Available, Booked, or who booked it)

2. **Multi-Person Resources**
   - Supports capacity-based booking for shared resources:
     - **Peterborough**: Large Standing Desk (capacity: 8)
   - Multiple people can book the same resource up to its capacity
   - Displays all current bookers as a list (one name per line)
   - Shows booking count (e.g., "3 of 8")

3. **Booking Management**
   - Cancel your own bookings
   - View historical bookings (past dates)
   - Automatic conflict detection

4. **User Interface**
   - Dark theme matching Teams design
   - Responsive layouts for different screen sizes
   - Custom dialogs for confirmations and messages
   - Visual indicators for booking status
   - List format display for multi-person bookings

5. **Authentication**
   - Single Sign-On (SSO) via Microsoft Teams
   - Automatic user identification
   - Secure token-based authentication

## What It Doesn't Do

- **No Email Notifications**: Calendar events are created without sending confirmation emails or calendar invites to users
- **No Recurring Bookings**: Only single-day bookings are supported
- **No Time Slots**: Bookings are for full days only (8:00 AM - 6:00 PM)
- **No Admin Interface**: No separate admin panel for managing desks or users
- **No Booking Modifications**: Users can only cancel and rebook, not modify existing bookings
- **No Waitlists**: No queue system for fully booked resources
- **No Notifications**: No push notifications or reminders about upcoming bookings

## Architecture

### Frontend (React + Vite)

- **Framework**: React 18 with Vite for fast development and optimized builds
- **UI Library**: Fluent UI React Components for Teams-consistent design
- **Teams Integration**: Microsoft Teams JavaScript SDK v2 for SSO and context
- **State Management**: React hooks (useState, useEffect, useCallback)
- **Styling**: CSS modules with dark theme

### Backend (Azure Functions)

- **Runtime**: Node.js Azure Functions
- **Authentication**: MSAL (Microsoft Authentication Library) for service-to-service authentication
- **API**: Microsoft Graph API for:
  - Reading calendar events (bookings)
  - Creating calendar events (new bookings)
  - Deleting calendar events (cancellations)
  - Accessing Microsoft Places data (desks and workspaces)

### Deployment

- **Hosting**: Azure Static Web Apps
- **Environments**: 
  - **Production**: `happy-river-07a308303.6.azurestaticapps.net`
  - **Staging**: `blue-field-082fa2903.3.azurestaticapps.net`
- **CI/CD**: GitHub Actions for automatic deployment
- **Manifest**: Teams app manifest packaged as ZIP for sideloading

## Project Structure

```
TeamsDeskBooking/
├── src/                          # Frontend React application
│   ├── App.jsx                   # Main app component, SSO handling
│   ├── BookingPage.jsx            # Core booking logic and state management
│   ├── PeterboroughLayout.jsx    # Peterborough office layout rendering
│   ├── components/
│   │   └── Dialog.jsx            # Custom dialog components
│   ├── hooks/
│   │   └── useProgressiveLoading.js
│   └── useTeamsSSO.ts            # Teams SSO hook
├── api/                          # Azure Functions backend
│   ├── bookings/
│   │   └── index.js             # Main booking API (GET, POST, DELETE)
│   ├── workspaces/
│   │   └── index.js             # Microsoft Places data retrieval
│   └── [other endpoints]
├── manifest/                     # Teams app manifest files
│   ├── manifest.json             # Base manifest template
│   └── TeamsDeskBooking*.zip    # Packaged manifests
├── scripts/
│   └── build-manifest.js         # Manifest builder script
└── public/                       # Static assets
```

## Key Components

### BookingPage.jsx

The core component that:
- Fetches desk availability from the API
- Manages booking state for all desks
- Handles booking and cancellation actions
- Processes multi-person booking logic
- Formats dates and names for display

### PeterboroughLayout.jsx

Renders the Peterborough office layout:
- 34 individual desks (Desk 1-34)
- Large Standing Desk (capacity-based, 8 people)
- Circular standing desk visualization
- Responsive grid layout

- 16 individual desks (Desk 1-16)
- Standing Desk (capacity-based, 6 people)
- Small Meeting Table (capacity-based, 4 people)
- Card-based layout with side panel

### API Endpoints

#### `GET /api/bookings`
- **Purpose**: Retrieve all bookings for a specific building and date
- **Parameters**: `building` (Peterborough), `date` (YYYY-MM-DD)
- **Returns**: Array of workspace/desk objects with booking information
- **Processing**: 
  - Fetches Microsoft Places data
  - Queries Exchange calendars for each desk
  - Aggregates multiple bookings for capacity-based resources
  - Extracts attendee names from calendar events

#### `POST /api/bookings`
- **Purpose**: Create a new desk booking
- **Body**: `{ email, date, user }`
- **Action**: Creates a calendar event in the desk's Exchange calendar
- **Note**: Does NOT send email notifications (attendees are not added to prevent emails)

#### `DELETE /api/bookings`
- **Purpose**: Cancel an existing booking
- **Body**: `{ email, date, user }`
- **Action**: Finds and deletes the matching calendar event
- **Matching**: Checks user email against event attendees, organizer, and subject line

## Configuration

### Environment Variables

The backend Azure Functions require these environment variables:

- `AZURE_CLIENT_ID`: Azure AD application ID
- `AZURE_CLIENT_SECRET`: Azure AD application secret
- `AZURE_TENANT_ID`: Azure AD tenant ID
- `SWA_BASE_URL`: Base URL for the Static Web App (optional, defaults to production)

### Azure AD Configuration

The app requires an Azure AD app registration with:

- **Application ID**: `6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2`
- **Identifier URIs**: 
  - Production: `api://happy-river-07a308303.6.azurestaticapps.net/6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2`
  - Staging: `api://blue-field-082fa2903.3.azurestaticapps.net/6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2`
- **API Permissions**: 
  - `Calendars.ReadWrite` (Delegated) - for booking management
  - `Place.Read.All` (Delegated) - for Microsoft Places data
  - `User.Read.All` (Application permission) - **REQUIRED** for:
    - Reading attendees from other users' calendars (especially for Teams meetings)
    - Searching users in the user picker (for meeting attendees)
  
  **Important**: `User.Read.All` must be:
  1. Added as an **Application permission** (not Delegated)
  2. Granted **admin consent** in Azure AD
  3. Without this permission:
     - User search will fail with "Authorization_RequestDenied" error
     - You may only see the organizer and room resource in Teams meeting attendees
- **Redirect URIs**: Configured in Teams app manifest

### Resource Mailboxes

Desk mailboxes are configured as **resource mailboxes** in Exchange Online. They:
- Store calendar events representing bookings
- Do NOT send email notifications (configured to prevent this)

## Prerequisites

- **Node.js** 18 or later
- **npm** (comes with Node.js)
- **Azure account** with:
  - Azure Static Web Apps resource
  - Azure Functions (included with Static Web Apps)
  - Azure AD app registration
- **Exchange Online** with:
  - Microsoft Places configured
  - Resource mailboxes created for each desk
- **Microsoft Teams** Developer Portal access (for sideloading)

## Installation

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd TeamsDeskBooking
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure environment variables** (for local development):
   - Create `.env` file in the `api` directory
   - Add Azure AD credentials (see Configuration section)

## Development

### Running Locally

Start the Vite development server:

```bash
npm run dev
```

The app will be available at `http://localhost:5173`.

**Note**: Local development has limitations:
- Teams SSO requires the app to run in Teams context
- API endpoints require Azure Functions runtime
- For full testing, use the staging environment

### Building for Production

Create an optimized production build:

```bash
npm run build
```

Output is in the `dist/` directory.

### Building Teams Manifests

#### Production Manifest

```bash
npm run manifest:prod
```

Creates `manifest/TeamsDeskBooking.zip` with production URLs.

#### Staging Manifest

```bash
node scripts/build-manifest.js staging blue-field-082fa2903.3.azurestaticapps.net
```

Or using environment variable:

```bash
STAGING_URL=blue-field-082fa2903.3.azurestaticapps.net npm run manifest:staging
```

Creates `manifest/TeamsDeskBooking-staging.zip` with staging URLs.

**Important**: Staging and production manifests have different:
- App IDs (for coexistence in Teams)
- Version numbers
- Resource URLs (must match hosting domain)

## Deployment

### Automatic Deployment (GitHub Actions)

The repository includes GitHub Actions workflows that automatically deploy:

- **Production**: Deploys from `main` branch → `happy-river-07a308303.6.azurestaticapps.net`
- **Staging**: Deploys from `staging` branch → `blue-field-082fa2903.3.azurestaticapps.net`

#### Required GitHub Secrets

- `AZURE_STATIC_WEB_APPS_API_TOKEN_HAPPY_RIVER_07A308303` (production)
- `AZURE_STATIC_WEB_APPS_API_TOKEN_STAGING` (staging)

Get these tokens from:
1. Azure Portal → Static Web App → Deployment → Deployment tokens
2. Copy the deployment token
3. Add as GitHub secret

### Manual Deployment

1. **Build the app**:
   ```bash
   npm run build
   ```

2. **Deploy to Azure Static Web Apps**:
   - Use Azure Portal, Azure CLI, or VS Code extension
   - Or push to the appropriate branch to trigger automatic deployment

3. **Update Teams Manifest**:
   - Build the manifest (see "Building Teams Manifests" above)
   - Upload to [Teams Developer Portal](https://dev.teams.microsoft.com/)
   - Or sideload for testing

### Sideloading the Teams App

1. Build the appropriate manifest (production or staging)
2. In Teams, go to **Apps** → **Manage your apps** → **Upload an app**
3. Select the ZIP file from `manifest/` directory
4. The app will appear in your Teams sidebar

## Booking Logic

### Single-Person Desks

- One booking per desk per day
- When booked, shows the booker's name
- Only the booker can see the "Cancel" button
- Other users see "Booked" status

### Capacity-Based Resources

Resources with capacity > 1:
- **Peterborough Large Standing Desk**: Capacity 8

Behavior:
- Multiple people can book simultaneously
- Shows all bookers as a list (one per line)
- Displays booking count (e.g., "3 of 8")
- "Book" button disabled when at capacity
- Each booker can cancel their own booking
- "Book" and "Cancel" buttons never appear simultaneously for the same user

### Name Matching

The app uses robust name matching to identify user bookings:
- Checks multiple user name fields: `displayName`, `name`, `email`, `userPrincipalName`, `preferred_username`
- Case-insensitive comparison
- Partial matching (e.g., "Chris Admin" matches "chris admin")
- Extracts names from calendar event subjects and attendees

## Troubleshooting

### SSO Failures

If SSO fails, check:
1. Azure AD app registration has correct identifier URIs
2. Resource URL in manifest matches the hosting domain
3. Both staging and production resource URLs are in Azure AD `identifierUris` array

### Bookings Not Appearing

1. Check API logs in Azure Portal
2. Verify resource mailboxes exist in Exchange
3. Ensure Microsoft Places is configured
4. Check that desk email addresses match the expected format

### Email Notifications Still Sending

The app creates calendar events **without attendees** to prevent emails. If emails are still being sent:
1. Verify the code is not adding attendees
2. Check Exchange resource mailbox settings
3. Consider PowerShell: `Set-CalendarProcessing -Identity "desk@domain.com" -AutomateProcessing AutoAccept`

## Contributing

1. Create a feature branch from `staging`
2. Make changes and test in staging environment
3. Submit a pull request to `staging`
4. After testing, merge `staging` → `main` for production

**Important**: Never push directly to `main` unless explicitly requested.

## License

[Add your license information here]

## Support

For issues or questions, contact [your support contact or team].
