import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  public componentDidCatch(error: Error) {
    console.error('[Sonora ErrorBoundary]', error);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#141416] text-[#f5f5f7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#1b1b1f] border border-[#32323a] rounded-2xl p-6 space-y-4 text-center shadow-2xl">
            <h1 className="text-xl font-semibold">Something went wrong</h1>
            <p className="text-xs text-[#b4b4bd] font-mono break-words">{this.state.message}</p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 rounded-full border border-[#32323a] text-xs font-medium hover:bg-[#232328]"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2 rounded-full bg-[#5254c4] hover:bg-[#4648b3] text-white text-xs font-semibold"
              >
                Reload Sonora
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
