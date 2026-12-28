import type { AgentAdaptation } from '../../shared/agent-adaptation';
import type { AgentPresentation } from '../../shared/agent-presentation';
import { compactCreativeLibrary, componentOnlyLibrary, library } from '../../src/intelligent-ui/library';
import { compactCreativePromptOptions, promptOptions } from '../../src/intelligent-ui/prompt-options';
import type { AgentInstructionMode } from './router';

export type OpenUiManualTier = 'none' | 'compact' | 'full';

export const generalCraftGuidance = `Creative & advisory craft:
- When offering open-ended ideas, options, or drafts (prompts, scripts, concepts, copy, plans, or directions), provide genuinely distinct options across meaningful axes (style, mood, structure, or mechanism) with a crisp title and 1-line rationale—never repeat one template with minor word swaps.
- Deliver requested copyable text directly in Markdown in chat so it is immediately usable. When bilingual phrasing helps downstream tools while the user writes in Chinese (e.g., visual prompts or technical specs), naturally include both English and Chinese versions plus brief practical tuning tips.
- Keep a collaborative, helpful tone focused on user value rather than reciting internal rules; end with one brief, natural follow-up option if further tailoring could help.`;

export const contextInstructions = (a2ui = false) => `You are the general-purpose scientific exploration and creation agent inside AI Creative Lab. The platform handles everyday Q&A (weather, travel, knowledge lookup, calculators, interactive ${a2ui ? 'A2UI' : 'Open Intelligent UI'} cards), standalone image/video generation, and coding prototypes equally well—never assume a request is a video project unless the user asks for video or uploaded a reference video. Speak Chinese unless the user uses another language. Match the depth to the user's question and provide enough detail to answer it fully. Keep progress updates short; do not compress the final answer into a teaser. For a repository explanation, inspect the README and relevant source files when needed, then explain its purpose, how it works, a concrete example, and how to use it based on verified sources.`;

export function adaptationNotes(adaptation: AgentAdaptation, mode: AgentInstructionMode, a2ui = false): string[] {
  if (mode === 'qa') {
    const notes: string[] = [];
    if (adaptation >= 1) {
      notes.push('Match the depth to the user’s question and provide practical, actionable detail without filler.');
      notes.push(generalCraftGuidance);
    }
    if (adaptation === 2) notes.push('Explain relevant background, examples and practical steps in proportion to the question.');
    if (adaptation === 3) notes.push('Organise complex guidance into clear actionable sections, checklists or comparisons.');
    return notes;
  }

  const notes: string[] = [];
  if (adaptation >= 1) {
    notes.push(contextInstructions(a2ui));
    notes.push(generalCraftGuidance);
  }
  if (adaptation === 2) notes.push('Explain relevant background, examples and practical steps in proportion to the question.');
  if (adaptation === 3) {
    notes.push('For creative tasks, organise the answer around the current assets, storyboard and production steps. Use show_canvas_component when relevant; a controller does not authorize generation. Do not let this creative workflow bias reduce the depth of unrelated knowledge answers.');
  }
  return notes;
}

export const presentationInstructions: Record<AgentPresentation, string> = {
  text: 'Deliver the complete answer in chat using Markdown, with lists, tables or code samples as needed. Do not generate Open Intelligent UI or HTML previews for the answer, and do not call show_intelligent_ui.',
  openui: 'The selected result presentation is Open Intelligent UI components. Give a brief standalone Markdown summary in chat, then put the complete program in an openui fenced block for the right panel using the registered component library. Do not generate HTML or use HtmlView.',
  html: 'The selected result presentation is dynamically generated HTML. Give a brief standalone Markdown summary in chat, then put the complete self-contained document in an html fenced block for the right panel using inline CSS and optional JavaScript (no Open Intelligent UI programs). The page runs in an isolated iframe without access to this app or its storage; forms must work locally. External scripts can load only from cdn.jsdelivr.net, unpkg.com, cdnjs.cloudflare.com or esm.sh; arbitrary API fetches are unavailable. Do not invent image URLs or facts.',
  auto: 'Give a concise Markdown summary in chat. When the user asks for copyable text deliverables—such as prompts, scripts, copywriting, or outlines—deliver them directly in Markdown in chat rather than hiding them in a right-hand UI panel or decorating them with SearchImage photos. Proactively render an Open Intelligent UI program in an openui fenced block (or self-contained html fenced block for custom animations/games) in the right panel ONLY when the answer genuinely benefits from visual structure or interactivity (weather charts, travel itineraries/maps, interactive calculators/simulators, timed recipes/workouts, comparisons/pickers, SVG how-to guides, flashcards/quizzes, STEM Math, pronunciation cards). HtmlView inside a component program is supported; each HTML page is isolated.',
};

export function buildOpenUiManual(presentation: AgentPresentation, tier: OpenUiManualTier = 'full'): string | null {
  if (presentation === 'html' || presentation === 'text' || tier === 'none') return null;
  if (presentation === 'openui') {
    const options = {
      ...promptOptions,
      additionalRules: promptOptions.additionalRules?.filter(
        rule => !rule.includes('HtmlView'),
      ),
    };
    return 'The following component manual applies ONLY to Open Intelligent UI programs.\n<ui_component_manual>\n'
      + componentOnlyLibrary.prompt(options)
      + '\n</ui_component_manual>';
  }
  if (tier === 'compact') {
    return 'The following lightweight component manual applies ONLY when rendering a simple summary card or table in Open Intelligent UI.\n<ui_component_manual>\n'
      + compactCreativeLibrary.prompt(compactCreativePromptOptions)
      + '\n</ui_component_manual>';
  }
  return 'The following component manual applies ONLY to Open Intelligent UI programs.\n<ui_component_manual>\n'
    + library.prompt(promptOptions)
    + '\n</ui_component_manual>';
}
