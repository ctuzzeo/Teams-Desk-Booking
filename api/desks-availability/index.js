const { get, set, getCacheKey } = require('../bookings/cache');

module.exports = async function (context, req) {
    try {
        const { date, location } = req.query;
        if (!date || !location) {
            context.res = {
                status: 400,
                body: "Please provide date and location parameters"
            };
            return;
        }

        // Try cache first
        const cacheKey = getCacheKey(date, location);
        const cachedData = get(cacheKey);
        if (cachedData) {
            context.res = {
                body: cachedData
            };
            return;
        }

        // Quick availability check (just booked/available status)
        const quickAvailability = await getQuickAvailability(date, location);
        
        // Cache the result
        set(cacheKey, quickAvailability);

        context.res = {
            body: quickAvailability
        };
    } catch (error) {
        context.log.error('Error in availability check:', error);
        context.res = {
            status: 500,
            body: "Error checking availability"
        };
    }
};

async function getQuickAvailability(date, location) {
    // Implementation would do a fast check of just availability status
    // without fetching detailed booking information
    return {
        desks: {
            // Quick status for each desk
            desk01: { available: true },
            desk02: { available: false },
            // etc...
        },
        timestamp: new Date().toISOString()
    };
}