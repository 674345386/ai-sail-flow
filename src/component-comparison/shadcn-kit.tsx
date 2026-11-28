import { createLibrary, defineComponent } from '@openuidev/react-lang';
import { actions } from '../intelligent-ui/actions';
import { functions } from '../intelligent-ui/functions';
import { baseComponentGroups, baseComponents } from '../intelligent-ui/library';
import { creativePreviewComponents } from './creative-components';
import './shadcn.css';

type AnyComponent = (typeof baseComponents)[number];

// Primitives that must render directly inside SVG, Map, UL, or Portal trees
// without an intervening HTML wrapper element.
const UNWRAPPED_COMPONENT_NAMES = new Set([
  'Circle',
  'Ellipse',
  'Rect',
  'Line',
  'Path',
  'Polyline',
  'Polygon',
  'G',
  'SvgText',
  'MapMarker',
  'ListItem',
  'Celebration',
]);

/**
 * Wraps an OpenUI component so its direct rendered root receives the
 * `data-ui-kit="shadcn"` styling scope without leaking into nested child
 * components that may be overridden to another kit.
 */
export function wrapWithUiKit<T extends AnyComponent>(source: T, kit: 'intelligent' | 'shadcn'): T {
  if (UNWRAPPED_COMPONENT_NAMES.has(source.name)) return source;
  const Inner = source.component;
  return defineComponent({
    name: source.name,
    props: source.props,
    description: source.description,
    component: function ScopedKitComponent(ctx) {
      return (
        <div className="iui-kit-slot" data-ui-kit={kit}>
          <Inner {...ctx} />
        </div>
      );
    },
  }) as unknown as T;
}

export const shadcnBaseComponents = baseComponents.map(component => wrapWithUiKit(component, 'shadcn'));
export const shadcnCreativeComponents = creativePreviewComponents.map(component =>
  wrapWithUiKit(component as unknown as AnyComponent, 'shadcn'),
);

export const shadcnRuntimeLibrary = createLibrary({
  root: 'Col',
  components: shadcnBaseComponents,
  functions,
  actions,
  componentGroups: baseComponentGroups,
});

export const shadcnPreviewLibrary = createLibrary({
  root: 'Col',
  components: [...shadcnBaseComponents, ...shadcnCreativeComponents],
  functions,
  actions,
  componentGroups: [
    ...baseComponentGroups,
    { name: '创作流程', components: creativePreviewComponents.map(component => component.name) },
  ],
});

const intelligentByName = new Map(baseComponents.map(component => [component.name, component]));
const shadcnByName = new Map(shadcnBaseComponents.map(component => [component.name, component]));

export function buildMixedRuntimeLibrary(
  defaultCatalog: string,
  componentOverrides: Readonly<Record<string, string>>,
) {
  const baseKit = defaultCatalog === 'shadcn' ? 'shadcn' : 'intelligent';
  const overrideEntries = Object.entries(componentOverrides);
  if (!overrideEntries.length) {
    return baseKit === 'shadcn'
      ? shadcnRuntimeLibrary
      : createLibrary({
          root: 'Col',
          components: baseComponents,
          functions,
          actions,
          componentGroups: baseComponentGroups,
        });
  }
  const mixedComponents = baseComponents.map(component => {
    const kit = componentOverrides[component.name] === 'shadcn'
      ? 'shadcn'
      : componentOverrides[component.name] === 'intelligent'
        ? 'intelligent'
        : baseKit;
    return (kit === 'shadcn' ? shadcnByName.get(component.name) : intelligentByName.get(component.name)) ?? component;
  });
  return createLibrary({
    root: 'Col',
    components: mixedComponents,
    functions,
    actions,
    componentGroups: baseComponentGroups,
  });
}
