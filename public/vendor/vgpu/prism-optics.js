// Extensions to the VGPU prism renderer. See ./LICENSE for the vendor license.
const MAX_SIDES = 8;
const PLANE_COUNT = MAX_SIDES + 2;
const triangleSides = 3;
const circleSegments = 72;
const degrees = Math.PI / 180;

export function sectionOf(scene) {
  return scene.circle ?? scene.polygon;
}

export function validateOpticalScene(scene) {
  const { polygon, circle, depth, beams } = scene;
  if (circle) {
    if (!Number.isFinite(circle.radius) || circle.radius <= .02) throw new RangeError('A cylinder needs a finite radius.');
  } else {
    validatePolygon(polygon);
  }
  if (depth.length !== 2 || !depth.every(Number.isFinite) || depth[1] - depth[0] < 0.025) {
    throw new RangeError('Prism depth must give the back and front Z positions.');
  }
  if (beams.length < 1 || beams.length > 3) throw new RangeError('A prism needs one to three beams.');
  for (const beam of beams) opticalLamp(sectionOf(scene), beam);
}

function validatePolygon(polygon) {
  if (!Array.isArray(polygon) || polygon.length < triangleSides || polygon.length > MAX_SIDES ||
      polygon.some(point => point.length !== 2 || !point.every(Number.isFinite))) {
    throw new RangeError('A prism needs three to eight finite XY vertices.');
  }
  for (let i = 0; i < polygon.length; i++) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[(i + 1) % polygon.length];
    if (polygon.some(([x, y], j) => j !== i && j !== (i + 1) % polygon.length &&
        (bx - ax) * (y - ay) - (by - ay) * (x - ax) <= 1e-5)) {
      throw new RangeError('Prism vertices must follow a strictly convex, counterclockwise outline.');
    }
  }
}

function projectionInterval(section, normal) {
  if (section.radius) return [-section.radius, section.radius];
  const outline = Array.isArray(section) ? section : [section.a, section.b, section.c];
  const projected = outline.map(([x, y]) => x * normal[0] + y * normal[1]);
  return [Math.min(...projected), Math.max(...projected)];
}

// A lamp uses either an absolute heading and lateral offset, or a face and
// an angle counterclockwise from its inward normal. Both describe world XY.
export function opticalLamp(section, beam) {
  const { edge, at, angle, heading, offset, width, power = 1 } = beam;
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(power) || power < 0) {
    throw new RangeError('A beam needs finite positive width and nonnegative power.');
  }
  if (heading !== undefined) {
    if (!Number.isFinite(heading) || !Number.isFinite(offset) || Math.abs(offset) >= 1) {
      throw new RangeError('A beam heading must be finite with an offset inside the profile.');
    }
    const direction = [Math.cos(heading * degrees), Math.sin(heading * degrees)];
    const normal = [-direction[1], direction[0]];
    const [min, max] = projectionInterval(section, normal);
    const shift = (min + max + offset * (max - min)) / 2;
    return {
      direction,
      center: [shift * normal[0] - 6.5 * direction[0], shift * normal[1] - 6.5 * direction[1]],
      beamHalfWidth: width / 2,
    };
  }
  const polygon = section;
  if (!Number.isInteger(edge) || edge < 0 || edge >= polygon.length ||
      !Number.isFinite(at) || at <= 0 || at >= 1 || !Number.isFinite(angle) || Math.abs(angle) >= 89) {
    throw new RangeError('A face-based beam needs an entry face, an interior position, and an angle.');
  }
  const [ax, ay] = polygon[edge];
  const [bx, by] = polygon[(edge + 1) % polygon.length];
  const radians = Math.atan2(bx - ax, ay - by) + angle * degrees;
  const direction = [Math.cos(radians), Math.sin(radians)];
  return {
    direction,
    center: [ax + (bx - ax) * at - 6.5 * direction[0], ay + (by - ay) * at - 6.5 * direction[1]],
    beamHalfWidth: width / 2,
  };
}

