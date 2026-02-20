import React, { useEffect } from "react";
import "./Dialog.css";

export function ConflictWarningDialog({ 
  isOpen, 
  conflicts, 
  onConfirm, 
  onCancel,
  isAttendeeConflict = false
}) {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const formatDate = (dateStr) => {
    const date = new Date(dateStr + 'T12:00:00');
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return `${days[date.getDay()]}, ${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  };

  const formatTime = (timeStr) => {
    const [hour, minute] = timeStr.split(':');
    const h = parseInt(hour, 10);
    const period = h >= 12 ? 'PM' : 'AM';
    const displayHour = h > 12 ? h - 12 : (h === 0 ? 12 : h);
    return `${displayHour}:${minute} ${period}`;
  };

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div className="dialog-container dialog-container--large" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-content">
          <h3 className="dialog-title">
            {isAttendeeConflict ? 'Attendee Availability Conflicts' : 'Booking Conflicts Detected'}
          </h3>
          <p className="dialog-message" style={{ marginBottom: '1rem' }}>
            {isAttendeeConflict 
              ? 'The following attendees are busy during the requested meeting times:'
              : 'The following dates could not be reserved due to existing bookings:'}
          </p>
          <div style={{ 
            maxHeight: '300px', 
            overflowY: 'auto', 
            border: '1px solid #444', 
            borderRadius: '4px', 
            padding: '1rem',
            backgroundColor: '#1a1a1a',
            marginBottom: '1rem'
          }}>
            {conflicts.map((conflict, index) => (
              <div key={index} style={{ 
                marginBottom: index < conflicts.length - 1 ? '0.75rem' : 0,
                paddingBottom: index < conflicts.length - 1 ? '0.75rem' : 0,
                borderBottom: index < conflicts.length - 1 ? '1px solid #333' : 'none'
              }}>
                <div style={{ fontWeight: 500, color: '#ffe9ed', marginBottom: '0.25rem' }}>
                  {formatDate(conflict.date)}
                </div>
                <div style={{ fontSize: '0.9rem', color: '#ccc' }}>
                  {formatTime(conflict.startTime)} - {formatTime(conflict.endTime)}
                  {isAttendeeConflict ? (
                    <>
                      {conflict.attendeeName && (
                        <span style={{ color: '#999', marginLeft: '0.5rem' }}>
                          ({conflict.attendeeName})
                        </span>
                      )}
                      {conflict.conflictSubject && (
                        <div style={{ fontSize: '0.85rem', color: '#aaa', marginTop: '0.25rem' }}>
                          Conflicting: {conflict.conflictSubject}
                        </div>
                      )}
                    </>
                  ) : (
                    conflict.organizerName && (
                      <span style={{ color: '#999', marginLeft: '0.5rem' }}>
                        ({conflict.organizerName})
                      </span>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
          <p className="dialog-message" style={{ fontSize: '0.9rem', color: '#ccc' }}>
            {isAttendeeConflict 
              ? 'The invite will still be sent to these attendees. Would you like to proceed?'
              : 'Would you like to proceed with booking the remaining dates?'}
          </p>
        </div>
        <div className="dialog-actions">
          <button className="dialog-btn dialog-btn--primary" onClick={onConfirm}>
            Proceed Anyway
          </button>
          <button className="dialog-btn dialog-btn--secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

