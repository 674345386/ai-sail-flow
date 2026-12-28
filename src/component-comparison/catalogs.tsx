import { createLibrary, createParser, type Renderer } from '@openuidev/react-lang';
import { openuiLibrary } from '@openuidev/react-ui/genui-lib';
import { openuiExamples } from '@openuidev/react-ui/genui-lib/prompt-options';
import { ThemeProvider, type Theme } from '@openuidev/react-ui';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import { componentNotes } from '../component-library-demo-data';
import { programs } from '../intelligent-ui/gallery/programs';
import { toolPrograms } from '../intelligent-ui/gallery/tool-programs';
import { compositionPrograms } from '../intelligent-ui/gallery/composition-programs';
import { actions } from '../intelligent-ui/actions';
import { functions } from '../intelligent-ui/functions';
import { baseComponentGroups, baseComponents } from '../intelligent-ui/library';
import { creativePreviewComponents } from './creative-components';
import type { ComparisonStyle } from './preferences';
import { comparisonSamples, supplementalExamples } from './samples';
import { assistantPreviewLibrary } from './assistant-preview';
import { shadcnPreviewLibrary } from './shadcn-kit';

type SurfaceProps = { children: ReactNode; style?: ComparisonStyle };

export type ComparisonCatalog = {
  id: string;
  label: string;
  packageLabel: string;
  library: ComponentProps<typeof Renderer>['library'];
  examples: readonly string[];
  groups: Readonly<Record<string, string>>;
  Surface: ComponentType<SurfaceProps>;
};

export type ComparisonVariant = {
  components: readonly string[];
  source?: string;
  paired: boolean;
};

export type ComparisonType = {
  id: string;
  label: string;
  group: string;
  variants: Record<string, ComparisonVariant>;
};

const intelligentPreviewLibrary = createLibrary({
  root: 'Col',
  components: [...baseComponents, ...creativePreviewComponents],
  functions,
  actions,
  componentGroups: [
    ...baseComponentGroups,
    { name: '创作流程', components: creativePreviewComponents.map(component => component.name) },
  ],
});

const intelligentGroups = {
  Layout: '布局与内容',
  Text: '布局与内容',
  Inputs: '交互控件',
  'Media and data': '媒体与可视化',
  Play: '媒体与可视化',
  Drawing: '媒体与可视化',
} as const;

const intelligentExamples = [...programs, ...toolPrograms, ...compositionPrograms].map(program => program.code);

const nativeLightThemes: Partial<Record<ComparisonStyle, Theme>> = {
  compact: {
    spaceXs: '4px', spaceS: '6px', spaceM: '10px', spaceL: '14px',
    radiusS: '4px', radiusM: '6px', radiusL: '8px', radiusXl: '10px',
  },
  warm: {
    background: '#fbf7ef', foreground: '#fffaf2', popoverBackground: '#fffaf2',
    sunk: '#f1e9dc', highlight: '#eee2d1', borderDefault: '#ddd0be',
    textNeutralPrimary: '#332c25', textNeutralSecondary: '#685b4d',
    interactiveAccentDefault: '#49392d', interactiveAccentHover: '#5b4737', interactiveAccentPressed: '#33271f',
  },
};

