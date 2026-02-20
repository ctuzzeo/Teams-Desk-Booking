import { useState, useEffect } from 'react';

export function useProgressiveLoading(date, location) {
    const [availabilityData, setAvailabilityData] = useState(null);
    const [detailedData, setDetailedData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // First pass - quick availability check
    useEffect(() => {
        async function fetchAvailability() {
            try {
                const response = await fetch(`/api/desks/availability?date=${date}&location=${location}`);
                const data = await response.json();
                setAvailabilityData(data);
            } catch (err) {
                setError(err);
            }
        }
        fetchAvailability();
    }, [date, location]);

    // Second pass - detailed booking info
    useEffect(() => {
        async function fetchDetails() {
            if (!availabilityData) return;
            try {
                const response = await fetch(`/api/desks/details?date=${date}&location=${location}`);
                const data = await response.json();
                setDetailedData(data);
                setLoading(false);
            } catch (err) {
                setError(err);
            }
        }
        fetchDetails();
    }, [availabilityData, date, location]);

    return {
        quickStatus: availabilityData,
        fullDetails: detailedData,
        loading,
        error
    };
}