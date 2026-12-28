export type ComponentSample = {
  components: readonly string[];
  source?: string;
};

export type ComparisonSample = {
  id: string;
  label: string;
  group: string;
  variants: Record<string, ComponentSample>;
};

const sample = (components: readonly string[], source?: string): ComponentSample => ({ components, source });

function nativeField(field: string) {
  return `root = Stack([Form("component-demo", Buttons([Button("确认", @ToAssistant("确认"))]), [${field}])])`;
}

export function comparisonSamples(origin: string): ComparisonSample[] {
  const image = JSON.stringify(new URL('/assets/landing/workflow-merchant-daylight.webp', origin).href);
  const chartRows = '[{shot: "街角", seconds: 3}, {shot: "咖啡馆", seconds: 8}, {shot: "片尾", seconds: 4}]';
  const labels = '["街角", "咖啡馆", "片尾"]';
  const duration = '[3, 8, 4]';
  const timeCharts = [
    { id: 'chart', label: '柱状图', kind: 'bar', component: 'BarChart', variant: 'grouped' },
    { id: 'line-chart', label: '折线图', kind: 'line', component: 'LineChart', variant: 'linear' },
    { id: 'area-chart', label: '面积图', kind: 'area', component: 'AreaChart', variant: 'linear' },
  ];
  const entries: ComparisonSample[] = [
    {
      id: 'generation-confirmation', label: '生成确认卡', group: '创作流程',
      variants: {
        intelligent: sample(['GenerationConfirmation'], 'root = Col([GenerationConfirmation("生成「城市晨光」", [{label: "时长", value: "15 秒"}, {label: "画幅", value: "16:9"}, {label: "输入", value: "参考图与分镜提示词"}])])'),
      },
    },
    {
      id: 'storyboard-choice', label: '分镜选择卡', group: '创作流程',
      variants: {
        intelligent: sample(['StoryboardChoice'], 'root = Col([StoryboardChoice("选择开场分镜", [{label: "街角晨光", value: "3 秒 · 固定机位"}, {label: "咖啡馆外景", value: "4 秒 · 缓慢推进"}, {label: "窗边细节", value: "3 秒 · 近景横移"}])])'),
      },
    },
    {
      id: 'job-progress', label: '任务进度卡', group: '创作流程',
      variants: {
        intelligent: sample(['JobProgress'], 'root = Col([JobProgress("视频生成", ["整理参考素材", "生成镜头片段", "合成短片"])])'),
      },
    },
    {
      id: 'buttons', label: '按钮', group: '交互控件',
      variants: {
        intelligent: sample(['Button'], 'root = Col([Row([Button("确认", @ToAssistant("确认"), "solid"), Button("取消", @ToAssistant("取消"), "outline"), Button("了解更多", @ToAssistant("了解更多"), "ghost")], 2, null, null, true)])'),
        native: sample(['Button', 'Buttons'], 'root = Stack([Buttons([Button("确认", @ToAssistant("确认"), "primary"), Button("取消", @ToAssistant("取消"), "secondary"), Button("了解更多", @ToAssistant("了解更多"), "tertiary")])])'),
      },
    },
    {
      id: 'icon-button', label: '图标按钮', group: '交互控件',
      variants: {
        intelligent: sample(['IconButton'], 'root = Col([IconButton("copy", @ToAssistant("复制"), "复制", "outline")])'),
        native: sample(['IconButton'], 'root = Stack([IconButton("复制", Icon("copy"), @ToAssistant("复制"), "secondary", "medium", "circle")])'),
      },
    },
    {
      id: 'card', label: '卡片', group: '布局与内容',
      variants: {
        intelligent: sample(['Card'], 'root = Col([Card([Title("创意短片"), Text("城市晨光 · 15 秒"), Badge("待审核", "info")])])'),
        native: sample(['Card', 'CardHeader'], 'root = Stack([Card([CardHeader("创意短片", "城市晨光 · 15 秒"), Tag("待审核", null, "sm", "info")])])'),
      },
    },
    {
      id: 'layout', label: '行列布局', group: '布局与内容',
      variants: {
        intelligent: sample(['Col', 'Row', 'Box', 'Grid', 'Spacer'], 'root = Col([Title("制作节奏"), Row([Card([Text("开场"), Caption("3 秒")]), Card([Text("展开"), Caption("8 秒")]), Card([Text("收尾"), Caption("4 秒")])], 2, "stretch")], 3)'),
        native: sample(['Stack'], 'root = Stack([TextContent("制作节奏", "large-heavy"), Stack([Card([TextContent("开场"), TextContent("3 秒", "small")]), Card([TextContent("展开"), TextContent("8 秒", "small")]), Card([TextContent("收尾"), TextContent("4 秒", "small")])], "row", "s", "stretch")], "column", "m")'),
      },
    },
    {
      id: 'text', label: '标题与文字', group: '布局与内容',
      variants: {
        intelligent: sample(['Title', 'Text', 'Caption', 'Label'], 'root = Col([Title("城市晨光", "lg"), Text("用三个镜头呈现清晨的街道。"), Caption("样片说明 · 15 秒")], 2)'),
        native: sample(['TextContent', 'InlineHeader', 'Label', 'Text'], 'root = Stack([TextContent("城市晨光", "large-heavy"), TextContent("用三个镜头呈现清晨的街道。"), TextContent("样片说明 · 15 秒", "small")], "column", "s")'),
      },
    },
    {
      id: 'badge', label: '状态标签', group: '布局与内容',
      variants: {
        intelligent: sample(['Badge'], 'root = Col([Row([Badge("已完成", "success"), Badge("待审核", "warning"), Badge("草稿", "neutral")], 2)])'),
        native: sample(['Tag', 'TagBlock'], 'root = Stack([Tag("已完成", null, "sm", "success"), Tag("待审核", null, "sm", "warning"), Tag("草稿", null, "sm", "neutral")], "row", "s")'),
      },
    },
    {
      id: 'divider', label: '分隔线', group: '布局与内容',
      variants: {
        intelligent: sample(['Divider'], 'root = Col([Text("参考素材"), Divider(), Text("生成结果")], 3)'),
        native: sample(['Separator'], 'root = Stack([TextContent("参考素材"), Separator("horizontal"), TextContent("生成结果")], "column", "m")'),
      },
    },
    {
      id: 'list', label: '列表', group: '布局与内容',
      variants: {
        intelligent: sample(['List', 'ListItem'], 'root = Col([List([ListItem("采集参考", "选取三张街景"), ListItem("制作分镜", "设定场景与节奏"), ListItem("导出样片", "检查片尾和字幕")])])'),
        native: sample(['ListBlock', 'ListItem'], 'root = Stack([ListBlock([ListItem("采集参考", "选取三张街景"), ListItem("制作分镜", "设定场景与节奏"), ListItem("导出样片", "检查片尾和字幕")], "number")])'),
      },
    },
    {
      id: 'markdown', label: '富文本', group: '布局与内容',
      variants: {
        intelligent: sample(['Markdown'], 'root = Col([Markdown("### 制作说明\\n使用 **清晨街景** 作为参考。\\n- 参考时长 15 秒\\n- 保留环境声")])'),
        native: sample(['MarkDownRenderer'], 'root = Stack([MarkDownRenderer("### 制作说明\\n使用 **清晨街景** 作为参考。\\n- 参考时长 15 秒\\n- 保留环境声", "clear")])'),
      },
    },
    {
      id: 'code', label: '代码块', group: '布局与内容',
      variants: {
        intelligent: sample(['Code'], 'root = Col([Code("const duration = 15", "javascript")])'),
        native: sample(['CodeBlock'], 'root = Stack([CodeBlock("javascript", "const duration = 15")])'),
      },
    },
    {
      id: 'image', label: '图片', group: '媒体与可视化',
      variants: {
        intelligent: sample(['Image'], `root = Col([Image(${image}, "咖啡馆参考图", 1.5)])`),
        native: sample(['Image', 'ImageBlock', 'ImageGallery'], `root = Stack([Image("咖啡馆参考图", ${image})])`),
      },
    },
    {
      id: 'carousel', label: '轮播', group: '布局与内容',
      variants: {
        intelligent: sample(['Carousel'], 'root = Col([Carousel([Card([Title("开场"), Text("3 秒")]), Card([Title("展开"), Text("8 秒")]), Card([Title("收尾"), Text("4 秒")])], 150)])'),
        native: sample(['Carousel'], 'root = Stack([Carousel([[CardHeader("开场", "3 秒")], [CardHeader("展开", "8 秒")], [CardHeader("收尾", "4 秒")]])])'),
      },
    },
    {
      id: 'table', label: '表格', group: '数据展示',
      variants: {
        intelligent: sample(['Table'], 'root = Col([Table(["镜头", "时长"], [["街角", "3 秒"], ["咖啡馆", "8 秒"], ["片尾", "4 秒"]])])'),
        native: sample(['Table', 'Col'], 'root = Stack([Table([Col("镜头", ["街角", "咖啡馆", "片尾"]), Col("时长", ["3 秒", "8 秒", "4 秒"])])])'),
      },
    },
    ...timeCharts.map(({ id, label, kind, component, variant }) => ({
      id, label, group: '数据展示',
      variants: {
        intelligent: sample(['Chart'], `root = Col([Chart("${kind}", ${chartRows}, "shot", ["seconds"], null, null, false, 220)])`),
        native: sample(id === 'chart' ? [component, 'Series'] : [component], `root = Stack([${component}(${labels}, [Series("seconds", ${duration})], "${variant}", null, null, 220)])`),
      },
    })),
    {
      id: 'donut-chart', label: '环形图', group: '数据展示',
      variants: {
        intelligent: sample(['Chart'], `root = Col([Chart("donut", ${chartRows}, "shot", ["seconds"], null, null, false, 220)])`),
        native: sample(['PieChart', 'Slice'], `root = Stack([PieChart(${labels}, ${duration}, "donut")])`),
      },
    },
    {
      id: 'scatter-chart', label: '散点图', group: '数据展示',
      variants: {
        intelligent: sample(['Chart'], 'root = Col([Chart("scatter", [{order: 1, seconds: 3}, {order: 2, seconds: 8}, {order: 3, seconds: 4}], "order", ["seconds"], null, null, false, 220)])'),
        native: sample(['ScatterChart', 'ScatterSeries', 'Point'], 'root = Stack([ScatterChart([ScatterSeries("镜头", [Point(1, 3), Point(2, 8), Point(3, 4)])], "顺序", "时长（秒）")])'),
      },
    },
    {
      id: 'input', label: '文本输入', group: '交互控件',
      variants: {
        intelligent: sample(['Input', 'TextArea'], 'root = Col([Input($title, "项目名称", "text", "输入项目名称"), TextArea($note, "制作备注", "输入制作备注", 3)])\n$title = "城市晨光"\n$note = ""'),
        native: sample(['Input', 'TextArea'], nativeField('FormControl("项目名称", Input("title", "输入项目名称", "text", null, "城市晨光")), FormControl("制作备注", TextArea("note", "输入制作备注", 3))')),
      },
    },
    {
      id: 'select', label: '下拉选择', group: '交互控件',
      variants: {
        intelligent: sample(['Select'], 'root = Col([Select($format, ["16:9", "9:16", "1:1"], "画幅")])\n$format = "16:9"'),
        native: sample(['Select', 'SelectItem'], nativeField('FormControl("画幅", Select("format", [SelectItem("16:9", "16:9"), SelectItem("9:16", "9:16"), SelectItem("1:1", "1:1")], "选择画幅", null, "16:9"))')),
      },
    },
    {
      id: 'checkbox', label: '复选框', group: '交互控件',
      variants: {
        intelligent: sample(['Checkbox'], 'root = Col([Checkbox($captions, "添加字幕"), Checkbox($ambience, "保留环境声")], 2)\n$captions = true\n$ambience = false'),
        native: sample(['CheckBoxGroup', 'CheckBoxItem'], nativeField('FormControl("音画选项", CheckBoxGroup("options", [CheckBoxItem("添加字幕", "", "captions", true), CheckBoxItem("保留环境声", "", "ambience", false)]))')),
      },
    },
    {
      id: 'radio', label: '单选组', group: '交互控件',
      variants: {
        intelligent: sample(['RadioGroup'], 'root = Col([RadioGroup($tone, ["纪实", "明快", "安静"], "叙事风格", "list")])\n$tone = "纪实"'),
        native: sample(['RadioGroup', 'RadioItem'], nativeField('FormControl("叙事风格", RadioGroup("tone", [RadioItem("纪实", "", "纪实"), RadioItem("明快", "", "明快"), RadioItem("安静", "", "安静")], "纪实"))')),
      },
    },
    {
      id: 'slider', label: '滑块', group: '交互控件',
      variants: {
        intelligent: sample(['Slider'], 'root = Col([Slider($duration, 5, 30, 1, "样片时长", "秒")])\n$duration = 15'),
        native: sample(['Slider'], nativeField('Slider("duration", "continuous", 5, 30, 1, [15], "样片时长")')),
      },
    },
    {
      id: 'date', label: '日期选择', group: '交互控件',
      variants: {
        intelligent: sample(['DatePicker'], 'root = Col([DatePicker($date, "交付日期")])\n$date = ""'),
        native: sample(['DatePicker'], nativeField('FormControl("交付日期", DatePicker("date", "single"))')),
      },
    },
    {
      id: 'form', label: '表单', group: '交互控件',
      variants: {
        intelligent: sample(['Form'], 'root = Col([Form([Input($title, "项目名称", "text"), Button("保存", @ToAssistant("保存"), "solid")])])\n$title = "城市晨光"'),
        native: sample(['Form', 'FormControl'], 'root = Stack([Form("project", Buttons([Button("保存", @ToAssistant("保存"), "primary")]), [FormControl("项目名称", Input("title", "", "text", null, "城市晨光"))])])'),
      },
    },
    {
      id: 'pronunciation', label: '英美发音', group: '媒体与可视化',
      variants: {
        intelligent: sample(['Pronunciation']),
      },
    },
  ];
  for (const { variants } of entries) {
    if (!variants.intelligent) continue;
    variants.shadcn ??= variants.intelligent;
    variants['assistant-ui'] ??= variants.intelligent;
  }
  return entries;
}

