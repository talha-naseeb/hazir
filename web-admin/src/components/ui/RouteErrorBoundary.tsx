import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { Card } from './Card';
import { StateNotice } from './StateNotice';

interface RouteErrorBoundaryProps {
  resetKey: string;
  isArabic: boolean;
  children: React.ReactNode;
}

interface RouteErrorBoundaryState {
  error: Error | null;
}

export class RouteErrorBoundary extends React.Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  state: RouteErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    // Keep console telemetry intact for debugging route load failures.
    console.error('[RouteErrorBoundary]', error);
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    const { error } = this.state;
    const { isArabic, children } = this.props;

    if (!error) {
      return children;
    }

    return (
      <Card padding="lg" className="my-4">
        <StateNotice
          tone="error"
          title={
            isArabic
              ? 'تعذر تحميل هذه الصفحة'
              : 'Something went wrong loading this view'
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => this.setState({ error: null })}
              >
                {isArabic ? 'المحاولة مرة أخرى' : 'Try again'}
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => window.location.reload()}
                className="gap-1.5"
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>{isArabic ? 'إعادة تحميل الصفحة' : 'Reload page'}</span>
              </Button>
            </div>
          }
        >
          {error.message ||
            (isArabic
              ? 'حدث خطأ غير متوقع أثناء عرض الواجهة.'
              : 'An unexpected error occurred while rendering this route.')}
        </StateNotice>
      </Card>
    );
  }
}
