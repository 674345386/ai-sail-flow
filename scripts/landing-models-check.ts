// Run with node --import tsx scripts/landing-models-check.ts. All future releases below are fixtures.
import assert from 'node:assert/strict';
import { selectLandingModels } from '../server/landing-models';
import type { LandingModel } from '../shared/landing-models';

const old: LandingModel[] = [
  { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', icon: 'openai' },
  { id: 'gemini-4-hydrogen', label: 'Gemini Hydrogen', icon: 'gemini' },
  { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', icon: 'openai' },
  { id: 'h3-video', label: 'MiniMax H3', icon: 'minimax' },
];
const openai = [
  '## Featured models',
  '- [GPT-6.2 Sol](/api/docs/models/gpt-6.2-sol.md)',
  '- [GPT-6.3 Astra](/api/docs/models/gpt-6.3-astra.md): Our flagship',
  '## Browse our full catalog of models',
  '- [GPT-Image-2.6 Flare](/api/docs/models/gpt-image-2.6-flare.md): Fast',
  '- [GPT-Image-2.6 Sunburst](/api/docs/models/gpt-image-2.6-sunburst.md): Detailed visual work',
].join('\n');
const google = 'Gemini Helium\n\n*   *Model ID* `gemini-helium`\n*   *Default general-purpose* **[`gemini-helium`](/docs/models/gemini-helium)**';
const video = '### Video\n| [MiniMax-H3](https://platform.minimax.io/docs/video) |\n### Image\n| [MiniMax-H4](https://platform.minimax.io/docs/image) |';
const releases = '> [card] [MiniMax M4](https://www.minimax.io/blog/m4)\n> [card] [MiniMax H4 Image](https://www.minimax.io/blog/h4-image)\nMiniMax H4';
const current = selectLandingModels({ openai, google, video, releases }, old);
assert.deepEqual(current.map(m => m.label), ['GPT-6.3 Astra', 'Gemini Helium', 'GPT-Image-2.6 Sunburst']);
assert.deepEqual(selectLandingModels({}, [...old, ...current, ...current]), current);
assert.deepEqual(selectLandingModels({ google: 'unrecognized', openai: '' }, current), current);

const next = selectLandingModels({
  openai: openai.replaceAll('6.2', '6.9').replaceAll('6.3', '6.10'),
  google: google.replaceAll('Helium', 'Example').replaceAll('helium', 'example'),
  video: video.replace('H3', 'H4'),
}, current);
assert.deepEqual(next.map(m => m.id), ['gpt-6.10-astra', 'gemini-example', 'h4-video', 'gpt-image-2.6-sunburst']);
const card = '> [card] [MiniMax H4](https://www.minimax.cn/blog/minimax-h4)';
assert.deepEqual(selectLandingModels({ releasesCN: card }, current)[2], next[2]);
assert.deepEqual(selectLandingModels({ releasesCN: card, video }, next), next);
console.log('Landing models OK: legacy cache, duplicate entries, partial failure, new versions and MiniMax H4 gate');
