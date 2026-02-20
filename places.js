// Module to interact with Microsoft Places API

/**
 * Fetch desk information from Microsoft Places API
 * @param {string} resourceId - The resource ID of the desk
 * @param {string} accessToken - OAuth access token for Microsoft Graph
 * @returns {Promise<object>} Desk metadata including capacity and coordinates
 */
export async function fetchDeskInfo(resourceId, accessToken) {
    const url = `https://graph.microsoft.com/v1.0/places/workspace/${resourceId}`;
    const response = await fetch(url, {
        headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
        }
    });

    if (!response.ok) {
        throw new Error(`Failed to fetch desk ${resourceId}: ${response.status}`);
    }

    const data = await response.json();
    return {
        id: resourceId,
        capacity: data.capacity || 1,
        coordinates: {
            x: data.location?.coordinates?.x || 0,
            y: data.location?.coordinates?.y || 0
        }
    };
}

/**
 * Fetch metadata for multiple desks
 * @param {string[]} resourceIds - List of desk resource IDs
 * @param {string} accessToken - OAuth access token
 * @returns {Promise<object[]>} Array of desk metadata objects
 */
export async function fetchDesks(resourceIds, accessToken) {
    const desks = [];
    for (const id of resourceIds) {
        const info = await fetchDeskInfo(id, accessToken);
        desks.push(info);
    }
    return desks;
}