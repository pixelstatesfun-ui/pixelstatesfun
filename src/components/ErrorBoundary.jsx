/*
 * Error boundary to isolate render failures and prevent Preact DOM orphaning/duplication.
 */

import { Component } from 'preact';
import { t } from 'ttag';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
    this.handleRetry = this.handleRetry.bind(this);
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message ? String(error.message) : '',
    };
  }

  // eslint-disable-next-line class-methods-use-this
  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error('UI render error caught by ErrorBoundary:', error, info);
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  handleRetry() {
    this.setState({ hasError: false, errorMessage: '' });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="faction-error-boundary" role="alert">
          <strong>{t`Something went wrong while rendering this panel.`}</strong>
          {this.state.errorMessage && (
            <p className="faction-error-boundary-detail">{this.state.errorMessage}</p>
          )}
          <button
            type="button"
            className="faction-btn primary sm"
            onClick={this.handleRetry}
          >
            {t`Retry`}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
