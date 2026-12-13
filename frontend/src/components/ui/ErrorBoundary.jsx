import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import Button from './Button';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected interface error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface border border-line rounded-card p-6 space-y-4 shadow-lg">
            <div className="flex items-center gap-2.5 text-danger">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
              <h2 className="font-display font-semibold text-base text-ink">
                Interface Error
              </h2>
            </div>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {this.state.errorMessage}
            </p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                if (this.props.onReset) this.props.onReset();
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Recover View</span>
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
