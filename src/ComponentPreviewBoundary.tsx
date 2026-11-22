import { Component, type ReactNode } from 'react';

export default class ComponentPreviewBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(error: Error) { return { error: error.message }; }
  render() {
    return this.state.error
      ? <div className="lab-preview-error"><strong>这个示例未能渲染</strong><p>{this.state.error}</p><p>可以切换其他示例，或刷新后重试。</p></div>
      : this.props.children;
  }
}
