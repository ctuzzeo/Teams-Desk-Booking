import React, { useEffect, useState } from "react";
import "./Dialog.css";

export function ConfirmDialog({ isOpen, message, onConfirm, onCancel, showEmailCheckbox = false, emailCheckboxDefault = true }) {
  const [sendEmailNotification, setSendEmailNotification] = useState(emailCheckboxDefault);

  useEffect(() => {
    if (isOpen) {
      // Reset checkbox to default when dialog opens
      setSendEmailNotification(emailCheckboxDefault);
      // Prevent body scroll when dialog is open
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [isOpen, emailCheckboxDefault]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    onConfirm(sendEmailNotification);
  };

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div className="dialog-container" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-content">
          <p className="dialog-message">{message}</p>
          {showEmailCheckbox && (
            <label className="dialog-checkbox">
              <input
                type="checkbox"
                checked={sendEmailNotification}
                onChange={(e) => setSendEmailNotification(e.target.checked)}
              />
              <span>Send me a calendar invite (email notification)</span>
            </label>
          )}
        </div>
        <div className="dialog-actions">
          <button className="dialog-btn dialog-btn--primary" onClick={handleConfirm}>
            Yes
          </button>
          <button className="dialog-btn dialog-btn--secondary" onClick={onCancel}>
            No
          </button>
        </div>
      </div>
    </div>
  );
}

export function MessageDialog({ isOpen, message, isError, onClose }) {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog-container" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-content">
          <p className="dialog-message">{message}</p>
        </div>
        <div className="dialog-actions dialog-actions--single">
          <button className="dialog-btn dialog-btn--primary" onClick={onClose}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

