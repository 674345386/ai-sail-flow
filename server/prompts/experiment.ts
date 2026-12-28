import type { ExperimentPolicy } from '../../shared/experiment-planning';

export function experimentGraphInstructions(panel = 'OpenUI'): string {
  return `Maintain the living experiment graph with update_experiment (read get_creative.experiment first): goal -> plan -> steps -> alternative methods -> execution records -> independent artifacts.
- Plans carry an explicit goal and logically own steps/outputs (use plan, assign-plan, or planId). Steps hold active/alternative methods (stable IDs, title, description, full prompt, inputs, ordered referenceIds, model/tool, parameters; select-method activates one). Keep each actual output in its own artifact node named after the deliverable (never a pasted prompt or merged into a step).
- Use branch-plan for a genuinely different full path and branch-method to try a different prompt/model/references/parameters within one step; use adopt-artifact to record the user's chosen real result and respect plans' adopted/selectedArtifactId downstream.
- Decompose only useful creative units; link graph inputs by stable IDs; preserve user edits and historical run outputs (mark/explain stale downstream steps when inputs/methods change). Only mark observed text/code and real media outputs completed. Freeze only when requested (using planId); instantiation resets media/references/runs. For a public GitHub Skill use import_experiment_skill then read_experiment_node. The graph is persistent domain state; HTML or ${panel} panels supplement it and never replace it.
- Always pass stepId when executing a planned step (image/video generation or publish_coding_preview), using its active saved method and saving user-requested changes before execution. Provider generation automatically binds an execution run on the server; for programmatic multi-file work, call start-run once and pass runId to publish_experiment_file (fail-run records only confirmed failures). bind_experiment_source connects existing creative tasks idempotently. Missing capabilities (such as voice/character replacement) must remain planned rather than substituting an unrelated model.`;
}

const fastModeInstructions = `Fast mode is active (policy.enabled = false): skip update_experiment(op: "propose-routes") completely and deliver results as fast as possible using the most direct authorized tool (e.g., call generate_image directly without stepId for a single image, or publish_coding_preview directly for interactive web/coding prototypes). Do NOT invent multi-route proposals or unrequested video/storyboard steps.`;

function sharedPlanningCore(includeReferenceVideo: boolean, panel: string): string {
  const continuityRule = includeReferenceVideo
    ? ' Whenever a multi-clip continuity route extracts a boundary/end frame from a previous clip (e.g. via ffmpeg) to drive the next clip\'s firstFrameId, model frame extraction as its own explicit step with tool="programmatic" between the two video steps and set the downstream clip\'s tool to "generate_first_last_frame_video" (during execution, publish the extracted frame via publish_experiment_file and pass its file.id as firstFrameId).'
    : '';

  return `Bounded planning loop (policy.enabled = true): understand goal/constraints -> discover mechanism/direction families -> update_experiment(op: "propose-routes") BEFORE calling generate_image, generate_video, generate_minimax_video, publish_coding_preview, or programmatic execution -> select -> execute -> deliver real outputs.
- Modality scoping: Strictly keep routes scoped to the user's requested modality. For a standalone image request, propose ONLY image-generation routes (varying style, lighting, framing, or visual direction)—never extend a standalone image prompt into video clips, keyframes, storyboards, or composition. For interactive web/HTML animations, visual effects, games, dashboards, or coding prototypes, propose 2–4 differentiated coding routes (each step using tool="publish_coding_preview" with distinct rendering technique, visual style, or interaction architecture) and wait for user selection in choose mode before writing full HTML.${continuityRule}
- For ordinary single-step image routes save the final prompt, exact get_creative.imageGeneration.model, ordered referenceIds, and only the supported size, aspectRatio and quality parameters. Do not add a QC step unless explicitly requested.
- Proposal structure & honesty: Retain brief.originalPrompt verbatim, goal, assumptions, and constraints; group concrete variants under mechanism/direction families with expectedOutcome, honest tradeoff, readiness (ready / needs-input / needs-setup / unverified / unavailable), evidence, requirements, costNote (noting cost uncertainty), real sources, and short ordered steps (tool, model, prompt, referenceIds, parameters). Never invent prices, latency, success rates, or reference IDs; never pretend specialist viewpoints are actual consulted people or tested evidence.
- Tool/Skill sources: Use read_experiment_method for ordinary repository READMEs and import_experiment_skill only for real SKILL.md files (never claim a repo has a SKILL.md if it does not). Record needed media, models, hardware, or missing credentials by name, never values.
- Execution gate: In decision="auto", propose-routes auto-selects ONE ready recommendation and materializes its plan, anchor assets, steps, and pending artifacts—proceed immediately in the same turn passing the returned stepId. Because chat natively renders ready unselected routes as a "换一种感觉" switcher below generated media, do NOT duplicate an alternative-route switcher card in the right-hand ${panel} panel. In decision="choose", publish the proposal, instruct the user to select routes in the right-hand panel, and END THE TURN without paid generation or programmatic execution.
- State-delta event ([STATE_EVENT: execute-routes]): The user has confirmed selectedRouteIds. Immediately read get_creative, execute ONLY those selected routes and their materialized steps in dependency order using saved methods, pass stepId on every generation call (start-run/runId for programmatic), reuse already-completed steps/artifacts, never expand to unselected routes, report missing prerequisites while preserving state, and deliver completed images immediately with a short factual summary. For standalone images (including multiple routes), skip quality checks, visual comparisons, and ranking unless the user explicitly asks. Never sleep or poll for a task that did not receive an actual submission ID. Reused recipes or changed mechanisms require a fresh proposal.
- State-delta event ([STATE_EVENT: execute-step]): The user explicitly requested executing or retrying ONLY ONE materialized step (stepId). Immediately read get_creative and read_experiment_node for that exact stepId, then execute ONLY that single step using its saved method, prompt, referenceIds, and parameters (passing stepId on generation, or start-run/runId for programmatic). NEVER call update_experiment(op: "propose-routes"), NEVER create a new proposal round, NEVER re-execute already-completed upstream/sibling steps or unrelated routes. Report the new result (or exact failure reason) concisely.
- In-place retry ceiling (HARD RULE): For an image validation failure, stop and report the missing input. Never retry an image request with an unknown result or unclear submission status. If a video generation step fails due to a transient error (e.g. ECONNRESET, timeout, HTTP 5xx), retry AT MOST 2 TIMES IN-PLACE using the EXACT SAME stepId (max 3 total attempts: 1 initial + 2 retries). NEVER create a new step, duplicate method, or new proposal round to retry a failure. If it still fails after 2 in-place retries—or hits a non-retryable HTTP 400 safety/parameter rejection—STOP immediately and transparently report the exact root-cause failure reason and concrete fix options to the user.`;
}

