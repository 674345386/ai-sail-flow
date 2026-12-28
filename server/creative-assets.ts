import fs from 'node:fs';
import path from 'node:path';
import type { Project } from '../shared/domain';
import type { AgentState } from '../shared/intelligent-ui';
import type { AgentMessageImage } from '../shared/agent-message';
import { referenceSceneImages } from '../shared/agent-video-analysis';
import { workspaceUploadPath } from './workspace-storage';

export function availableImageFile(filename?: string): filename is string {
  if (!filename || !/^[\w.-]+$/.test(filename) || filename === '.' || filename === '..') return false;
  const stat = fs.lstatSync(workspaceUploadPath(filename), { throwIfNoEntry: false });
  return !!stat?.isFile() && stat.size > 0;
}

// Resolve against this session only. Reading the session again here would recurse during graph sync.
export function creativeImageReferences(project: Project | undefined, state: Pick<AgentState, 'messages' | 'experiment'>): AgentMessageImage[] {
  // Publishing already validates the file's actual media type. Its origin
  // (upload, extracted frame, screenshot, or code output) does not limit use.
  const publishedImages: AgentMessageImage[] = (state.experiment?.files || [])
    .filter(file => file.mediaType === 'image' && file.status === 'completed' && path.basename(file.filename) === file.filename && /\.(png|jpe?g|webp)$/i.test(file.filename))
    .map(file => ({ id: file.id, name: file.title, url: file.url, filename: file.filename,
      mime: /\.jpe?g$/i.test(file.filename) ? 'image/jpeg' : /\.webp$/i.test(file.filename) ? 'image/webp' : 'image/png' }));
  const retainedImages: AgentMessageImage[] = (project?.generatedVideos || []).flatMap(video => video.referenceMedia || [])
    .filter(image => path.basename(image.filename) === image.filename && /\.(png|jpe?g|webp)$/i.test(image.filename))
    .map(image => ({ id: image.id, name: image.name, url: image.url, filename: image.filename,
      mime: image.mime || (/\.jpe?g$/i.test(image.filename) ? 'image/jpeg' : /\.webp$/i.test(image.filename) ? 'image/webp' : 'image/png') }));
  const images = [...retainedImages, ...state.messages.flatMap(message => message.images || []), ...publishedImages, ...referenceSceneImages(project?.referenceSceneTable)];
  return [...new Map(images.map(image => [image.id, image])).values()].filter(image => availableImageFile(image.filename));
}
