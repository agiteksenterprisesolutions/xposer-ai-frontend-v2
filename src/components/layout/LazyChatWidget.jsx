// src/components/layout/LazyChatWidget.jsx
//
// The reporting assistant (chat and voice) loads after the page, not with it:
// it carries the animation, markdown and voice code, and most reporters on a
// phone open the form first (XPAI-110). If it can't load, the page carries on
// without it.
import { Component, Suspense, lazy } from "react";

const AIChatWidget = lazy(() => import("./AIChatWidget"));

class QuietBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error) {
    console.error("Reporting assistant failed to load:", error?.message || error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const LazyChatWidget = () => (
  <QuietBoundary>
    <Suspense fallback={null}>
      <AIChatWidget />
    </Suspense>
  </QuietBoundary>
);

export default LazyChatWidget;