export function describeLamp(section, lamp, power = 1) {
  const [dx, dy] = lamp.direction;
  const normal = [-dy, dx];
  const [min, max] = projectionInterval(section, normal);
  const offset = (2 * (lamp.center[0] * normal[0] + lamp.center[1] * normal[1]) - min - max) / (max - min);
  return {
    heading: Math.atan2(dy, dx) / degrees,
    offset: Math.min(.99, Math.max(-.99, offset)),
    width: lamp.beamHalfWidth * 2,
    power,
  };
}

export function cylinderContour({ radius }) {
  return Array.from({ length: circleSegments }, (_, index) => {
    const theta = index / circleSegments * 2 * Math.PI;
    const normal = [Math.cos(theta), Math.sin(theta)];
    return { position: normal.map(value => value * radius), normal };
  });
}

export function circleHit({ radius }, [x, y], [dx, dy], minimum) {
  const projected = x * dx + y * dy;
  const discriminant = projected ** 2 - x ** 2 - y ** 2 + radius ** 2;
  if (discriminant < 0) return;
  const chord = Math.sqrt(discriminant);
  const entry = -projected - chord;
  const t = entry > minimum ? entry : -projected + chord;
  if (t <= minimum) return;
  return { t, normal: [(x + t * dx) / radius, (y + t * dy) / radius], edge: 0 };
}

export function polygonPlanes(planes) {
  const front = planes.at(-2);
  const back = planes.at(-1);
  const sides = planes.slice(0, -2);
  // The glass shaders keep their original front and back slots. Zero planes never intersect.
  return [...sides.slice(0, 3), front, back, ...sides.slice(3),
    ...Array.from({ length: MAX_SIDES - sides.length }, () => [0, 0, 0, 0])];
}

export function buildOpticalLights(runtime, config, buildLightMesh) {
  const section = sectionOf(runtime.opticalScene);
  const { beamFrames, lightVertices, lightVertexScratch, lightBeamScratch } = runtime;
  const count = lightBeamScratch.length;
  let first;
  for (const [index, beam] of beamFrames.entries()) {
    const record = buildLightMesh({ ...config, triangle: section, light: opticalLamp(section, beam) },
      lightBeamScratch, lightVertexScratch);
    first ??= record.stats;
    scaleBeamPower(lightBeamScratch, beam.power);
    lightVertices.set(lightBeamScratch, index * count);
  }
  return { vertices: lightVertices, stats: first };
}

export function scaleBeamPower(vertices, power = 1) {
  if (power === 1) return;
  for (let i = 2; i < vertices.length; i += 3) if (vertices[i] >= 0) vertices[i] *= power;
}

export function drawLightSection(pass, draw, layout, sourceCount, section) {
  const [first, count] = section === 'input' ? [0, layout.whiteVertices] :
    section === 'outgoing' ? [layout.outgoingFirstVertex, layout.outgoingVertices] :
      [layout.internalFirstVertex, layout.internalVertices];
  for (let source = 0; source < sourceCount; source++) {
    pass.draw(draw, { firstVertex: first + source * layout.vertexCount, vertices: count });
  }
}

function withWgsl(shader, wgsl, reflection = shader.reflection) {
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < wgsl.length; i++) {
    const code = wgsl.charCodeAt(i);
    hash = BigInt.asUintN(64, (hash ^ BigInt(code & 255)) * 0x100000001b3n);
    hash = BigInt.asUintN(64, (hash ^ BigInt(code >>> 8)) * 0x100000001b3n);
  }
  return { ...shader, wgsl, reflection, sourceChecksum: `fnv1a64-utf16le-v1:${hash.toString(16).padStart(16, '0')}` };
}

// Only key out the black wall at presentation. The optical passes still need
// black behind the glass, and the canvas expects premultiplied sRGB.
export function transparentPresentation(shader) {
  return withWgsl(shader, shader.wgsl.replace(
    `  if (reveal >= 1.0) { return presented; }
  return vec4f(mix(params.backgroundColor, presented.rgb, reveal), 1.0);`,
    `  let peak = max(max(presented.r, presented.g), presented.b);
  let neutral = min(min(presented.r, presented.g), presented.b);
  // Extra coverage for neutral glass keeps the facets visible on light themes.
  let alpha = saturate(peak + neutral);
  return vec4f(presented.rgb, alpha) * reveal;`,
  ));
}

