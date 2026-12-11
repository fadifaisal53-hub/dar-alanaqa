import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * A crash in any screen used to blank the whole app. Now the app shows what
 * failed and a way back, so the shop keeps working.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="app-bg grid min-h-dvh place-items-center p-6 text-center">
        <div className="w-full max-w-sm space-y-3">
          <p className="font-display text-2xl">حدث خطأ غير متوقع</p>
          <p className="text-[0.72rem] leading-relaxed break-words text-bad" dir="ltr">
            {error.message}
          </p>
          <div className="flex gap-2">
            <button className="btn btn-gold flex-1" onClick={() => this.setState({ error: null })}>
              رجوع
            </button>
            <button
              className="btn btn-soft flex-1"
              onClick={() => window.location.reload()}
            >
              إعادة التحميل
            </button>
          </div>
        </div>
      </div>
    );
  }
}
