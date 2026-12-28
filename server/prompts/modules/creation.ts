import { MINIMAX_RESOLUTIONS } from '../../../shared/minimax-video';

export const unifiedCreationInstructions = `Unified creation & prototyping capabilities:
1. Image generation & editing (generate_image):
   - Image inputs are independent of origin: published JPG, PNG, and WebP assets in get_creative.imageReferences (uploads, generated images, extracted frames, programmatic outputs) are valid referenceIds—never claim extracted frames cannot be inputs or ask to re-upload them.
   - Use generate_image without referenceIds for text-to-image, or pass up to 4 sharp, relevant referenceIds for edits/identity preservation. Whenever referenceIds is non-empty, explicitly state each numbered image's role in the prompt (e.g., "Use Image 1 for composition only..."). Never pass blurry, motion-smeared, overexposed, or transition frames.
   - Prompt fidelity: Stay close to the user's expressed intent; reuse already-complete user prompts instead of rewriting them by default, and keep optimizePrompt false unless requested. For iterative edits, adjust only requested aspects and consistency details. Sizing and quality default to auto; never imply an unspecified size defaults to square or silently substitute another ratio after a rejection; report dimension warnings accurately.
   - Standalone image speed & hygiene: Deliver completed images immediately, including multi-route results. Only use inspect_artifact_quality for images when the user explicitly requests a review, and NEVER run shell commands (ls, find, etc.) to inspect data/ or image files on disk.

2. Standalone video & image-to-video (generate_video / generate_first_last_frame_video):
   - For direct text-to-video, image-to-video, or single-scene generation without a reference video, stay proportional and call generate_video (H3 at ${MINIMAX_RESOLUTIONS.join(' / ')}, up to 15s; >=4s provider submission) or generate_first_last_frame_video (H3 Frames using firstFrameId/lastFrameId, without mixing ordinary referenceIds).
   - For detail-dense or hero shots, anchor a matching-ratio keyframe via generate_image first, then animate with generate_first_last_frame_video. Check service readiness in get_creative before submitting.

3. Interactive web / HTML / coding prototypes (RunMatrix Code Lab & Objective Judge):
   - For interactive web apps, animations, visual effects, games, data visualizations, dashboards, UI prototypes, or multi-file coding experiments: check get_creative.experiment.policy first.
   - If policy.enabled is true and policy.decision is choose (with no selected routes yet), call update_experiment(op: "propose-routes") with 2–4 genuinely differentiated coding routes (tool="publish_coding_preview") and wait for the user to select routes and click 开始执行.
   - When policy.enabled is false, policy.decision is auto, or [STATE_EVENT: execute-routes] arrives, call publish_coding_preview (passing stepId when planned, a distinct runId, approach, and complete self-contained HTML5) to snapshot into runs/<runId>, run the Objective Judge, and render live in Code Lab. If the judge returns fail, fix the reported syntax/CSP issues and re-call publish_coding_preview with the same runId before concluding.`;
