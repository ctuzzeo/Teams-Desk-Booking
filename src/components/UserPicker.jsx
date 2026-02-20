import React, { useState, useEffect, useRef } from "react";
import "./UserPicker.css";

export function UserPicker({ value, onChange, placeholder = "Search for a user...", onLog, className = "", showRemoveButton = false, onRemove, availability = null }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const debounceTimer = useRef(null);
  const containerRef = useRef(null);

  // Initialize selected user from value prop
  // Only sync when value actually changes from parent (not during typing)
  useEffect(() => {
    const valueDisplay = !value ? '' : (typeof value === 'string' ? value : (value.displayName || value.email || ''));
    const currentDisplay = selectedUser ? (selectedUser.displayName || selectedUser.email) : '';
    
    // Don't sync if user is actively typing (searchQuery doesn't match current selection)
    // This prevents resetting the search query while user is typing
    const isUserTyping = searchQuery !== currentDisplay && searchQuery.length > 0;
    
    if (isUserTyping) {
      // User is typing, don't interfere
      return;
    }
    
    // Only sync if the value from parent doesn't match what we currently have
    if (valueDisplay !== currentDisplay) {
      if (value && typeof value === 'string') {
        // Legacy support: if value is an email string, treat as external
        setSelectedUser({ email: value, displayName: value, isInternal: false });
        setSearchQuery(value);
      } else if (value && typeof value === 'object') {
        if (value.email) {
          // New format: { email, isInternal }
          setSelectedUser({ 
            email: value.email, 
            displayName: value.displayName || value.email,
            isInternal: value.isInternal !== undefined ? value.isInternal : false
          });
          setSearchQuery(value.displayName || value.email || "");
        } else {
          // Legacy object format
          setSelectedUser({ ...value, isInternal: false });
          setSearchQuery(value.displayName || value.email || "");
        }
      } else {
        // Value is null/undefined - clear selection
        setSelectedUser(null);
        setSearchQuery("");
      }
    }
  }, [value, selectedUser, searchQuery]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Debounced search
  useEffect(() => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    if (searchQuery.length < 2) {
      setUsers([]);
      setIsOpen(false);
      return;
    }

    debounceTimer.current = setTimeout(async () => {
      setIsLoading(true);
      const url = `/api/users?search=${encodeURIComponent(searchQuery)}`;
      
      // Log to debug log if available
      if (onLog) {
        onLog('[UserPicker] Searching users', { url, searchQuery });
      }
      
      try {
        const response = await fetch(url);
        const data = await response.json();
        
        if (onLog) {
          onLog('[UserPicker] Search response', { 
            status: response.status, 
            url,
            hasUsers: !!data.users,
            userCount: Array.isArray(data.users) ? data.users.length : 0,
            error: data.error,
            data: data
          });
        }
        
        if (data.users) {
          setUsers(data.users);
          setIsOpen(true);
        } else if (data.error) {
          if (onLog) {
            onLog('[UserPicker] API error', { error: data.error, details: data.details });
          }
          setUsers([]);
        } else {
          if (onLog) {
            onLog('[UserPicker] Unexpected response format', { data });
          }
          setUsers([]);
        }
      } catch (err) {
        if (onLog) {
          onLog('[UserPicker] Failed to search users', { error: err.message, stack: err.stack });
        }
        setUsers([]);
      } finally {
        setIsLoading(false);
      }
    }, 300);

    return () => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
    };
  }, [searchQuery]);

  // Simple email validation
  const isValidEmail = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  };

  const handleInputChange = (e) => {
    const newQuery = e.target.value;
    setSearchQuery(newQuery);
    
    // If it looks like a complete email address, use it directly (external user)
    if (isValidEmail(newQuery.trim())) {
      setSelectedUser({ email: newQuery.trim(), displayName: newQuery.trim(), isInternal: false });
      if (onChange) {
        onChange({ email: newQuery.trim(), isInternal: false });
      }
    } else {
      // For non-email queries, clear selected user if the query doesn't match
      // This allows searching for internal users even when one is already selected
      const currentDisplay = selectedUser ? (selectedUser.displayName || selectedUser.email) : '';
      if (newQuery.trim() !== currentDisplay.trim()) {
        setSelectedUser(null);
        if (onChange) {
          onChange(null);
        }
      }
    }
  };

  const handleBlur = () => {
    // On blur, if the input looks like an email, use it (external user)
    const trimmed = searchQuery.trim();
    if (trimmed && isValidEmail(trimmed)) {
      setSelectedUser({ email: trimmed, displayName: trimmed, isInternal: false });
      if (onChange) {
        onChange({ email: trimmed, isInternal: false });
      }
    }
    // Close dropdown after a short delay to allow clicking on options
    setTimeout(() => setIsOpen(false), 200);
  };

  const handleSelectUser = (user) => {
    setSelectedUser({ ...user, isInternal: true });
    setSearchQuery(user.displayName || user.email);
    setIsOpen(false);
    if (onChange) {
      onChange({ email: user.email, isInternal: true }); // Pass email and internal flag to parent
    }
  };

  const handleClear = () => {
    setSelectedUser(null);
    setSearchQuery("");
    setIsOpen(false);
    if (onChange) {
      onChange(null);
    }
  };

  return (
    <div className={`user-picker ${className}`.trim()} ref={containerRef}>
      <div className="user-picker__input-wrapper">
        <input
          type="text"
          className="user-picker__input"
          placeholder={placeholder + " or enter email address"}
          value={searchQuery}
          onChange={handleInputChange}
          onBlur={handleBlur}
          onFocus={() => {
            if (searchQuery.length >= 2 && users.length > 0) {
              setIsOpen(true);
            }
          }}
        />
        {availability && (
          <div className="user-picker__availability" data-status={availability}>
            {availability === 'checking' ? 'Checking...' : availability === 'free' ? 'Free' : 'Busy'}
          </div>
        )}
        {showRemoveButton && onRemove && (
          <button
            type="button"
            className="user-picker__remove"
            onClick={onRemove}
            title="Remove attendee"
          >
            ×
          </button>
        )}
        {(selectedUser || (searchQuery.trim() && isValidEmail(searchQuery.trim()))) && !showRemoveButton && (
          <button
            type="button"
            className="user-picker__clear"
            onClick={handleClear}
            title="Clear selection"
          >
            ×
          </button>
        )}
        {isLoading && (
          <div className="user-picker__spinner" aria-label="Loading">
            <div className="user-picker__spinner-dot"></div>
          </div>
        )}
      </div>
      {isOpen && users.length > 0 && (
        <div className="user-picker__dropdown">
          {users.map((user) => (
            <div
              key={user.id || user.email}
              className="user-picker__option"
              onClick={() => handleSelectUser(user)}
            >
              <div className="user-picker__option-name">{user.displayName}</div>
              <div className="user-picker__option-email">{user.email}</div>
            </div>
          ))}
        </div>
      )}
      {isOpen && searchQuery.length >= 2 && !isLoading && users.length === 0 && (
        <div className="user-picker__dropdown user-picker__dropdown--empty">
          <div className="user-picker__no-results">No users found</div>
        </div>
      )}
    </div>
  );
}

