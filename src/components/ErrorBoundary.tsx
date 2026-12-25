import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AgriMart ErrorBoundary caught:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas-50 px-6">
        <div className="max-w-lg w-full bg-white border border-border-hairline rounded-xl p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-harvest-50 text-harvest-600 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-charcoal-900 mb-2">Something went wrong</h1>
          <p className="text-sm text-charcoal-500 mb-6 break-words">
            {this.state.message.length > 220
              ? 'A data or rendering error interrupted this view. Please reload to continue.'
              : this.state.message}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-forest-900 text-white text-sm font-medium hover:bg-forest-800 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Reload AgriMart
          </button>
        </div>
      </div>
    );
  }
}
