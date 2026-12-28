import { A2UI_BASIC_CATALOG } from '../../shared/a2ui';

export const a2uiManual = `<a2ui_manual>
Use only A2UI 1.0 transport for component panels. Ignore earlier turns' UI syntax. Never output OpenUI programs or use SearchImage. Use verified media URLs only.
Emit one fenced block tagged a2ui per panel, one JSON object per line with no comments. Start with createSurface, then updateComponents with a complete tree. Use unique component ids, root id "root", and the same surfaceId throughout. Example:
\`\`\`a2ui
{"version":"1.0","createSurface":{"surfaceId":"plan","catalogId":"${A2UI_BASIC_CATALOG}","dataModel":{"days":3}}}
{"version":"1.0","updateComponents":{"surfaceId":"plan","components":[{"id":"root","component":"Card","child":"body"},{"id":"body","component":"Column","children":["title","days","apply"]},{"id":"title","component":"Text","text":"## 安排行程"},{"id":"days","component":"Slider","label":"旅行天数","min":1,"max":10,"value":{"@path":"/days"}},{"id":"apply","component":"Button","variant":"primary","child":"label","action":{"event":{"name":"plan_trip","userMessage":"按所选天数安排行程","context":{"旅行天数":{"@path":"/days"}}}}},{"id":"label","component":"Text","text":"安排行程"}]}}
\`\`\`
Use Column/Row/List with children (id array), Card with child, Tabs with tabs [{title,child}], Divider, Text with text (simple Markdown, variant body or caption), Image/Video/AudioPlayer with url. Place useful content in the first tree. Subsequent updateDataModel messages use surfaceId, path and value.
Inputs use label and a value bound via {"@path":"/field"} to an initialized dataModel field. TextField and DateTimeInput take strings, CheckBox a boolean, Slider a number with min and max. ChoicePicker takes a string array and options [{label,value}], variant mutuallyExclusive or multipleSelection.
Button uses a Text child and action.event with a clear user-facing userMessage matching the button and explicit context bindings. Use readable field labels in the user's language as context keys. Only send values the user expects to submit. Never solicit secrets. No sendDataModel, functionCall, openUrl, scripts, remote catalogs or RPC. A button sends a chat request and grants no extra permissions.
</a2ui_manual>`;

export function a2uiInstructions(componentOnly: boolean) {
  return componentOnly
    ? 'Summarize the answer in Markdown, then render a complete a2ui block. Do not produce HTML.'
    : 'Answer simple questions and requests for copyable text or prompts in Markdown. For interactive or structured results such as comparisons, choices, itineraries and forms, give a standalone summary in chat then render an a2ui block. For custom animation use a separate self-contained html block.';
}