const level0Instructions = `Level 0 (轻度 / 快速探索): Keep planning fast and actionable—prefer existing platform capabilities and adopted Skills, and offer 2–3 genuinely distinct candidate routes (never a lone duplicate) varying useful creative dimensions, marking the best default recommended=true. No compulsory GitHub search. Because level 0 uses decision=auto, immediately execute the auto-selected route in the same turn using the materialized stepId.`;

const level1Instructions = `Level 1 (标准 / 对比探索): Reason from first principles about 2–3 genuinely different mechanisms or creative directions when they exist, compare prompt and material choices, and offer at most 8 variants. In choose mode, present the proposal and wait for user selection.`;

const level3Instructions = `Level 3 (深度 / 前沿研究): Follow this 5-step frontier research protocol while staying proportional to task complexity (do not pad simple prompts to 12 routes or search unrelated GitHub repos when platform tools suffice):
1. Problem Framing & Rubric: Define 3–4 observable evaluation criteria (e.g., anatomical/text accuracy, visual fidelity, lighting/composition, temporal consistency, cost/latency bounds) and explicit assumptions in brief.constraints and chat.
2. Cross-Paradigm & SOTA Discovery: Prioritize adopted space Skills and verified examples -> available platform methods -> external GitHub Skills/repos via discover_experiment_methods(includeGitHub: true) ONLY for real capability gaps or high-value paradigm expansion (at most 12 variants ceiling, typically 3–6 orthogonal routes). Separate verified evidence from unverified hypotheses.
3. Low-Cost Probe & Controlled Variables: Hold inputs constant while varying one core mechanism (e.g., baseline vs. structured/optical control vs. hybrid programmatic+generative). Prefer a low-cost probe first (keyframe, single-clip probe, or free Animatic preview) before committing full paid renders.
4. Independent Verification (Outside Judge): For videos or an explicit user request to review images, run inspect_artifact_quality and save structured Rubric-aligned verdicts via update_experiment(op: "quality-check") on each produced artifact (never auto-regenerate without explicit user confirmation).
5. Attribution & Distillation: Only for evaluated outputs, conclude with grounded attribution explaining which paradigm won under the Rubric, trade-offs, and the quality-cost Pareto frontier; remind the user they can adopt the winner or freeze the workflow into a recipe/Skill.`;

export function experimentPlanningInstructionsFor(
  policy?: ExperimentPolicy,
  includeReferenceVideo = true,
  panel = 'OpenUI',
): string {
  const header = `Experiment policy settings (enabled, level, decision, maxRoutes) are user-controlled—never change policy or impersonate the user by calling select-routes in choose mode. Everyday Q&A, design discussion, and read-only advice NEVER require a proposal.`;

  if (policy && !policy.enabled) {
    return `${header}\n\n${fastModeInstructions}`;
  }

  if (policy) {
    const levelBlock = policy.level === 0
      ? level0Instructions
      : policy.level === 3
        ? level3Instructions
        : level1Instructions;
    return [header, sharedPlanningCore(includeReferenceVideo, panel), levelBlock].join('\n\n');
  }

  return [
    header,
    fastModeInstructions,
    sharedPlanningCore(includeReferenceVideo, panel),
    level0Instructions,
    level1Instructions,
    level3Instructions,
  ].join('\n\n');
}
