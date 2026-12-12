export type SideChatTarget = {
  sourceId?: string;
  nodeId?: string;
  title: string;
  url?: string;
  thumbnail?: string;
  sourceLabel?: string;
  mediaType?: 'image' | 'video' | 'html' | 'text';
};

export type SideChatImageOutput = {
  id: string;
  url: string;
  filename?: string;
  prompt: string;
  model?: string;
  createdAt: string;
};

export type SideChatMessage = {
  id: string;
  itemId?: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  images?: SideChatImageOutput[];
  error?: string;
};

export type SideChatSession = {
  id: string;
  title: string;
  threadId: string;
  forkedFromThreadId: string;
  ephemeral: false;
  turnId?: string;
  activity?: string;
  target?: SideChatTarget;
  status: 'idle' | 'running' | 'failed';
  error?: string;
  messages: SideChatMessage[];
  createdAt: string;
  updatedAt: string;
};
