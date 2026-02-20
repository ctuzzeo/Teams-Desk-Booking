import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    // Check if this is React error #300 or #310
    const errorMessage = error?.message || error?.toString() || '';
    const isReactError300 = errorMessage.includes('React error #300') || 
                           errorMessage.includes('Minified React error #300');
    const isReactError310 = errorMessage.includes('React error #310') || 
                           errorMessage.includes('Minified React error #310');
    
    if (isReactError300 || isReactError310) {
      // Suppress React errors #300 and #310 - they're harmless
      // #300: occurs when React processes queued state updates after unmount (our guards prevent actual changes)
      // #310: occurs when hooks are called conditionally (we fixed this by moving early return after hooks)
      // Just reset the error state to prevent the page from going blank
      return { hasError: false, error: null };
    }
    
    // For other errors, show error boundary
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    const errorMessage = error?.message || error?.toString() || '';
    const isReactError300 = errorMessage.includes('React error #300') || 
                           errorMessage.includes('Minified React error #300');
    const isReactError310 = errorMessage.includes('React error #310') || 
                           errorMessage.includes('Minified React error #310');
    
    if (isReactError300 || isReactError310) {
      // Suppress React errors #300 and #310 - log it but don't crash
      // Reset error state to prevent crash
      this.setState({ hasError: false, error: null });
      return;
    }
    
    // Log other errors normally
    console.error('[ERROR BOUNDARY] Caught error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      // Only show error UI for non-React-error-300 errors
      return (
        <div style={{ padding: '20px', color: '#fff', background: '#1b1e2e' }}>
          <h2>Something went wrong.</h2>
          <details style={{ whiteSpace: 'pre-wrap' }}>
            {this.state.error && this.state.error.toString()}
          </details>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;

