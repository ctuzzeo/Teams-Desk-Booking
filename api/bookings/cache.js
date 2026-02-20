// Simple in-memory cache with TTL
const cache = new Map();

function getCacheKey(date, location) {
    return `${date}_${location}`;
}

function get(key) {
    const item = cache.get(key);
    if (!item) return null;
    if (Date.now() > item.expiry) {
        cache.delete(key);
        return null;
    }
    return item.value;
}

function set(key, value, ttlMs = 30000) { // 30 second default TTL
    cache.set(key, {
        value,
        expiry: Date.now() + ttlMs
    });
}

module.exports = { get, set, getCacheKey };