export type SparkTabId = 'Featured' | 'Restyle' | 'Design' | 'Visualize' | 'Animate';
export type SparkRemixLevel = 'L1' | 'L2' | 'L3';

export interface SparkRemixSlot {
  key: string;
  label: string;
  options: string[];
}

export interface SparkRemixTier {
  level: SparkRemixLevel;
  label: string;
  desc: string;
  /** Template with `{slotKey}` placeholders */
  template: string;
  slots: SparkRemixSlot[];
}

export interface SparkItem {
  id: string;
  type: 'image' | 'video';
  category: Exclude<SparkTabId, 'Featured'>;
  featured: boolean;
  creator: string;
  avatarBg: string;
  avatarInitial: string;
  title: string;
  src: string;
  fullSrc?: string;
  poster?: string;
  duration?: string;
  aspect: 'portrait' | 'square' | 'landscape' | 'video16x9';
  ambientRgb: string;
  accentHex: string;
  promptLead: string;
  promptSlot: string;
  promptHandle: string;
  promptText: string;
  mediaLabel: string;
  focal?: string;
  remixTiers: SparkRemixTier[];
}

export const SPARK_TABS: { id: SparkTabId; label: string }[] = [
  { id: 'Featured', label: 'Featured' },
  { id: 'Restyle', label: 'Restyle' },
  { id: 'Design', label: 'Design' },
  { id: 'Visualize', label: 'Visualize' },
  { id: 'Animate', label: 'Animate' },
];

