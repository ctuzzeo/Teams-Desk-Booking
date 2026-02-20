// /api/users/index.js - Search Azure AD users by name

const { ConfidentialClientApplication } = require('@azure/msal-node');
const fetch = require('node-fetch');

// Use same env vars as bookings API
// IMPORTANT: The app registration ID from README is 6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2
// But bookings API has hardcoded fallback a833902c-4151-47db-a575-9dadd65a01b3
// We should use environment variables only - no hardcoded fallbacks for security
// The env vars should point to the correct app registration with User.Read.All permission
function getCredentials() {
  // Use environment variables only - these should be set in Azure Functions configuration
  const clientId = process.env['AZURE_CLIENT_ID'] || process.env['AZURE_AD_CLIENT_ID'];
  const clientSecret = process.env['AZURE_CLIENT_SECRET'] || process.env['AZURE_AD_CLIENT_SECRET'];
  const tenantId = process.env['AZURE_TENANT_ID'] || process.env['AZURE_AD_TENANT_ID'];
  
  return {
    clientId,
    clientSecret,
    tenantId,
  };
}

const SCOPES = ['https://graph.microsoft.com/.default'];

async function acquireToken(credentials) {
  const { clientId, clientSecret, tenantId } = credentials;
  
  if (!clientId || !clientSecret || !tenantId) {
    throw new Error('Azure AD credentials not configured');
  }
  
  const msalConfig = {
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      clientSecret,
    },
  };
  
  let cca;
  try {
    cca = new ConfidentialClientApplication(msalConfig);
  } catch (e) {
    throw new Error(`MSAL client initialization failed: ${e.message}`);
  }
  
  const result = await cca.acquireTokenByClientCredential({ scopes: SCOPES });
  if (!result || !result.accessToken) {
    throw new Error('Failed to acquire access token');
  }
  return result.accessToken;
}

module.exports = async function (context, req) {
  try {
    if (req.method !== 'GET') {
      context.res = { status: 405, body: { error: 'Method not allowed' } };
      return;
    }

    const credentials = getCredentials();
    
    if (!credentials.clientId || !credentials.clientSecret || !credentials.tenantId) {
      context.log('[users API] Missing credentials:', {
        hasClientId: !!credentials.clientId,
        hasClientSecret: !!credentials.clientSecret,
        hasTenantId: !!credentials.tenantId,
        envVars: Object.keys(process.env).filter(k => k.includes('AZURE') || k.includes('CLIENT') || k.includes('TENANT'))
      });
      context.res = { status: 500, body: { error: 'Azure AD credentials not configured', details: 'Check environment variables: AZURE_CLIENT_ID, AZURE_CLIENT_SECRET, AZURE_TENANT_ID' } };
      return;
    }

    const searchQuery = (req.query.search || '').trim();
    if (!searchQuery || searchQuery.length < 2) {
      context.res = { status: 200, body: { users: [] } };
      return;
    }

    const accessToken = await acquireToken(credentials);
    
    // Log app registration details for debugging (mask secret)
    const maskedSecret = credentials.clientSecret ? `${credentials.clientSecret.substring(0, 4)}...${credentials.clientSecret.substring(credentials.clientSecret.length - 4)}` : 'none';
    context.log(`[users API] Using app registration:`, {
      clientId: credentials.clientId,
      tenantId: credentials.tenantId,
      hasClientSecret: !!credentials.clientSecret,
      clientSecretPreview: maskedSecret
    });
    
    // Verify this is the correct app registration (from README)
    const expectedAppId = '6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2';
    if (credentials.clientId && credentials.clientId !== expectedAppId) {
      context.log(`[users API] WARNING: App registration ID mismatch! Expected: ${expectedAppId}, Using: ${credentials.clientId}`);
      context.log(`[users API] This might be why User.Read.All permission is not working.`);
    }
    
    // Search users - use $filter with startswith (case-sensitive but simpler)
    // Graph API doesn't support case-insensitive contains easily, so we'll filter client-side if needed
    // Note: $orderby is not supported with $filter startswith, so we'll sort client-side
    // OData requires single quotes within string values to be escaped by doubling them ('')
    const escapedQuery = searchQuery.replace(/'/g, "''");
    const searchUrl = `https://graph.microsoft.com/v1.0/users?$filter=startswith(displayName,'${escapedQuery}') or startswith(mail,'${escapedQuery}') or startswith(userPrincipalName,'${escapedQuery}')&$select=id,displayName,mail,userPrincipalName&$top=50`;
    
    context.log(`[users API] Searching for: ${searchQuery}, URL: ${searchUrl}`);

    const response = await fetch(searchUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    const responseText = await response.text();
    context.log(`[users API] Response status: ${response.status}, body: ${responseText.substring(0, 500)}`);

    if (!response.ok) {
      let errorDetails;
      try {
        const errorJson = JSON.parse(responseText);
        if (errorJson.error && errorJson.error.code === 'Authorization_RequestDenied') {
          errorDetails = {
            error: 'Insufficient permissions',
            message: 'The Azure AD app registration does not have the required permissions to search users.',
            requiredPermission: 'User.Read.All (Application permission)',
            instructions: 'Please add User.Read.All as an Application permission in Azure AD app registration and grant admin consent.',
            graphError: errorJson.error
          };
        } else {
          errorDetails = {
            error: 'Failed to search users',
            graphError: errorJson.error || errorJson,
            rawResponse: responseText
          };
        }
      } catch (e) {
        errorDetails = {
          error: 'Failed to search users',
          rawResponse: responseText
        };
      }
      
      context.log(`[users API] Graph API error: ${JSON.stringify(errorDetails)}`);
      context.res = { 
        status: response.status, 
        body: errorDetails
      };
      return;
    }

    let data;
    try {
      data = JSON.parse(responseText);
    } catch (e) {
      context.res = { 
        status: 500, 
        body: { error: 'Failed to parse response', details: responseText } 
      };
      return;
    }

    // Filter results case-insensitively on client side since Graph API filter is case-sensitive
    // Also sort by displayName since $orderby is not supported with $filter startswith
    const searchLower = searchQuery.toLowerCase();
    const users = (data.value || [])
      .filter(user => {
        const displayName = (user.displayName || '').toLowerCase();
        const mail = (user.mail || '').toLowerCase();
        const upn = (user.userPrincipalName || '').toLowerCase();
        return displayName.includes(searchLower) || mail.includes(searchLower) || upn.includes(searchLower);
      })
      .map(user => ({
        id: user.id,
        displayName: user.displayName || user.mail || user.userPrincipalName,
        email: user.mail || user.userPrincipalName,
        userPrincipalName: user.userPrincipalName,
      }))
      .sort((a, b) => {
        // Sort by displayName alphabetically
        const nameA = (a.displayName || '').toLowerCase();
        const nameB = (b.displayName || '').toLowerCase();
        return nameA.localeCompare(nameB);
      })
      .slice(0, 20); // Limit to 20 results

    context.log(`[users API] Found ${users.length} users`);
    context.res = { status: 200, body: { users } };
  } catch (err) {
    context.res = { 
      status: 500, 
      body: { error: err.message, stack: err.stack } 
    };
  }
};

