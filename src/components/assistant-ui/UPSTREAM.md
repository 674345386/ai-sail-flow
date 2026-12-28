# assistant-ui Elements

Source checked 2026-12-28. [assistant-ui](https://github.com/assistant-ui/assistant-ui) is distributed under the [MIT license](./LICENSE).

The application uses the React vocabulary from `@assistant-ui/generative-ui@0.0.20` with the existing OpenUI state and action handlers. The local files come from the [official Elements registry](https://www.assistant-ui.com/elements).

- [Approval card](https://r.assistant-ui.com/elements-approval-card.json) and [receipt focus](https://r.assistant-ui.com/elements-receipt-focus.json)
- [Job progress](https://r.assistant-ui.com/elements-job-progress.json) and [range utilities](https://r.assistant-ui.com/elements-range.json)
- [Surface tokens](https://r.assistant-ui.com/elements-surfaces.json) used by these two cards
- [Generative Markdown](https://r.assistant-ui.com/elements-generative-markdown.json) and [Generative UI styles](https://r.assistant-ui.com/generative-ui-style.json)

The styles are scoped to the assistant-ui panel. Unused registry tokens and styles are omitted. The progress demo has localized status text. Markdown uses the workspace link policy and leaves image rendering to the existing media controls. Simulated approvals and progress are limited to the component lab.
