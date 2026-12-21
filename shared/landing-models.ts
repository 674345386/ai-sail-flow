import { CURATED_MODELS } from './agent-menu-models';
import { IMAGE_MODELS } from './image-generation-options';
import { MINIMAX_MODELS } from './minimax-video';
import { OMNI_FLASH_12 } from './video-production';

export type LandingModel = {
  id: string;
  label: string;
  icon: 'openai' | 'gemini' | 'claude' | 'minimax';
};
export type LandingModelSnapshot = { models: LandingModel[]; updatedAt: string };

// Use the public picker, not a user's private model list or a provider's internal IDs.
export function landingModels(labels = new Map<string, string>()): LandingModel[] {
  const images = IMAGE_MODELS.map(id => ({
    id, icon: 'openai' as const,
    label: id.replace(/^gpt-image-/, 'GPT Image ').replace(/-([a-z])/g, (_, c: string) => ' ' + c.toUpperCase()),
  }));
  const agents: LandingModel[] = [];
  for (const { id, label, provider, isOrchestrator } of CURATED_MODELS) {
    if (isOrchestrator || (provider !== 'gemini' && provider !== 'claude' && provider !== 'openai')) continue;
    agents.push({ id, label: labels.get(id) || label, icon: provider });
  }
  const videos: LandingModel[] = [
    { id: MINIMAX_MODELS[0], label: 'MiniMax ' + MINIMAX_MODELS[0].split('-')[0].toUpperCase(), icon: 'minimax' },
    { id: OMNI_FLASH_12, label: OMNI_FLASH_12.replace('omni_flash-', 'Gemini Omni Flash '), icon: 'gemini' },
  ];
  return [...images, ...agents.slice(0, 1), ...videos, ...agents.slice(1)];
}
