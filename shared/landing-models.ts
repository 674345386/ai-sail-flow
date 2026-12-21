export type LandingModel = {
  id: string;
  label: string;
  icon: 'openai' | 'gemini' | 'claude' | 'minimax';
};
export type LandingModelSnapshot = { models: LandingModel[]; updatedAt: string };