export const comparisonCatalogs: readonly ComparisonCatalog[] = [
  {
    id: 'intelligent',
    label: 'Open Intelligent UI',
    packageLabel: 'Creative Lab 组件库',
    library: intelligentPreviewLibrary,
    examples: intelligentExamples,
    groups: intelligentGroups,
    Surface: ({ children, style = 'original' }) => (
      <div className="lab-compare-intelligent intelligent-ui-surface" data-theme={style === 'original' ? 'light' : style}>{children}</div>
    ),
  },
  {
    id: 'shadcn',
    label: 'shadcn/ui',
    packageLabel: 'ui.shadcn.com · base-nova (63 官方组件)',
    library: shadcnPreviewLibrary,
    examples: intelligentExamples,
    groups: intelligentGroups,
    Surface: ({ children, style = 'original' }) => (
      <div
        className={`lab-compare-shadcn intelligent-ui-surface${style === 'dark' ? ' dark' : ''}`}
        data-ui-kit="shadcn"
        data-theme={style === 'original' ? 'light' : style}
      >
        {children}
      </div>
    ),
  },
  {
    id: 'assistant-ui',
    label: 'assistant-ui Elements',
    packageLabel: 'assistant-ui Elements · Generative UI',
    library: assistantPreviewLibrary,
    examples: intelligentExamples,
    groups: intelligentGroups,
    Surface: ({ children, style = 'original' }) => (
      <div className="lab-compare-intelligent intelligent-ui-surface" data-ui-kit="assistant-ui" data-theme={style === 'original' ? 'light' : style}>
        {children}
      </div>
    ),
  },
  {
    id: 'native',
    label: '原生 OpenUI',
    packageLabel: '@openuidev/react-ui 0.18.1',
    library: openuiLibrary,
    examples: openuiExamples.map(example => example.slice(example.indexOf('\n\n') + 2)),
    groups: { Layout: '布局与内容', Content: '布局与内容', Tables: '数据展示', 'Charts (2D)': '数据展示', 'Charts (1D)': '数据展示', 'Charts (Scatter)': '数据展示', Forms: '交互控件', Buttons: '交互控件', 'Data Display': '布局与内容', Cards: '布局与内容' },
    Surface: ({ children, style = 'original' }) => (
      <ThemeProvider cssSelector=".lab-compare-openui" mode={style === 'dark' ? 'dark' : 'light'} lightTheme={nativeLightThemes[style]}>
        <div className="lab-compare-openui" data-theme={style}>{children}</div>
      </ThemeProvider>
    ),
  },
];

function indexExamples(catalog: ComparisonCatalog, sources: readonly string[]) {
  const parser = createParser(catalog.library.toJSONSchema());
  const index = new Map<string, string>();
  for (const source of [...sources].sort((a, b) => a.length - b.length)) {
    const names = [...source.matchAll(/\b([A-Z]\w*)\s*\(/g)].map(match => match[1])
      .filter(name => Object.hasOwn(catalog.library.components, name) && !index.has(name));
    if (!names.length) continue;
    const parsed = parser.parse(source);
    if (!parsed.root || parsed.meta.incomplete || parsed.meta.errors.length) continue;
    for (const name of names) index.set(name, source);
  }
  return index;
}

// Align known equivalents by purpose. The complete registry still includes
// standalone components, chart helpers and components added by a later release.
export function createComparisonTypes(origin: string, catalogs = comparisonCatalogs): ComparisonType[] {
  const samples = comparisonSamples(origin);
  const supplemental = supplementalExamples(origin);
  const types = new Map<string, ComparisonType>(samples.map(({ id, label, group }) => [id, { id, label, group, variants: {} }]));

  for (const catalog of catalogs) {
    const explicitSources = samples.flatMap(({ variants }) => variants[catalog.id]?.source ?? []);
    const examples = indexExamples(catalog, [...catalog.examples, ...(supplemental[catalog.id] ?? []), ...explicitSources]);
    const assigned = new Set<string>();

    for (const { id, variants } of samples) {
      const variant = variants[catalog.id];
      if (!variant) continue;
      const components = variant.components.filter(name => Object.hasOwn(catalog.library.components, name));
      if (!components.length) continue;
      for (const name of components) assigned.add(name);
      types.get(id)!.variants[catalog.id] = {
        components,
        source: variant.source ?? components.map(name => examples.get(name)).find(Boolean),
        paired: Boolean(variant.source),
      };
    }

    const groups = new Map((catalog.library.componentGroups ?? []).flatMap(group =>
      group.components.map(name => [name, catalog.groups[group.name] ?? group.name] as const)));
    for (const name of Object.keys(catalog.library.components)) {
      if (assigned.has(name)) continue;
      const group = groups.get(name) ?? '其他';
      // Names that belong to different groups need separate comparisons.
      const sharedKey = `component:${name}`;
      const existing = types.get(sharedKey);
      const key = existing && existing.group !== group ? `component:${catalog.id}:${name}` : sharedKey;
      const type = types.get(key) ?? { id: key, label: name, group, variants: {} };
      type.variants[catalog.id] = { components: [name], source: examples.get(name), paired: false };
      types.set(key, type);
    }
  }
  return [...types.values()].filter(type => Object.keys(type.variants).length);
}

export function matchesComparisonSearch(type: ComparisonType, query: string) {
  const names = Object.values(type.variants).flatMap(variant => variant.components);
  const text = [type.label, type.group, ...names, ...names.map(name => componentNotes[name] ?? '')].join(' ');
  return query.trim().toLowerCase().split(/\s+/).every(term => text.toLowerCase().includes(term));
}
