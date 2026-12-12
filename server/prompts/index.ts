import { createHash } from 'node:crypto';
import type { AgentAdaptation } from '../../shared/agent-adaptation';
import { DEFAULT_AGENT_PRESENTATION, type AgentPresentation } from '../../shared/agent-presentation';
import type { ExperimentPolicy } from '../../shared/experiment-planning';
import { videoSkillRoutingIndex } from '../video-skills';
import { coreGuardrailsInstructions, qaCoreInstructions } from './core';
import { experimentGraphInstructions, experimentPlanningInstructionsFor } from './experiment';
import { unifiedCreationInstructions } from './modules/creation';
import { adoptedSkillAssetInstructions, officialEvaluatorInstructions } from './modules/skill-assets';
import { nativeReferenceWorkflowNote, videoAnalysisModuleInstructions } from './modules/video-analysis';
import { videoProductionModuleInstructions } from './modules/video-production';
import { adaptationNotes, buildOpenUiManual, presentationInstructions, type OpenUiManualTier } from './presentation';
import type { AgentInstructionMode } from './router';

export * from './router';

export interface AgentInstructionsOptions {
  policy?: ExperimentPolicy;
  includeReferenceVideo?: boolean;
  videoAnalysisOnly?: boolean;
  includeSkillAssets?: boolean;
}

export interface AgentInstructionProfile {
  developerInstructions: string;
  instructionsVersion: string;
}

const profiles = new Map<string, AgentInstructionProfile>();

export function agentInstructionsFor(
  adaptation: AgentAdaptation,
  presentation: AgentPresentation = DEFAULT_AGENT_PRESENTATION,
  official = false,
  nativeReference = false,
  mode: AgentInstructionMode = 'creative',
  options?: AgentInstructionsOptions,
): AgentInstructionProfile {
  const effectiveMode: AgentInstructionMode = official
    ? 'creative'
    : (nativeReference && mode === 'qa' ? 'workspace' : mode);

  const includeReferenceVideo = effectiveMode === 'creative'
    ? true
    : effectiveMode === 'workspace'
      ? (!!options?.includeReferenceVideo || nativeReference)
      : false;
  const videoAnalysisOnly = includeReferenceVideo ? !!options?.videoAnalysisOnly : false;
  const includeSkillAssets = official || effectiveMode === 'creative' || !!options?.includeSkillAssets;
  const includeVideoSkills = !official && includeReferenceVideo && !videoAnalysisOnly;
  const skillIndex = includeVideoSkills ? videoSkillRoutingIndex() : '';
  const skillHash = skillIndex ? createHash('sha256').update(skillIndex).digest('hex').slice(0, 8) : '';
  const policyKey = options?.policy
    ? (options.policy.enabled ? `${options.policy.level}:${options.policy.decision}` : 'fast')
    : 'all';

  const openUiTier: OpenUiManualTier = presentation === 'html'
    ? 'none'
    : presentation === 'openui'
      ? 'full'
      : effectiveMode === 'workspace'
        ? 'compact'
        : 'full';

  const key = [
    effectiveMode,
    adaptation,
    presentation,
    official,
    nativeReference,
    policyKey,
    includeReferenceVideo,
    videoAnalysisOnly,
    includeSkillAssets,
    openUiTier,
    skillHash,
  ].join(':');

  const cached = profiles.get(key);
  if (cached) return cached;

  const parts: string[] = [];

  if (effectiveMode === 'qa') {
    parts.push(qaCoreInstructions);
  } else if (effectiveMode === 'workspace') {
    parts.push(coreGuardrailsInstructions, unifiedCreationInstructions);
    if (includeReferenceVideo) {
      parts.push(videoAnalysisModuleInstructions);
      if (nativeReference) parts.push(nativeReferenceWorkflowNote);
      if (!videoAnalysisOnly) {
        parts.push(videoProductionModuleInstructions);
        if (skillIndex) parts.push(skillIndex);
      }
    }
    if (!videoAnalysisOnly) {
      parts.push(
        experimentGraphInstructions(),
        experimentPlanningInstructionsFor(options?.policy, includeReferenceVideo),
      );
    }
    if (includeSkillAssets) parts.push(adoptedSkillAssetInstructions);
  } else {
    parts.push(
      coreGuardrailsInstructions,
      unifiedCreationInstructions,
      videoAnalysisModuleInstructions,
      videoProductionModuleInstructions,
    );
    if (!official) {
      if (skillIndex) parts.push(skillIndex);
      parts.push(
        experimentGraphInstructions(),
        experimentPlanningInstructionsFor(options?.policy, true),
      );
    } else {
      parts.push(experimentGraphInstructions());
    }
    parts.push(adoptedSkillAssetInstructions);
    if (official) parts.push(officialEvaluatorInstructions);
    if (nativeReference) parts.push(nativeReferenceWorkflowNote);
  }

  parts.push(...adaptationNotes(adaptation, effectiveMode));

  const openUiManual = buildOpenUiManual(presentation, openUiTier);
  if (openUiManual) parts.push(openUiManual);

  parts.push(presentationInstructions[presentation]);

  if (includeReferenceVideo) {
    parts.push('A saved reference scene table is already rendered by the workspace. For that artifact, give a short chat summary and point to the saved table in every presentation mode.');
  }

  const developerInstructions = parts.join('\n\n');
  const instructionsVersion = createHash('sha256').update(developerInstructions).digest('hex').slice(0, 16);
  const profile = { developerInstructions, instructionsVersion };
  profiles.set(key, profile);
  return profile;
}
