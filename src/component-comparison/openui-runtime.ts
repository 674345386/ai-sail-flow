import type { IntelligentUIEngine } from '../../shared/agent-presentation';
import { library } from '../intelligent-ui/library';
import { assistantRuntimeLibrary } from './assistant-kit';
import { shadcnRuntimeLibrary } from './shadcn-kit';

// One renderer selection for full-page previews, live replies and saved panels.
const libraries = { openui: library, shadcn: shadcnRuntimeLibrary, 'assistant-ui': assistantRuntimeLibrary };

export function openUIRuntime(scheme: Exclude<IntelligentUIEngine, 'a2ui'>) {
  return libraries[scheme];
}
