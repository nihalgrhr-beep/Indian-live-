import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{children: React.ReactNode}, State> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, errorMessage: ''};
  }

  static getDerivedStateFromError(error: Error): State {
    return {hasError: true, errorMessage: error.message || 'Unexpected application error'};
  }

  componentDidCatch(error: Error): void {
    console.error('StarLive ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f7f7f9] dark:bg-[#0b0c10] text-slate-900 dark:text-slate-100 p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#14161e] border border-slate-200 dark:border-white/10 p-6 text-center space-y-4">
            <h2 className="text-xl font-semibold">Something went wrong</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 break-words">
              {this.state.errorMessage.slice(0, 220)}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium transition-colors"
            >
              Reload StarLive
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
