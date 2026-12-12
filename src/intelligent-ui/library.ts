import { createLibrary, createParser } from "@openuidev/react-lang";
import { actions } from "./actions";
import { functions } from "./functions";
import { Chart } from "./components/chart";
import { Carousel, Celebration, Code, Flashcard, MathBlock, Popover, Quote, YouTube } from "./components/extra";
import {
  Button,
  Checkbox,
  DatePicker,
  IconButton,
  Input,
  Pressable,
  RadioGroup,
  SegmentedControl,
  Select,
  Slider,
  TextArea,
  Timer,
} from "./components/controls";
import { HtmlView } from "./components/html-view";
import { Box, Card, Col, Divider, Form, Grid, Row, Spacer } from "./components/layout";
import { MapMarker, MapView } from "./components/map/map";
import { Icon, Image, SearchImage, Video } from "./components/media";
import { Pronunciation } from "./components/pronunciation";
import { svgComponents } from "./components/svg";
import { Table } from "./components/table";
import { Badge, Caption, Label, Link, List, ListItem, Markdown, Text, Title } from "./components/text";

/**
 * Primitives the model arranges itself, plus a few widgets for what a model
 * cannot draw (a street map, a sandboxed HTML page). Layout is never fixed here.
 * Generic @functions let a page compute with its own state, so an answer can be
 * a working tool rather than a form sent back to the assistant.
 */
export const baseComponents = [
    Col, Row, Box, Grid, Card, Carousel, Popover, Divider, Spacer,
    Title, Text, Caption, Label, Badge, Link, List, ListItem, Markdown, Quote, Code, MathBlock,
    Button, IconButton, Pressable, Input, TextArea, Select, SegmentedControl, Slider, Checkbox, RadioGroup, DatePicker, Timer, Form,
    SearchImage, Image, Video, Pronunciation, Icon, Table, Chart, MapView, MapMarker, YouTube,
    Flashcard, Celebration,
    ...svgComponents, HtmlView,
];

export const baseComponentGroups = [
    {
      name: "Layout",
      components: ["Col", "Row", "Box", "Grid", "Card", "Carousel", "Popover", "Divider", "Spacer"],
      notes: [
        '- gap and padding count 4px steps. Length is px or a CSS length like "50%". Radius is "sm", "md", "lg", "xl", "full" or px.',
        '- Color is "ink", "muted", "faint", "surface", "info", "success", "warning", "danger", "purple", "pink", "chart1" to "chart6", or a CSS color. As a background, status colors are soft tints.',
      ],
    },
    { name: "Text", components: ["Title", "Text", "Caption", "Label", "Badge", "Link", "List", "ListItem", "Markdown", "Quote", "Code", "Math"] },
    {
      name: "Inputs",
      components: ["Button", "IconButton", "Pressable", "Input", "TextArea", "Select", "SegmentedControl", "Slider", "Checkbox", "RadioGroup", "DatePicker", "Timer", "Form"],
      notes: [
        "- An input's first argument is its value, usually a $variable that other statements read.",
        '- Every input either changes something shown on the page, or sits in a Form whose submit Button sends a short first-person @ToAssistant ("Help me choose a bike"); the form values go with it. No dead inputs.',
      ],
    },
    { name: "Media and data", components: ["SearchImage", "Image", "Video", "Pronunciation", "Icon", "Table", "Chart", "Map", "MapMarker", "YouTube"] },
    { name: "Play", components: ["Flashcard", "Celebration"] },
    { name: "Drawing", components: ["Svg", "G", "Circle", "Ellipse", "Rect", "Line", "Path", "Polyline", "Polygon", "SvgText", "HtmlView"] },
];

export const library = createLibrary({
  root: "Col",
  components: baseComponents,
  functions,
  actions,
  componentGroups: baseComponentGroups,
});

// The component-only presentation does not advertise the HTML escape hatch.
export const componentOnlyLibrary = createLibrary({
  root: "Col",
  components: baseComponents.filter(component => component !== HtmlView),
  functions,
  actions,
  componentGroups: baseComponentGroups.map(group => ({ ...group, components: group.components.filter(name => name !== 'HtmlView') })),
});

const COMPACT_CREATIVE_COMPONENT_NAMES = new Set([
  "Col", "Row", "Box", "Grid", "Card", "Divider", "Spacer",
  "Title", "Text", "Caption", "Label", "Badge", "Link", "List", "ListItem", "Markdown", "Quote", "Code",
  "Button", "Image", "Video", "Icon", "Table",
]);

// Lightweight subset for creative modal auto-presentations (image/coding/video) when full interactive widgets aren't needed.
export const compactCreativeLibrary = createLibrary({
  root: "Col",
  components: baseComponents.filter(component => COMPACT_CREATIVE_COMPONENT_NAMES.has(component.name)),
  functions: [],
  actions,
  componentGroups: baseComponentGroups
    .map(group => ({ ...group, components: group.components.filter(name => COMPACT_CREATIVE_COMPONENT_NAMES.has(name)) }))
    .filter(group => group.components.length > 0),
});

// The OpenUI lexer accepts localized object keys as strings, but drops their
// non-ASCII characters in bare identifiers. Keep strings and comments intact,
// including unfinished strings in a streaming response.
const sourceTokens = /"(?:\\[\s\S]|[^"\\])*"?|'(?:\\[\s\S]|[^'\\])*'?|(?:\/\/|#)[^\n]*|([_\p{ID_Start}]\p{ID_Continue}*)|\S/gu;

export function quoteOpenUIObjectKeys(source: string): string {
  let afterSeparator = false;
  let pendingKey: RegExpExecArray | undefined;
  let copied = 0;
  let result = '';
  for (const token of source.matchAll(sourceTokens)) {
    const [text, identifier] = token;
    if (text.startsWith('//') || text.startsWith('#')) continue;
    if (text === ':' && pendingKey) {
      result += source.slice(copied, pendingKey.index) + '"' + pendingKey[0] + '"';
      copied = pendingKey.index + pendingKey[0].length;
    }
    pendingKey = afterSeparator && identifier && /\W/u.test(identifier) ? token : undefined;
    afterSeparator = text === '{' || text === ',';
  }
  return result + source.slice(copied);
}

const parser = createParser(library.toJSONSchema());
export function parseIntelligentUIProgram(source: string) {
  return parser.parse(quoteOpenUIObjectKeys(source));
}

export function isValidIntelligentUIProgram(source: string) {
  try {
    const parsed = parseIntelligentUIProgram(source);
    return Boolean(parsed.root && !parsed.meta.incomplete && parsed.meta.errors.length === 0);
  } catch { return false; }
}

// The CLI (npm run prompt) picks up these exports by name.
export { dashboardPromptOptions, promptOptions } from "./prompt-options";
