import React from "react";
import "./SnugDesk.css";

/**
 * SnugDesk - Visual representation of The Snug room desk layout
 * Shows 3 chairs around a circular table at equal points (120 degrees apart)
 * When isBooked is true, shows attendees in the center of the table
 */
export default function SnugDesk({ attendees = [], isBooked = false }) {
  // Total 3 chairs positioned at 120-degree intervals around the circle
  // Chairs are always empty - attendees are shown in the center when booked

  return (
    <div className={`snug-desk ${isBooked ? "snug-desk--booked" : ""}`}>
      <div className="snug-desk__container">
        {/* Main circular table */}
        <div className="snug-desk__table">
          <div className="snug-desk__circle"></div>
          
          {/* Attendees in the center of the table */}
          {isBooked && attendees.length > 0 && (
            <div className="snug-desk__attendees">
              {attendees.map((attendee, index) => (
                <div key={index} className="snug-desk__attendee-name">
                  {attendee}
                </div>
              ))}
            </div>
          )}

          {/* Three chairs positioned at 120-degree intervals */}
          {/* Chair 1: Top */}
          <div className="snug-desk__chair snug-desk__chair--1">
            <div className="snug-desk__chair-empty"></div>
          </div>
          
          {/* Chair 2: Bottom-left (120 degrees from top) */}
          <div className="snug-desk__chair snug-desk__chair--2">
            <div className="snug-desk__chair-empty"></div>
          </div>
          
          {/* Chair 3: Bottom-right (240 degrees from top) */}
          <div className="snug-desk__chair snug-desk__chair--3">
            <div className="snug-desk__chair-empty"></div>
          </div>
        </div>
      </div>
    </div>
  );
}