export function supplementalExamples(origin: string): Record<string, string[]> {
  const image = JSON.stringify(new URL('/assets/landing/workflow-merchant-daylight.webp', origin).href);
  const video = JSON.stringify(new URL('/assets/landing/v2/tool-create.mp4', origin).href);
  const intelligent = [`root = Col([Video(${video}, "创作样片")])`];
  return {
    intelligent,
    shadcn: intelligent,
    'assistant-ui': intelligent,
    native: [
      'root = Stack([TextCallout("info", "制作说明", "保留现场环境声。")])',
      'root = Stack([RadarChart(["节奏", "画面", "声音"], [Series("样片", [8, 9, 7])])])',
      'root = Stack([HorizontalBarChart(["街角", "咖啡馆", "片尾"], [Series("时长", [3, 8, 4])], "grouped")])',
      'root = Stack([RadialChart(["街角", "咖啡馆", "片尾"], [15, 40, 20])])',
      'root = Stack([SingleStackedBarChart(["开场", "展开", "收尾"], [3, 8, 4])])',
      nativeField('SwitchGroup("audio", [SwitchItem("保留环境声", "", "ambience", true), SwitchItem("添加旁白", "", "voice", false)])'),
      'root = Stack([Accordion([AccordionItem("references", "参考素材", [TextContent("清晨的城市街景")]), AccordionItem("export", "导出设置", [TextContent("16:9 · 1080p")])])])',
      'root = Stack([Steps([StepsItem("采集参考", "选取三张街景。"), StepsItem("制作分镜", "确定顺序和时长。"), StepsItem("导出", "检查声音和字幕。")])])',
      'root = Stack([EntityList([{left: "街角", right: "3 秒"}, {left: "咖啡馆", right: "8 秒"}], "default", {left: "镜头", right: "时长"}, {left: "合计", right: "11 秒"})])',
      `root = Stack([ImageText(${image}, "咖啡馆", "城市晨光", "15 秒样片"), ImageTextLarge(${image}, "咖啡馆", "拍摄参考", "自然晨光")])`,
      'root = Stack([MetricIndicatorWithStrikethrough("15 秒", "样片时长", "20 秒")])',
      'root = Stack([OverviewCardBlock([OverviewCardItem("duration", IconText(Icon("clock"), "neutral", "m", "样片时长"), MetricIndicatorInline("15 秒", "三段镜头"))], "grid")])',
      `root = Stack([ContextCardBlock([ContextCardItem("sample", "城市晨光", "以咖啡馆为参考", "gray", ${image}, "咖啡馆")], "grid")])`,
      `root = Stack([VisualCardBlock([VisualCardItem(BoldText("text", "城市晨光", "咖啡馆参考"), "sample", ${image}, Tag("参考图", null, "sm", "info"), "咖啡馆")], "grid")])`,
      'root = Stack([Button("查看交付设置", @Set($open, true)), Modal("交付设置", $open, [TextContent("16:9 · 1080p")])])\n$open = false',
    ],
  };
}