// Dust is added after presentation, so it must contribute alpha as well as light.
export function transparentDust(shader) {
  return withWgsl(shader, shader.wgsl.replace(
    'return vec4f(lightColor * displayEnergy * in.opacity * reveal, 0.0);',
    'return vec4f(lightColor, 1.0) * (displayEnergy * in.opacity * reveal);',
  ));
}

const polygonShaders = new WeakMap();
const cylinderShaders = new WeakMap();

export function sceneGlassShader(shader, scene) {
  if (scene?.circle) return cylinderGlassShader(shader);
  return scene ? polygonGlassShader(shader) : shader;
}

function cylinderGlassShader(shader) {
  if (cylinderShaders.has(shader)) return cylinderShaders.get(shader);
  // The original buffer already provides the flat end planes. prismA.x is
  // unused by these glass passes and carries the radius for the curved wall.
  const wgsl = shader.wgsl.replace(/  for \(var index = 0u; index < 3u; index = index \+ 1u\) \{[\s\S]+?\n  \}/,
    loop => `  let radialSpeed = dot(direction.xy, direction.xy);
  let projection = dot(origin.xy, direction.xy);
  let radius = params.prismA.x;
  let discriminant = projection * projection - radialSpeed * (dot(origin.xy, origin.xy) - radius * radius);
  if (radialSpeed > 0.000001 && discriminant >= 0.0) {
    let distance = (-projection + sqrt(discriminant)) / radialSpeed;
    if (distance > 0.00001 && distance < nearest) {
      nearest = distance;
      ${loop.includes('planeIndex =') ? 'normal' : 'outwardNormal'} = vec3f(normalize(origin.xy + direction.xy * distance), 0.0);
      ${loop.includes('planeIndex =') ? 'planeIndex = 5u;' : ''}
    }
  }`);
  const result = withWgsl(shader, wgsl);
  cylinderShaders.set(shader, result);
  return result;
}

export function polygonGlassShader(shader) {
  if (polygonShaders.has(shader)) return polygonShaders.get(shader);
  const wgsl = shader.wgsl
    .replace('prismPlanes: array<vec4f, 5>', `prismPlanes: array<vec4f, ${PLANE_COUNT}>`)
    .replace('index < 3u; index = index + 1u) {', `index < ${PLANE_COUNT}u; index = index + 1u) {\n    if (index == 3u || index == 4u) { continue; }`);
  const reflection = structuredClone(shader.reflection);
  const resizeArrayType = type => { type.count = PLANE_COUNT; type.countExpression = String(PLANE_COUNT); };
  for (const struct of reflection.structs) {
    const planes = struct.members.find(member => member.name === 'prismPlanes');
    if (planes) resizeArrayType(planes.type);
  }
  const binding = reflection.bindings.find(binding => binding.name === 'params');
  resizeArrayType(binding.struct.members.find(member => member.name === 'prismPlanes').type);
  for (const layout of [binding.layout, ...reflection.hostShareableLayouts]) {
    const planes = layout.members?.find(member => member.name === 'prismPlanes');
    if (!planes) continue;
    planes.size = planes.layout.size = PLANE_COUNT * planes.layout.stride;
    resizeArrayType(planes.type);
    resizeArrayType(planes.layout.type);
    layout.size = planes.offset + planes.size;
  }
  binding.bindingLayout.buffer.minBindingSize = binding.layout.size;
  const result = withWgsl(shader, wgsl, reflection);
  polygonShaders.set(shader, result);
  return result;
}

const multiLightShaders = new WeakMap();

export function multiLightShader(shader) {
  if (multiLightShaders.has(shader)) return multiLightShaders.get(shader);
  // Draw each beam with the unmodified single-beam vertex layout and a different buffer range.
  const wgsl = shader.wgsl
    .replace('@builtin(vertex_index) vertexIndex: u32', '@builtin(vertex_index) globalVertexIndex: u32')
    .replace(/(fn vs_main\([\s\S]+?\{)/, `$1
  let verticesPerBeam = 6u * (scene.lightWhiteQuads + scene.lightInternalQuads + (scene.lightSpectralSamples - 1u) * scene.lightBeamSlices);
  let vertexIndex = globalVertexIndex % verticesPerBeam;`);
  const result = withWgsl(shader, wgsl);
  multiLightShaders.set(shader, result);
  return result;
}
