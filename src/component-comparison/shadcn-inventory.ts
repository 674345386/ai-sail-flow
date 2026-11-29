export type ShadcnInventoryCategory =
  | '表单与输入'
  | '布局与容器'
  | '数据与排版'
  | '反馈与浮层'
  | '导航与菜单'
  | 'AI 与对话';

export type ShadcnInventoryItem = {
  id: string;
  name: string;
  file: string;
  category: ShadcnInventoryCategory;
  openuiNames?: readonly string[];
  compareTypeId?: string;
  note: string;
};

export const officialShadcnInventory: readonly ShadcnInventoryItem[] = [
  // Connected to OpenUI runtime
  { id: 'button', name: 'Button', file: 'src/components/ui/button.tsx', category: '表单与输入', openuiNames: ['Button', 'IconButton'], compareTypeId: 'buttons', note: '主按钮、描边按钮、幽灵按钮与图标按钮' },
  { id: 'card', name: 'Card', file: 'src/components/ui/card.tsx', category: '布局与容器', openuiNames: ['Card', 'GenerationConfirmation', 'StoryboardChoice', 'JobProgress'], compareTypeId: 'card', note: '标准信息卡片与创作流程交互卡片容器' },
  { id: 'badge', name: 'Badge', file: 'src/components/ui/badge.tsx', category: '数据与排版', openuiNames: ['Badge'], compareTypeId: 'badge', note: '语义状态标签与微章' },
  { id: 'table', name: 'Table', file: 'src/components/ui/table.tsx', category: '数据与排版', openuiNames: ['Table'], compareTypeId: 'table', note: '结构化数据对比表格' },
  { id: 'input', name: 'Input', file: 'src/components/ui/input.tsx', category: '表单与输入', openuiNames: ['Input'], compareTypeId: 'input', note: '文本与数字输入框' },
  { id: 'textarea', name: 'Textarea', file: 'src/components/ui/textarea.tsx', category: '表单与输入', openuiNames: ['TextArea'], compareTypeId: 'input', note: '多行文本输入区' },
  { id: 'select', name: 'Select', file: 'src/components/ui/select.tsx', category: '表单与输入', openuiNames: ['Select'], compareTypeId: 'select', note: 'Base UI 下拉选择器' },
  { id: 'checkbox', name: 'Checkbox', file: 'src/components/ui/checkbox.tsx', category: '表单与输入', openuiNames: ['Checkbox'], compareTypeId: 'checkbox', note: '复选框与待办勾选' },
  { id: 'radio-group', name: 'RadioGroup', file: 'src/components/ui/radio-group.tsx', category: '表单与输入', openuiNames: ['RadioGroup', 'StoryboardChoice'], compareTypeId: 'radio', note: '单选列表、胶囊与选项卡片组' },
  { id: 'slider', name: 'Slider', file: 'src/components/ui/slider.tsx', category: '表单与输入', openuiNames: ['Slider'], compareTypeId: 'slider', note: 'Base UI 连续滑块控件' },
  { id: 'tabs', name: 'Tabs', file: 'src/components/ui/tabs.tsx', category: '导航与菜单', openuiNames: ['SegmentedControl'], compareTypeId: 'component:SegmentedControl', note: '分段切换与选项卡栏' },
  { id: 'separator', name: 'Separator', file: 'src/components/ui/separator.tsx', category: '布局与容器', openuiNames: ['Divider'], compareTypeId: 'divider', note: '水平与垂直分割线' },
  { id: 'progress', name: 'Progress', file: 'src/components/ui/progress.tsx', category: '反馈与浮层', openuiNames: ['JobProgress'], compareTypeId: 'job-progress', note: '任务步骤进度条' },
  { id: 'label', name: 'Label', file: 'src/components/ui/label.tsx', category: '表单与输入', openuiNames: ['Input', 'Select', 'Checkbox'], compareTypeId: 'input', note: '表单字段标签' },
  { id: 'alert', name: 'Alert', file: 'src/components/ui/alert.tsx', category: '反馈与浮层', openuiNames: ['Quote'], compareTypeId: 'component:Quote', note: '提示块与引用说明卡' },

  // Installed official base-nova components ready for expansion
  { id: 'accordion', name: 'Accordion', file: 'src/components/ui/accordion.tsx', category: '布局与容器', note: '手风琴折叠详情面板' },
  { id: 'alert-dialog', name: 'AlertDialog', file: 'src/components/ui/alert-dialog.tsx', category: '反馈与浮层', note: '高风险二次确认弹窗' },
  { id: 'aspect-ratio', name: 'AspectRatio', file: 'src/components/ui/aspect-ratio.tsx', category: '布局与容器', note: '固定宽高比媒体容器' },
  { id: 'attachment', name: 'Attachment', file: 'src/components/ui/attachment.tsx', category: 'AI 与对话', note: 'AI 对话附件展示卡' },
  { id: 'avatar', name: 'Avatar', file: 'src/components/ui/avatar.tsx', category: '数据与排版', note: '用户/Agent 头像与兜底缩写' },
  { id: 'breadcrumb', name: 'Breadcrumb', file: 'src/components/ui/breadcrumb.tsx', category: '导航与菜单', note: '层级面包屑导航' },
  { id: 'bubble', name: 'Bubble', file: 'src/components/ui/bubble.tsx', category: 'AI 与对话', note: '对话消息气泡容器' },
  { id: 'button-group', name: 'ButtonGroup', file: 'src/components/ui/button-group.tsx', category: '表单与输入', note: '组合动作按钮栏' },
  { id: 'calendar', name: 'Calendar', file: 'src/components/ui/calendar.tsx', category: '表单与输入', note: '交互式日历视图' },
  { id: 'carousel', name: 'Carousel', file: 'src/components/ui/carousel.tsx', category: '布局与容器', note: '横向滑动轮播容器' },
  { id: 'chart', name: 'Chart', file: 'src/components/ui/chart.tsx', category: '数据与排版', note: 'shadcn Recharts 图表容器与 Tooltip' },
  { id: 'code-block', name: 'CodeBlock', file: 'src/components/ui/code-block.tsx', category: 'AI 与对话', note: '带高亮与复制的代码块' },
  { id: 'collapsible', name: 'Collapsible', file: 'src/components/ui/collapsible.tsx', category: '布局与容器', note: '单区块展开收起控件' },
  { id: 'combobox', name: 'Combobox', file: 'src/components/ui/combobox.tsx', category: '表单与输入', note: '可搜索下拉自动补全' },
  { id: 'command', name: 'Command', file: 'src/components/ui/command.tsx', category: '导航与菜单', note: 'Cmd+K 快捷命令面板' },
  { id: 'context-menu', name: 'ContextMenu', file: 'src/components/ui/context-menu.tsx', category: '导航与菜单', note: '右键上下文菜单' },
  { id: 'dialog', name: 'Dialog', file: 'src/components/ui/dialog.tsx', category: '反馈与浮层', note: '模态对话框' },
  { id: 'direction', name: 'Direction', file: 'src/components/ui/direction.tsx', category: '布局与容器', note: 'LTR/RTL 文本方向 Provider' },
  { id: 'drawer', name: 'Drawer', file: 'src/components/ui/drawer.tsx', category: '反馈与浮层', note: '移动端/底部抽屉面板' },
  { id: 'dropdown-menu', name: 'DropdownMenu', file: 'src/components/ui/dropdown-menu.tsx', category: '导航与菜单', note: '下拉操作菜单' },
  { id: 'empty', name: 'Empty', file: 'src/components/ui/empty.tsx', category: '反馈与浮层', note: '空状态引导占位卡' },
  { id: 'field', name: 'Field', file: 'src/components/ui/field.tsx', category: '表单与输入', note: '表单字段描述与校验提示容器' },
  { id: 'hover-card', name: 'HoverCard', file: 'src/components/ui/hover-card.tsx', category: '反馈与浮层', note: '悬停预览浮卡' },
  { id: 'input-group', name: 'InputGroup', file: 'src/components/ui/input-group.tsx', category: '表单与输入', note: '带前后缀图标/按钮的复合输入框' },
  { id: 'input-otp', name: 'InputOTP', file: 'src/components/ui/input-otp.tsx', category: '表单与输入', note: '验证码分段输入控件' },
  { id: 'item', name: 'Item', file: 'src/components/ui/item.tsx', category: '布局与容器', note: '列表项与媒体行通用组件' },
  { id: 'kbd', name: 'Kbd', file: 'src/components/ui/kbd.tsx', category: '数据与排版', note: '快捷键徽标' },
  { id: 'marker', name: 'Marker', file: 'src/components/ui/marker.tsx', category: 'AI 与对话', note: 'AI 标注与引用标记' },
  { id: 'menubar', name: 'Menubar', file: 'src/components/ui/menubar.tsx', category: '导航与菜单', note: '桌面应用顶部菜单栏' },
  { id: 'message', name: 'Message', file: 'src/components/ui/message.tsx', category: 'AI 与对话', note: 'AI 对话消息布局单元' },
  { id: 'message-scroller', name: 'MessageScroller', file: 'src/components/ui/message-scroller.tsx', category: 'AI 与对话', note: '对话流自动贴底滚动容器' },
  { id: 'native-select', name: 'NativeSelect', file: 'src/components/ui/native-select.tsx', category: '表单与输入', note: '原生风格下拉选择' },
  { id: 'navigation-menu', name: 'NavigationMenu', file: 'src/components/ui/navigation-menu.tsx', category: '导航与菜单', note: '顶栏多级导航菜单' },
  { id: 'pagination', name: 'Pagination', file: 'src/components/ui/pagination.tsx', category: '导航与菜单', note: '列表分页器' },
  { id: 'popover', name: 'Popover', file: 'src/components/ui/popover.tsx', category: '反馈与浮层', note: '点击浮层卡片' },
  { id: 'questionnaire', name: 'Questionnaire', file: 'src/components/ui/questionnaire.tsx', category: 'AI 与对话', note: 'AI 多步澄清问卷组件' },
  { id: 'resizable', name: 'Resizable', file: 'src/components/ui/resizable.tsx', category: '布局与容器', note: '可拖拽分栏面板' },
  { id: 'scroll-area', name: 'ScrollArea', file: 'src/components/ui/scroll-area.tsx', category: '布局与容器', note: '自定义细滚动条容器' },
  { id: 'sheet', name: 'Sheet', file: 'src/components/ui/sheet.tsx', category: '反馈与浮层', note: '侧边滑出抽屉面板' },
  { id: 'sidebar', name: 'Sidebar', file: 'src/components/ui/sidebar.tsx', category: '导航与菜单', note: '可折叠应用侧边栏体系' },
  { id: 'skeleton', name: 'Skeleton', file: 'src/components/ui/skeleton.tsx', category: '反馈与浮层', note: '加载骨架屏占位' },
  { id: 'spinner', name: 'Spinner', file: 'src/components/ui/spinner.tsx', category: '反馈与浮层', note: '加载指示器' },
  { id: 'switch', name: 'Switch', file: 'src/components/ui/switch.tsx', category: '表单与输入', note: '开关切换控件' },
  { id: 'toast', name: 'Toast', file: 'src/components/ui/toast.tsx', category: '反馈与浮层', note: '轻量操作反馈通知' },
  { id: 'toggle', name: 'Toggle', file: 'src/components/ui/toggle.tsx', category: '表单与输入', note: '单态切换按钮' },
  { id: 'toggle-group', name: 'ToggleGroup', file: 'src/components/ui/toggle-group.tsx', category: '表单与输入', note: '多选/单选切换按钮组' },
  { id: 'tooltip', name: 'Tooltip', file: 'src/components/ui/tooltip.tsx', category: '反馈与浮层', note: '悬停文字提示' },
  { id: 'trace', name: 'Trace', file: 'src/components/ui/trace.tsx', category: 'AI 与对话', note: 'Agent 执行链路与工具调用追踪' },
];
