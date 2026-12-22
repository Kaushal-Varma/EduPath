import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    this.setState({ info });
    console.error('EduPath RootErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            background: '#05070B',
            color: '#F8FAFC',
            padding: '40px',
            fontFamily: 'system-ui, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '720px',
              margin: '0 auto',
              border: '1px solid rgba(248, 113, 113, 0.4)',
              borderRadius: '16px',
              background: '#0F131A',
              padding: '24px',
            }}
          >
            <h1 style={{ color: '#F87171', fontSize: '20px', margin: '0 0 10px' }}>
              EduPath Runtime Error Caught
            </h1>
            <p style={{ color: '#CBD5E1', fontSize: '14px', margin: '0 0 14px' }}>
              {this.state.error ? String(this.state.error.message || this.state.error) : 'Unknown error'}
            </p>
            <pre
              style={{
                background: '#05070B',
                padding: '12px',
                borderRadius: '8px',
                overflowX: 'auto',
                fontSize: '12px',
                color: '#94A3B8',
                whiteSpace: 'pre-wrap',
              }}
            >
              {this.state.error?.stack || ''}
              {this.state.info?.componentStack || ''}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                marginTop: '16px',
                background: '#FFFFFF',
                color: '#05070B',
                border: 'none',
                borderRadius: '999px',
                padding: '8px 18px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
