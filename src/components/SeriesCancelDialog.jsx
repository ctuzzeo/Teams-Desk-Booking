import React, { useEffect, useState } from "react";
import "./Dialog.css";

export function SeriesCancelDialog({ 
  isOpen, 
  message, 
  onConfirm, 
  onCancel,
  isDecline = false 
}) {
  const [cancelSeries, setCancelSeries] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCancelSeries(false);
      // Prevent body scroll when dialog is open
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    onConfirm(cancelSeries);
  };

  const actionText = isDecline ? "decline" : "cancel";

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div className="dialog-container" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-content">
          <p className="dialog-message">{message}</p>
          <p className="dialog-message" style={{ marginTop: '1rem', fontSize: '0.95rem', color: '#ccc' }}>
            This is a recurring meeting. Would you like to {actionText} just this instance or the entire series?
          </p>
          <label className="dialog-checkbox" style={{ marginTop: '1rem' }}>
            <input
              type="checkbox"
              checked={cancelSeries}
              onChange={(e) => setCancelSeries(e.target.checked)}
            />
            <span>{isDecline ? "Decline" : "Cancel"} entire series</span>
          </label>
        </div>
        <div className="dialog-actions">
          <button className="dialog-btn dialog-btn--primary" onClick={handleConfirm}>
            {cancelSeries ? `${isDecline ? "Decline" : "Cancel"} Series` : `${isDecline ? "Decline" : "Cancel"} This Instance`}
          </button>
          <button className="dialog-btn dialog-btn--secondary" onClick={onCancel}>
            No
          </button>
        </div>
      </div>
    </div>
  );
}