export const SPARK_ITEMS: SparkItem[] = [
  {
    id: 'sky-anime',
    type: 'image',
    category: 'Restyle',
    featured: true,
    creator: 'Studio Sora',
    avatarBg: 'linear-gradient(135deg,#2563eb,#60a5fa)',
    avatarInitial: 'S',
    title: 'Summer contrail',
    src: '/assets/spark/sky-anime.webp',
    aspect: 'portrait',
    ambientRgb: '44, 102, 168',
    accentHex: '#3b82f6',
    promptLead: 'Restyle',
    promptSlot: 'add portrait',
    promptHandle: '@summercontrail',
    promptText: '参考这张赛璐璐夏日晴空动漫光影，生成高质感人物特写，保留清透云海与逆光轮廓。',
    mediaLabel: 'Images',
    focal: '50% 35%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留人物构图与赛璐璐笔触，微调天色与情绪氛围',
        template: '保留参考图的构图与清透赛璐璐画风，将天空氛围调整为「{sky}」，光线改为「{lighting}」。',
        slots: [
          { key: 'sky', label: '天空氛围', options: ['橘粉色黄昏晚霞', '雨后初晴双彩虹', '深蓝银河夏夜'] },
          { key: 'lighting', label: '光线质感', options: ['柔和金色逆光', '清冷晨雾侧光', '高对比胶片日光'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '提取晴空云海与动画着色基因，替换人物与场景',
        template: '提取参考图的夏日动画配色与云层笔触，将主体替换为「{subject}」，背景改为「{scene}」，保持高饱和清透质感。',
        slots: [
          { key: 'subject', label: '替换主体', options: ['穿白衬衫的少年侧脸', '骑复古单车的少女', '戴耳机的黑猫'] },
          { key: 'scene', label: '目标场景', options: ['海边铁道口与信号灯', '教学楼天台铁丝网', '山坡风力发电机'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '扩展为电影级动画分镜或情绪短片海报',
        template: '以参考图为视觉母版，重构为「{format}」，采用「{camera}」视角，表现「{story}」，加入细腻空气透视与胶片颗粒。',
        slots: [
          { key: 'format', label: '输出形态', options: ['2.39:1 剧场版动画海报', '四格连续情绪分镜', '动态壁纸宽幅横图'] },
          { key: 'camera', label: '镜头视角', options: ['极低仰拍广角', '35mm 过肩跟随', '远景人物与巨型积雨云对比'] },
          { key: 'story', label: '叙事瞬间', options: ['列车呼啸而过吹起发丝', '纸飞机掠过云层轨迹', '夏末告别回头一笑'] },
        ],
      },
    ],
  },
  {
    id: 'cobalt-prism',
    type: 'image',
    category: 'Design',
    featured: true,
    creator: 'Optic Lab',
    avatarBg: 'linear-gradient(135deg,#1d4ed8,#f59e0b)',
    avatarInitial: 'O',
    title: 'Cobalt dispersion',
    src: '/assets/spark/cobalt-prism.webp',
    aspect: 'landscape',
    ambientRgb: '46, 62, 148',
    accentHex: '#4f5ef7',
    promptLead: 'Refract',
    promptSlot: 'add object',
    promptHandle: '@cobaltprism',
    promptText: '参考这张钴蓝棱镜色散棚拍光影，制作极简工业感品牌主视觉。',
    mediaLabel: 'Images',
    focal: '50% 50%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留光学折射结构，切换色散光谱与台面材质',
        template: '保留参考图的棱镜折射结构与焦散光斑，将光谱色散调整为「{spectrum}」，台面材质改为「{surface}」。',
        slots: [
          { key: 'spectrum', label: '色散光谱', options: ['祖母绿与琥珀金', '霓虹品红与冰青', '纯白极简银灰'] },
          { key: 'surface', label: '台面材质', options: ['拉丝阳极氧化铝', '磨砂黑曜石', '温润米白 travertine 石材'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '把棱镜光学棚拍风格迁移到你的产品静物',
        template: '复用参考图的棚拍硬光与焦散色散美学，将主体替换为「{product}」，搭配「{prop}」，输出 4K 商业静物摄影。',
        slots: [
          { key: 'product', label: '替换产品', options: ['透明玻璃香水瓶', '金属机身旗舰耳机', '极简无线机械键盘'] },
          { key: 'prop', label: '光学道具', options: ['长虹玻璃折射板', '亚克力色片叠加', '水波纹透明托盘'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '升维为发布会主视觉 KV 或动态光影海报',
        template: '以参考图的色散物理光学为灵感，重构为「{deliverable}」，核心主题为「{theme}」，构图采用「{layout}」。',
        slots: [
          { key: 'deliverable', label: '应用形态', options: ['科技发布会主视觉 KV', '专辑封面视觉', '品牌官网 Hero 宽幅背景'] },
          { key: 'theme', label: '核心意象', options: ['AI 算力光束穿透晶体', '声波化作彩色玻璃涟漪', '时间棱镜的多维切片'] },
          { key: 'layout', label: '版式构图', options: ['右侧留白适配大标题', '居中对称纪念碑式', '对角线强透视切割'] },
        ],
      },
    ],
  },
  {
    id: 'ceramic-house',
    type: 'image',
    category: 'Design',
    featured: true,
    creator: 'Kiln Archive',
    avatarBg: 'linear-gradient(135deg,#f59e0b,#f472b6)',
    avatarInitial: 'K',
    title: 'Porcelain dwelling',
    src: '/assets/spark/ceramic-house.webp',
    aspect: 'square',
    ambientRgb: '188, 138, 22',
    accentHex: '#eab308',
    promptLead: 'Restyle',
    promptSlot: 'add studio object',
    promptHandle: '@porcelainhouse',
    promptText: '参考这张手绘釉面陶瓷雕塑的色彩与棚拍阴影，设计一组趣味潮玩/器物静物。',
    mediaLabel: 'Images',
    focal: '50% 48%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留手作釉面质感，调整背景色卡与釉彩配色',
        template: '保留参考图的手工陶瓷釉面高光与硬阴影，将背景色改为「{bg}」，釉彩主色调整为「{glaze}」。',
        slots: [
          { key: 'bg', label: '背景色卡', options: ['克莱因蓝无影布', '薄荷奶油绿', '珊瑚陶土红'] },
          { key: 'glaze', label: '釉彩风格', options: ['冰裂纹青瓷釉', '波点马卡龙彩釉', '鎏金描边复古釉'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '把童话釉面陶瓷工艺迁移到全新 IP 或日常物件',
        template: '采用参考图的手工陶瓷材质与饱满棚拍色彩，设计「{object}」，表面带有「{detail}」，呈现美术馆商店级商品图。',
        slots: [
          { key: 'object', label: '重构物件', options: ['复古咖啡机迷你雕塑', '戴皇冠的胖橘猫香炉', '蘑菇造型台灯'] },
          { key: 'detail', label: '表面工艺', options: ['手绘微瑕釉下彩', '立体浮雕花瓣', '磨砂素坯拼接亮釉'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '拓展为盲盒系列企划图或超现实微型世界',
        template: '以参考图陶瓷美学建立「{concept}」，构建「{world}」，采用「{shot}」拍摄，包含丰富材质微距细节。',
        slots: [
          { key: 'concept', label: '企划方向', options: ['3×3 设计师潮玩盲盒陈列', '微型陶瓷童话小镇沙盘', '时尚杂志跨页奇幻静物'] },
          { key: 'world', label: '场景元素', options: ['悬浮云朵与瓷质阶梯', '热带陶器植物园', '午夜马戏团帐篷'] },
          { key: 'shot', label: '拍摄手法', options: ['微距移轴镜头', '俯拍平铺几何阵列', '戏剧性单灯聚光'] },
        ],
      },
    ],
  },
  {
    id: 'motion-graphics',
    type: 'video',
    category: 'Animate',
    featured: true,
    creator: 'Motion Lab',
    avatarBg: 'linear-gradient(135deg,#06b6d4,#a855f7)',
    avatarInitial: 'M',
    title: 'Stagger spectrum',
    src: '/assets/landing/video-examples/motion-graphics-preview.mp4',
    fullSrc: '/assets/landing/video-examples/motion-graphics.mp4',
    poster: '/assets/spark/vid-motion-graphics.webp',
    duration: '1:13',
    aspect: 'video16x9',
    ambientRgb: '48, 92, 118',
    accentHex: '#38bdf8',
    promptLead: 'Animate',
    promptSlot: 'add kinetic spec',
    promptHandle: '@staggerwave',
    promptText: '参考这条程序化交错动效视频的节奏与视觉规范，设计一条科技感动态图形演示视频。',
    mediaLabel: 'Video',
    focal: '50% 50%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '沿用交错律动与 HUD 注释风格，换配色与节奏',
        template: '参考视频的交错 Stagger 律动与极简技术标注，将发光色系改为「{palette}」，节拍调整为「{tempo}」。',
        slots: [
          { key: 'palette', label: '光谱配色', options: ['赛博青紫渐变', '极简黑白与荧光橙', '深海翠绿激光'] },
          { key: 'tempo', label: '动效节奏', options: ['120 BPM 利落卡点', '舒缓呼吸感缓动', '高频脉冲加速'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '拆解此视频的 MG 动效语法，套用到你的产品功能演示',
        template: '复刻参考视频的程序化动效质感与暗黑网格舞台，制作一条「{topic}」演示短片，时长「{duration}」，包含清晰关键数据标注。',
        slots: [
          { key: 'topic', label: '演示主题', options: ['AI 模型推理速度对比', '音频均衡器与降噪原理', '多节点 Agent 并行调度'] },
          { key: 'duration', label: '目标时长', options: ['10 秒产品亮点切片', '15 秒发布会过场', '30 秒完整功能解说'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '拆解原片分镜并用代码/视频管线重构完整动态系统',
        template: '请先拆解参考视频的动效曲线与镜头节奏，再重构一套「{output}」，主题围绕「{brand}」，要求「{style}」。',
        slots: [
          { key: 'output', label: '交付形态', options: ['完整分镜脚本 + 生视频方案', '可交互 HTML/SVG 动效原型', '3 组不同视觉语言的备选样片'] },
          { key: 'brand', label: '品牌/场景', options: ['年度技术峰会开场片头', 'SaaS 官网首屏背景动画', '硬件芯片架构动态科普'] },
          { key: 'style', label: '进阶视觉', options: ['加入 3D 景深与镜头推拉', '瑞士网格编辑部排印风格', '玻璃拟态折射叠加'] },
        ],
      },
    ],
  },
  {
    id: 'lantern-alley',
    type: 'image',
    category: 'Restyle',
    featured: true,
    creator: 'Yuki Takahashi',
    avatarBg: 'linear-gradient(135deg,#dc2626,#f59e0b)',
    avatarInitial: 'Y',
    title: 'Snowy lantern arcade',
    src: '/assets/spark/lantern-alley.webp',
    aspect: 'landscape',
    ambientRgb: '138, 62, 42',
    accentHex: '#e05a3a',
    promptLead: 'Restyle',
    promptSlot: 'add street photo',
    promptHandle: '@lanternsnow',
    promptText: '参考这张雪夜红灯笼商店街的冷暖光影与纵深透视，生成极具电影氛围的街景画面。',
    mediaLabel: 'Images',
    focal: '50% 52%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留一点透视与湿润石板反光，微调天气与行人',
        template: '保留参考图的商店街纵深透视与地面倒影，将天气改为「{weather}」，在画面中段加入「{element}」。',
        slots: [
          { key: 'weather', label: '天气氛围', options: ['细雨霓虹倒影', '大雾氤氲深夜', '樱花纷飞初春夜'] },
          { key: 'element', label: '点睛元素', options: ['撑透明伞的背影旅人', '刚亮起暖光的拉面馆门帘', '一只蹲在贩卖机旁的橘猫'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '提取朱红暖光×冷蓝雪夜色彩对撞，迁移到新地标',
        template: '提取参考图的冷暖光影对比与插画质感，将场景迁移至「{location}」，核心光源改为「{light}」。',
        slots: [
          { key: 'location', label: '目标场景', options: ['重庆赛博山城阶梯', '老上海弄堂石库门', '北欧雪夜木屋集市'] },
          { key: 'light', label: '核心光源', options: ['复古霓虹中文招牌', '壁炉透出的琥珀窗光', '悬浮纸灯笼阵'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '转化为电影级实拍或动态空镜视频脚本',
        template: '以参考图的构图与光影为蓝本，跨媒介重构为「{medium}」，镜头运动为「{motion}」，营造「{mood}」叙事感。',
        slots: [
          { key: 'medium', label: '媒介转换', options: ['35mm 胶片写实电影剧照', '5 秒缓慢推进氛围短视频', '等距视角微缩建筑模型'] },
          { key: 'motion', label: '构图/运镜', options: ['低机位贴地湿石板推进', '二楼窗口俯视长廊', '对称广角定镜'] },
          { key: 'mood', label: '情绪基调', options: ['王家卫式孤寂霓虹', '吉卜力式温暖治愈', '悬疑侦探片前奏'] },
        ],
      },
    ],
  },
  {
    id: 'winter-umbrella',
    type: 'image',
    category: 'Restyle',
    featured: true,
    creator: 'Mina K.',
    avatarBg: 'linear-gradient(135deg,#6366f1,#ec4899)',
    avatarInitial: 'M',
    title: 'First snow dusk',
    src: '/assets/spark/winter-umbrella.webp',
    aspect: 'landscape',
    ambientRgb: '82, 74, 128',
    accentHex: '#8b7cf6',
    promptLead: 'Restyle',
    promptSlot: 'add character',
    promptHandle: '@snowdusk',
    promptText: '参考这张初雪黄昏撑伞的细腻日系氛围，创作冬季人物情绪插画。',
    mediaLabel: 'Images',
    focal: '54% 38%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保持人物姿态与透明伞雪花细节，调整服饰与景深',
        template: '保留参考图的初雪氛围与透明雨伞质感，将服饰配色改为「{outfit}」，背景虚化光斑调整为「{bokeh}」。',
        slots: [
          { key: 'outfit', label: '冬装造型', options: ['驼色羊绒大衣配米白围巾', '墨绿牛角扣配格纹贝雷帽', '全白羽绒服配酒红手套'] },
          { key: 'bokeh', label: '背景光斑', options: ['暖金圣诞树彩灯', '车站蓝白冷光', '暮色紫红余晖'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '保留冷紫暮色与飘雪层次，更换角色与互动动作',
        template: '复用参考图的暮色雪景光影与细腻日系画风，将角色替换为「{character}」，动作改为「{action}」。',
        slots: [
          { key: 'character', label: '替换角色', options: ['手捧热可可的短发女生', '牵着萨摩耶的冬日少年', '背着吉他包的街头乐手'] },
          { key: 'action', label: '角色动作', options: ['伸手接住飘落的雪花', '在路灯下呼出白色雾气', '转身回头微笑挥手'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '升级为冬季品牌大片或 3D 电影级短片关键帧',
        template: '以参考图的初雪情绪为母版，升级为「{style}」，场景拓展到「{setting}」，用于「{usecase}」。',
        slots: [
          { key: 'style', label: '画风升维', options: ['写实电影胶片人像摄影', '新海诚级超高精度动画宽银幕', '柔和油画厚涂绘本风'] },
          { key: 'setting', label: '场景延展', options: ['雪夜电车站台与进站列车', '玻璃花房外的暴雪庭院', '北海道小樽运河畔'] },
          { key: 'usecase', label: '使用场景', options: ['冬日单曲 MV 首帧', '服装品牌冬季 Lookbook', '节日贺卡主视觉'] },
        ],
      },
    ],
  },
  {
    id: 'commercial-en-v4',
    type: 'video',
    category: 'Animate',
    featured: true,
    creator: 'Orbit Cinema',
    avatarBg: 'linear-gradient(135deg,#1e3a8a,#38bdf8)',
    avatarInitial: 'C',
    title: 'Orbital launch film',
    src: '/assets/landing/video-examples/commercial-en-v4-preview.mp4',
    fullSrc: '/assets/landing/video-examples/commercial-en-v4.mp4',
    poster: '/assets/spark/vid-commercial-en-v4.webp',
    duration: '1:43',
    aspect: 'video16x9',
    ambientRgb: '36, 54, 112',
    accentHex: '#4f7cff',
    promptLead: 'Direct',
    promptSlot: 'add storyboard',
    promptHandle: '@orbitalfilm',
    promptText: '参考这条电影感未来科技品牌宣传片的叙事节奏与光影，策划并制作一条品牌大片。',
    mediaLabel: 'Video',
    focal: '50% 52%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保持宏大电影色调与剪辑节奏，先拆解关键镜头',
        template: '请先拆解这条参考宣传片的「{focus}」，并给出保留其电影感色调的「{tone}」改写建议。',
        slots: [
          { key: 'focus', label: '拆解重点', options: ['前 15 秒黄金钩子与运镜', '全片分镜节奏与转场设计', '旁白结构与情绪高潮'] },
          { key: 'tone', label: '调色方向', options: ['深空冷蓝×尾焰琥珀', '冷峻银灰工业科幻', '高对比黑金奢华'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '保留好莱坞式品牌叙事结构，替换为你的品牌与产品',
        template: '复用参考宣传片的宏大电影叙事与史诗感运镜，为「{brand}」创作一条「{duration}」品牌宣传片分镜与关键帧。',
        slots: [
          { key: 'brand', label: '目标品牌/品类', options: ['新能源智能汽车', '具身智能机器人', '下一代 AI 硬件终端'] },
          { key: 'duration', label: '片长规格', options: ['15 秒高燃预告片', '30 秒 TCV 品牌大片', '60 秒发布会主片'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '从 0 到 1 制定端到端视频制作方案并启动关键帧生成',
        template: '以参考视频为导演母版，完整输出「{product}」的制作方案：采用「{narrative}」结构，先生成「{deliverable}」。',
        slots: [
          { key: 'product', label: '主角设定', options: ['深海探索无人机', '量子计算芯片', '空间计算头显'] },
          { key: 'narrative', label: '叙事结构', options: ['从微观粒子拉远到宏大宇宙', '失败—迭代—升空逆袭弧光', '双线交错平行蒙太奇'] },
          { key: 'deliverable', label: '首步产出', options: ['3×3 连续故事板关键帧', '首尾帧高清概念图', '完整中英文分镜与生视频 Prompt'] },
        ],
      },
    ],
  },
  {
    id: 'vermilion-prism',
    type: 'image',
    category: 'Design',
    featured: true,
    creator: 'Optic Lab',
    avatarBg: 'linear-gradient(135deg,#ea580c,#2563eb)',
    avatarInitial: 'V',
    title: 'Vermilion caustic',
    src: '/assets/spark/vermilion-prism.webp',
    aspect: 'landscape',
    ambientRgb: '162, 46, 18',
    accentHex: '#ef4c23',
    promptLead: 'Design',
    promptSlot: 'add material',
    promptHandle: '@vermilionglass',
    promptText: '参考这张朱红与电光蓝撞色的玻璃焦散静物，生成高张力艺术设计视觉。',
    mediaLabel: 'Images',
    focal: '48% 50%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留长虹玻璃纹理与硬光折射，微调色片碰撞',
        template: '保留参考图的条纹光学玻璃与锐利阴影，将主撞色组合调整为「{colors}」，光斑锐度改为「{sharpness}」。',
        slots: [
          { key: 'colors', label: '撞色方案', options: ['炽橙与深紫罗兰', '酸橙绿与钴蓝', '樱桃红与冰银'] },
          { key: 'sharpness', label: '光学质感', options: ['刀锋般锐利焦散', '柔焦梦幻光晕', '双重棱镜重影'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '将朱红焦散材质应用到包装、字体或工业产品',
        template: '沿用参考图的朱红亚克力与光学玻璃焦散美学，创作「{subject}」，强光从「{angle}」斜射穿过。',
        slots: [
          { key: 'subject', label: '设计对象', options: ['3D 透明玻璃艺术字母', '极简透明外壳蓝牙音箱', '精酿饮品磨砂玻璃瓶'] },
          { key: 'angle', label: '布光角度', options: ['45° 强硬侧逆光', '正顶垂直穿透光', '低角度拉长戏剧阴影'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '延展为展览海报或空间装置艺术概念图',
        template: '基于参考图的色彩张力与透光物理特性，重构为「{work}」，融入「{space}」空间尺度。',
        slots: [
          { key: 'work', label: '作品形式', options: ['瑞士风格当代艺术展海报', '美术馆巨型玻璃光影装置', '品牌整套 VI 材质规范图'] },
          { key: 'space', label: '空间环境', options: ['清水混凝土极简展厅', '纯黑暗房激光舞台', '午后阳光洒入的工业阁楼'] },
        ],
      },
    ],
  },
  {
    id: 'fashion-ad',
    type: 'video',
    category: 'Animate',
    featured: false,
    creator: 'Atelier Chroma',
    avatarBg: 'linear-gradient(135deg,#d97706,#f43f5e)',
    avatarInitial: 'A',
    title: 'Pantone lookbook',
    src: '/assets/landing/video-examples/fashion-ad-preview.mp4',
    fullSrc: '/assets/landing/video-examples/fashion-ad.mp4',
    poster: '/assets/spark/vid-fashion-ad.webp',
    duration: '0:10',
    aspect: 'video16x9',
    ambientRgb: '146, 104, 72',
    accentHex: '#d4945a',
    promptLead: 'Animate',
    promptSlot: 'add lookbook',
    promptHandle: '@pantonewheel',
    promptText: '参考这条色卡转盘创意时尚广告的换装转场与干净棚拍质感，制作一条服饰创意短视频。',
    mediaLabel: 'Video',
    focal: '54% 38%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留潘通色卡转盘创意，调整服装色系与节奏',
        template: '参考视频的色卡旋转互动创意，将服装风格改为「{style}」，色卡主色系调整为「{palette}」。',
        slots: [
          { key: 'style', label: '穿搭风格', options: ['法式极简通勤', '美式复古学院', '机能户外山系'] },
          { key: 'palette', label: '色卡主题', options: ['美拉德大地棕', '多巴胺盛夏糖果色', '莫兰迪低饱和灰粉'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '把色卡创意转场迁移到新品上新或美妆/鞋包广告',
        template: '复用参考视频的纯白棚拍与几何转盘创意，为「{item}」设计一条 10 秒社媒爆款广告，加入「{transition}」转场。',
        slots: [
          { key: 'item', label: '展示单品', options: ['春夏针织上衣三色换装', '新款潮流运动鞋多配色', '口红全色号试色'] },
          { key: 'transition', label: '转场手法', options: ['打响指瞬间换色', '色卡扇形展开扫过', '定格连拍高频切换'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '输出完整分镜、换装关键帧与成片制作方案',
        template: '拆解参考广告的视觉钩子，围绕「{campaign}」输出「{plan}」，画面比例适配「{ratio}」。',
        slots: [
          { key: 'campaign', label: '营销主题', options: ['早秋胶囊系列 Lookbook', '联名限量款开箱大片', '彩妆品牌年度色发布'] },
          { key: 'plan', label: '输出方案', options: ['4 镜换装关键帧 + 首尾帧视频', '完整 15 秒商业脚本与机位表', '3 套不同创意道具替换方案'] },
          { key: 'ratio', label: '输出画幅', options: ['9:16 抖音/小红书竖屏', '16:9 官网横版', '3:4 电商详情页主图视频'] },
        ],
      },
    ],
  },
  {
    id: 'scenic-aerial-bloom',
    type: 'video',
    category: 'Animate',
    featured: false,
    creator: 'Terra Aerial',
    avatarBg: 'linear-gradient(135deg,#0284c7,#94a3b8)',
    avatarInitial: 'T',
    title: 'Alpine monochrome bloom',
    src: '/assets/landing/video-examples/scenic-aerial-bloom-preview.mp4',
    fullSrc: '/assets/landing/video-examples/scenic-aerial-bloom.mp4',
    poster: '/assets/spark/vid-scenic-aerial-bloom.webp',
    duration: '1:13',
    aspect: 'video16x9',
    ambientRgb: '68, 108, 138',
    accentHex: '#5ca0d3',
    promptLead: 'Animate',
    promptSlot: 'add landscape',
    promptHandle: '@aerialbloom',
    promptText: '参考这条从黑白过渡到彩色的史诗级航拍风光片，制作一条极具视觉冲击的自然大片。',
    mediaLabel: 'Video',
    focal: '50% 50%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留黑白转彩色的情绪转折，微调地貌与光影时刻',
        template: '保留参考视频「从黑白晕染至彩色」的视觉转折，将航拍时刻改为「{time}」，色彩饱和度偏向「{grade}」。',
        slots: [
          { key: 'time', label: '光影时刻', options: ['日照金山破晓', '蓝调时刻极光初现', '风暴云层撕裂瞬间'] },
          { key: 'grade', label: '调色风格', options: ['柯达电影暖金', '北欧冷冽青灰', '国家地理浓郁写实'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '复刻俯冲穿越航拍运镜，切换为全新地貌或城市奇观',
        template: '复刻参考视频的宏大航拍运镜与黑白转彩色情绪爆发，拍摄对象替换为「{terrain}」，运镜采用「{move}」。',
        slots: [
          { key: 'terrain', label: '航拍地貌', options: ['冰岛黑沙滩与惊涛', '新疆赛里木湖蓝冰', '雾中未来主义摩天楼群'] },
          { key: 'move', label: '航拍运镜', options: ['贴山脊高速 FPV 俯冲', '垂直上帝视角缓拉升', '穿越云海豁然开朗'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '打造文旅宣传片或户外品牌开篇三幕剧',
        template: '以参考视频为剪辑母版，为「{project}」策划三幕航拍短片，核心创意为「{twist}」，先产出「{step}」。',
        slots: [
          { key: 'project', label: '项目类型', options: ['高端户外冲锋衣品牌大片', '目的地文旅形象宣传片', '汽车全地形穿越广告'] },
          { key: 'twist', label: '视觉隐喻', options: ['四季在单镜滑移中无缝流转', '黑白水墨渐变为实景航拍', '日夜延时交错推进'] },
          { key: 'step', label: '首步执行', options: ['三幕关键帧概念图', '10 秒高潮段首尾帧生视频', '完整分镜节奏表'] },
        ],
      },
    ],
  },
  {
    id: 'travel-vlog',
    type: 'video',
    category: 'Animate',
    featured: false,
    creator: 'Solstice Reel',
    avatarBg: 'linear-gradient(135deg,#ca8a04,#0d9488)',
    avatarInitial: 'R',
    title: 'Cabana daylight',
    src: '/assets/landing/video-examples/travel-vlog-preview.mp4',
    fullSrc: '/assets/landing/video-examples/travel-vlog.mp4',
    poster: '/assets/spark/vid-travel-vlog.webp',
    duration: '0:10',
    aspect: 'video16x9',
    ambientRgb: '132, 108, 72',
    accentHex: '#c8a263',
    promptLead: 'Animate',
    promptSlot: 'add clip',
    promptHandle: '@solsticevlog',
    promptText: '参考这条度假风实景氛围 Vlog 的日光色调与松弛镜头语言，制作一条生活方式短片。',
    mediaLabel: 'Video',
    focal: '50% 45%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留松弛日光与轻柔微风感，调整色调与时间段',
        template: '保留参考视频的度假松弛感与自然光影，将光线氛围改为「{light}」，镜头运动调整为「{pace}」。',
        slots: [
          { key: 'light', label: '日光氛围', options: ['地中海黄金午后', '清晨薄雾海风', '日落粉紫泳池倒影'] },
          { key: 'pace', label: '镜头节奏', options: ['极慢速电影感滑轨', '轻盈手持第一视角', '微风定镜+窗纱飘动'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '把这种高级松弛的生活方式质感迁移到酒店、家居或饮品',
        template: '复用参考视频的温暖日光影调与呼吸感构图，拍摄场景改为「{scene}」，自然植入「{subject}」。',
        slots: [
          { key: 'scene', label: '生活场景', options: ['京都枯山水庭院茶室', '南法阳光露台早餐桌', '极简海景落地窗客厅'] },
          { key: 'subject', label: '核心主体', options: ['冰镇气泡咖啡特写', '亚麻家居香薰与书本', '轻奢度假行李箱'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '规划完整的 15 秒生活方式氛围短片与镜头表',
        template: '以参考视频为视觉调性基准，规划「{theme}」氛围短片，设计「{shots}」，保持胶片感温暖克制。',
        slots: [
          { key: 'theme', label: '短片主题', options: ['精品度假酒店品牌片', '夏日防晒/香氛生活方式广告', '数字游民的理想一天 Vlog'] },
          { key: 'shots', label: '镜头编排', options: ['3 组空镜+手部特写+人物背影', '窗帘掀开一镜到底转场', '从室内光影推向海天一线'] },
        ],
      },
    ],
  },
  {
    id: 'sunlit-blinds',
    type: 'image',
    category: 'Design',
    featured: false,
    creator: 'Optic Lab',
    avatarBg: 'linear-gradient(135deg,#ea580c,#fbbf24)',
    avatarInitial: 'L',
    title: 'Venetian prism',
    src: '/assets/spark/sunlit-blinds.webp',
    aspect: 'landscape',
    ambientRgb: '172, 82, 30',
    accentHex: '#e67429',
    promptLead: 'Design',
    promptSlot: 'add light study',
    promptHandle: '@venetianprism',
    promptText: '参考这张百叶窗光影穿过玻璃棱镜的温暖建筑感棚拍，创作极简光影静物大片。',
    mediaLabel: 'Images',
    focal: '50% 50%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留百叶窗条纹阴影与暖橙色温，调整光线斜率与材质',
        template: '保留参考图的百叶窗硬阴影与暖调光学感，将阴影图案改为「{shadow}」，暖色基调调整为「{hue}」。',
        slots: [
          { key: 'shadow', label: '光影投影', options: ['棕榈叶自然斑驳影', '拱形建筑几何窗影', '斜向百叶窗高密条纹'] },
          { key: 'hue', label: '暖调色温', options: ['落日琥珀橙', '奶油蜂蜜黄', '赤陶砖红'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '用百叶窗日光摄影美学重新拍摄你的产品或静物',
        template: '采用参考图的午后百叶窗光影与玻璃折射质感，拍摄「{product}」，置于「{base}」之上，呈现杂志编辑部级静物。',
        slots: [
          { key: 'product', label: '拍摄产品', options: ['琥珀色精华护肤瓶', '复古金属胶片相机', '极简手表表盘微距'] },
          { key: 'base', label: '陈列台面', options: ['米色粗粝微水泥', '温润胡桃木桌面', '半透明磨砂亚克力块'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '延展为品牌视觉系列图或建筑空间氛围概念',
        template: '以参考图的几何光影语法重构「{concept}」，构建「{angle}」视角，强化玻璃、光线与阴影的秩序美。',
        slots: [
          { key: 'concept', label: '重构方向', options: ['品牌官网 3 张联排光影套图', '包豪斯风格建筑空间内景', '香氛礼盒视觉企划主图'] },
          { key: 'angle', label: '视角构图', options: ['正交俯拍几何构成', '45° 建筑感微仰视角', '极简三分法大留白'] },
        ],
      },
    ],
  },
  {
    id: 'tech-blueprint',
    type: 'image',
    category: 'Visualize',
    featured: true,
    creator: 'Systems Press',
    avatarBg: 'linear-gradient(135deg,#334155,#60a5fa)',
    avatarInitial: 'B',
    title: 'Exploded schematic',
    src: '/assets/spark/tech-blueprint.webp',
    aspect: 'landscape',
    ambientRgb: '66, 88, 138',
    accentHex: '#6082d6',
    promptLead: 'Visualize',
    promptSlot: 'add hardware spec',
    promptHandle: '@explodedblueprint',
    promptText: '参考这张瑞士网格工程爆炸图的精密线稿与标注排版，绘制一张专业级硬件/系统拆解图。',
    mediaLabel: 'Images',
    focal: '50% 50%',
    remixTiers: [
      {
        level: 'L1',
        label: 'L1 轻度微调',
        desc: '保留爆炸图网格布局与技术标注，切换纸面底色与强调色',
        template: '保留参考图的等轴测工程爆炸图排版与编号引线，将版面风格改为「{theme}」，加入「{accent}」高亮关键模块。',
        slots: [
          { key: 'theme', label: '图纸风格', options: ['经典普鲁士蓝晒图', '深空暗黑荧光线稿', '温润米白博物志印刷纸'] },
          { key: 'accent', label: '高亮色', options: ['国际橙热流路径标注', '钴蓝数据总线高亮', '翠绿能效模块标色'] },
        ],
      },
      {
        level: 'L2',
        label: 'L2 风格迁移',
        desc: '把这种顶尖工业爆炸图版式，迁移到任意硬件或产品拆解',
        template: '复刻参考图的瑞士网格等轴测爆炸图版式、右侧参数表与编号引线，绘制「{subject}」的精密结构拆解图，语言使用「{lang}」。',
        slots: [
          { key: 'subject', label: '拆解对象', options: ['空间计算 MR 头显内部结构', '机械腕表陀飞轮机芯', '旗舰降噪耳机声学腔体'] },
          { key: 'lang', label: '标注语言', options: ['中英双语工程标注', '纯英文专利图纸风格', '中文极简科普标注'] },
        ],
      },
      {
        level: 'L3',
        label: 'L3 深度重构',
        desc: '将抽象软件/AI 架构转化为实体硬件般精密的可视化海报',
        template: '借用参考图的等轴测层级拆解与参数卡片视觉语言，将「{system}」可视化为「{format}」，包含清晰层级流向与关键指标。',
        slots: [
          { key: 'system', label: '可视化系统', options: ['多 Agent 协同推理引擎架构', '大模型 KV Cache 调度管线', '全栈实时音视频处理链路'] },
          { key: 'format', label: '交付形态', options: ['印刷级高分辨率信息图海报', '可交互 SVG 架构说明页', '技术博客配图+暗黑双版本'] },
        ],
      },
    ],
  },
];

const decodedPool = new Set<string>();
let prewarmStarted = false;

export function prewarmSparkAssets(): void {
  if (prewarmStarted || typeof window === 'undefined') return;
  prewarmStarted = true;
  const urls = Array.from(
    new Set(SPARK_ITEMS.map(item => (item.type === 'video' ? item.poster : item.src)).filter((u): u is string => Boolean(u))),
  );
  const canUseCache = typeof caches !== 'undefined' && /^https?:/.test(window.location.protocol);

  const warm = async () => {
    let cache: Cache | null = null;
    if (canUseCache) {
      try {
        cache = await caches.open('sop-spark-gallery-v1');
      } catch {
        cache = null;
      }
    }
    const runOne = async (url: string) => {
      if (decodedPool.has(url)) return;
      try {
        if (cache) {
          const hit = await cache.match(url);
          if (!hit) {
            const resp = await fetch(url, { cache: 'force-cache' });
            if (resp.ok) await cache.put(url, resp.clone());
          }
        }
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        if (img.decode) await img.decode().catch(() => {});
        decodedPool.add(url);
      } catch {
        /* Best-effort client prewarm. */
      }
    };
    await Promise.all(urls.slice(0, 6).map(runOne));
    urls.slice(6).forEach((u, idx) => {
      window.setTimeout(() => { void runOne(u); }, idx * 45);
    });
  };
  void warm();
}
