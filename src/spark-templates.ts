import type { LibraryMedia } from '../shared/media-library';
import type { SparkItem, SparkRemixTier } from './spark-gallery-data';

export type GalleryItem = Omit<SparkItem, 'category' | 'featured' | 'promptLead' | 'promptSlot' | 'promptText' | 'avatarInitial'> & {
  media?: LibraryMedia;
  avatarInitial?: string;
};

export function templateAspect(width: number, height: number, video = false): GalleryItem['aspect'] {
  const ratio = height ? width / height : 0;
  if (ratio > 1.2) return video ? 'video16x9' : 'landscape';
  return ratio > 0.85 ? 'square' : 'portrait';
}

function remixSuggestions(video: boolean): SparkRemixTier[] {
  return [
    {
      level: 'L1', label: 'L1 轻度微调', desc: video ? '保留动作和镜头节奏' : '保留主体和构图',
      template: video ? '保留参考视频的主体、动作和镜头节奏，将画面色调调整为「{tone}」。' : '保留参考图的主体和构图，将画面色调调整为「{tone}」。',
      slots: [{ key: 'tone', label: '色调', options: ['自然暖色', '清透冷色', '复古胶片', '黑白高反差'] }],
    },
    {
      level: 'L2', label: 'L2 风格迁移', desc: '调整画面风格和光线',
      template: video ? '参考视频的镜头运动和剪辑节奏，改编为「{style}」风格的短片，使用「{light}」。' : '沿用参考图的构图，以「{style}」风格重新绘制，使用「{light}」。',
      slots: [
        { key: 'style', label: '风格', options: ['手绘动画', '纪实摄影', '微缩模型'] },
        { key: 'light', label: '光线', options: ['柔和侧光', '傍晚逆光', '夜景霓虹光'] },
      ],
    },
    {
      level: 'L3', label: 'L3 深度重构', desc: '换一个场景和视角',
      template: video ? '将参考视频的故事搬到「{scene}」，围绕原有主体，以「{view}」重新设计分镜。' : '将参考图的主体放入「{scene}」，以「{view}」重新构图，保持主体的辨识度。',
      slots: [
        { key: 'scene', label: '场景', options: ['海边小镇', '雨夜街道', '山间森林'] },
        { key: 'view', label: '视角', options: ['低机位近景', '俯瞰全景', '第一人称视角'] },
      ],
    },
  ];
}

export function asTemplate(media: LibraryMedia): GalleryItem {
  const video = media.kind === 'video';
  const seconds = Math.floor(media.duration || 0);
  return {
    id: media.id, media, type: media.kind, creator: '我的模版', title: media.name,
    avatarBg: 'linear-gradient(135deg,#5777ad,#9386d4)',
    src: media.url, poster: video ? media.thumbnail : undefined,
    duration: media.duration ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : undefined,
    aspect: templateAspect(media.width || 0, media.height || 0, video),
    ambientRgb: '64, 76, 130', accentHex: '#708dd9', mediaLabel: video ? 'Videos' : 'Images',
    promptHandle: video ? '视频模版' : '图片模版', remixTiers: remixSuggestions(video),
  };
}
