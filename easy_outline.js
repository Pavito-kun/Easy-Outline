// Easy Outline 1.3.0 — Por Pavito — MIT — Archivo instalable. Generado con npm run build.
(function () {
'use strict';
/* Original implementation. Pure geometry: no Blockbench or DOM dependencies. */
function createOutlineEngine() {
  const EPS = 1e-7;
  const DIRECTIONS = [
    {axis: 0, sign: -1, face: 'east', original: 'west'},
    {axis: 0, sign: 1, face: 'west', original: 'east'},
    {axis: 1, sign: -1, face: 'up', original: 'down'},
    {axis: 1, sign: 1, face: 'down', original: 'up'},
    {axis: 2, sign: -1, face: 'south', original: 'north'},
    {axis: 2, sign: 1, face: 'north', original: 'south'}
  ];
  const round = n => Math.round(n * 1e8) / 1e8;
  function bounds(source, thickness, sides = []) {
    const lo = [], hi = [];
    const padding = side => !sides.length || sides.includes(side) ? thickness : 0;
    for (let a = 0; a < 3; a++) {
      const f = source.from[a], t = source.to[a];
      const stretch = source.stretch?.[a] ?? 1;
      if (![f, t, stretch, source.inflate ?? 0].every(Number.isFinite) || t < f || stretch <= 0) {
        throw new Error('Hay un cubo invertido o con escala no válida. Selecciona solo los cubos originales.');
      }
      const center = (f + t) / 2;
      const half = ((t - f) / 2 + (source.inflate || 0)) * stretch;
      if (half < 0) throw new Error('Un cubo tiene una inflación que invierte su volumen.');
      lo[a] = round(center - half - padding(DIRECTIONS[2 * a].original));
      hi[a] = round(center + half + padding(DIRECTIONS[2 * a + 1].original));
    }
    return {lo, hi};
  }
  function transformKey(source) {
    const rotation = source.rotation || [0, 0, 0];
    const rotated = rotation.some(n => Math.abs(n) > EPS);
    return JSON.stringify([source.parent || 'root', rotation, rotated ? source.origin : [], !!source.rescale]);
  }
  // Rectangle minus rectangle, in disjoint strips. Exact clipping preserves holes.
  function subtract(rect, cut) {
    const x0 = Math.max(rect[0], cut[0]), y0 = Math.max(rect[1], cut[1]);
    const x1 = Math.min(rect[2], cut[2]), y1 = Math.min(rect[3], cut[3]);
    if (x1 - x0 <= EPS || y1 - y0 <= EPS) return [rect];
    return [
      [rect[0], rect[1], x0, rect[3]], [x1, rect[1], rect[2], rect[3]],
      [x0, rect[1], x1, y0], [x0, y1, x1, rect[3]]
    ].filter(r => r[2] - r[0] > EPS && r[3] - r[1] > EPS);
  }
  function shareSurface(a, b) {
    let overlappingAxes = 0;
    for (let axis = 0; axis < 3; axis++) {
      const span = Math.min(a.hi[axis], b.hi[axis]) - Math.max(a.lo[axis], b.lo[axis]);
      if (span < -EPS) return false;
      if (span > EPS) overlappingAxes++;
    }
    return overlappingAxes >= 2;
  }
  function plan(sources, options = {}) {
    const thickness = Number(options.thickness ?? 0.25);
    if (!Number.isFinite(thickness) || thickness < 0.005 || thickness > 8) {
      throw new Error('El grosor debe estar entre 0.005 y 8 unidades.');
    }
    if (!sources.length) throw new Error('No hay cubos para crear el contorno.');
    if (sources.length > 1000) throw new Error('Selecciona un máximo de 1000 cubos por operación.');
    const boxes = sources.map((s, i) => ({...bounds(s, thickness, options.sides), source: s, index: i,
      key: transformKey(s), closed: !s.faces || DIRECTIONS.every(d => s.faces[d.original] !== false)}));
    const output = [];
    let clippedFaces = 0;
    const groups = new Map();
    for (const box of boxes) {
      if (!groups.has(box.key)) groups.set(box.key, []);
      groups.get(box.key).push(box);
    }
    for (const box of boxes) {
      const peers = options.clean !== false && box.closed
        ? groups.get(box.key).filter(b => b !== box && b.closed && shareSurface(box, b)) : [];
      const active = DIRECTIONS.filter(d => box.source.faces?.[d.original] !== false);
      if (!peers.length) {
        output.push({source: box.source.id, from: box.hi.slice(), to: box.lo.slice(), faces: active.map(d => d.face)});
      } else {
        for (const d of active) {
          const axes = [0, 1, 2].filter(a => a !== d.axis);
          const [u, v] = axes;
          const p = d.sign > 0 ? box.hi[d.axis] : box.lo[d.axis];
          let rects = [[box.lo[u], box.lo[v], box.hi[u], box.hi[v]]];
          for (const peer of peers) {
            // A coplanar duplicate belongs to the first source only. The other
            // boundary must cover the outward side, not merely touch from inside.
            const inside = d.sign > 0 ? peer.lo[d.axis] <= p + EPS && peer.hi[d.axis] > p + EPS
              : peer.hi[d.axis] >= p - EPS && peer.lo[d.axis] < p - EPS;
            const coplanar = Math.abs((d.sign > 0 ? peer.hi[d.axis] : peer.lo[d.axis]) - p) < EPS;
            if (!inside && !(coplanar && peer.index < box.index)) continue;
            rects = rects.flatMap(r => subtract(r, [peer.lo[u], peer.lo[v], peer.hi[u], peer.hi[v]]));
            if (rects.length > 4096) throw new Error('La unión es demasiado compleja. Elige el modo Ligero o selecciona menos cubos.');
            if (!rects.length) break;
          }
          if (rects.length !== 1 || rects[0].some((n, i) => n !== [box.lo[u], box.lo[v], box.hi[u], box.hi[v]][i])) clippedFaces++;
          for (const r of rects) {
            const from = [], to = [];
            from[u] = r[2]; to[u] = r[0]; from[v] = r[3]; to[v] = r[1];
            // A tiny hidden depth avoids degenerate cubes in exporters; only
            // the boundary face is enabled. All three dimensions stay negative.
            const depth = Math.min(0.001, thickness / 10);
            from[d.axis] = d.sign > 0 ? p : p + depth;
            to[d.axis] = d.sign > 0 ? p - depth : p;
            output.push({source: box.source.id, from: from.map(round), to: to.map(round), faces: [d.face]});
          }
        }
      }
      if (output.length > 8000) throw new Error('Se generarían demasiadas piezas. Selecciona menos cubos o elige el modo Ligero.');
    }
    return {pieces: output, sourceCount: sources.length, clippedFaces, thickness};
  }
  return {plan, bounds, subtract, transformKey, directions: DIRECTIONS};
}
// Map one vertical color ramp across the whole generated outline.
// Outline boxes have inverted dimensions, so their side-face UVs run bottom to top.
function createGradientEngine() {
  const clamp = value => Math.max(0, Math.min(1, value));
  function extent(pieces) {
    return {
      min: Math.min(...pieces.map(piece => Math.min(piece.from[1], piece.to[1]))),
      max: Math.max(...pieces.map(piece => Math.max(piece.from[1], piece.to[1])))
    };
  }
  function factor(y, range) {
    return clamp((range.max - y) / Math.max(range.max - range.min, 1e-8));
  }
  function faceUV(face, piece, range, ramp) {
    const [u0, v0, u1, v1] = ramp;
    const at = y => v0 + (v1 - v0) * factor(y, range);
    if (face === 'up' || face === 'down') {
      const v = at(face === 'up' ? Math.min(piece.from[1], piece.to[1]) : Math.max(piece.from[1], piece.to[1]));
      const margin = Math.min(0.08, (v1 - v0) / 512);
      return [u0, v - margin, u1, v + margin];
    }
    return [u0, at(Math.min(piece.from[1], piece.to[1])), u1, at(Math.max(piece.from[1], piece.to[1]))];
  }
  return {extent, factor, faceUV};
}
// Entity materials live in the resource pack, not in .geo.json or PNG files.
// Build a copy for export; never mutate the input entity or write to its path.
function prepareBedrockEntity(definition, geometryId, texturePath) {
  const copy = JSON.parse(JSON.stringify(definition));
  const description = copy?.['minecraft:client_entity']?.description;
  if (!description || typeof description.identifier !== 'string') {
    throw new Error('Elige el archivo de entidad del resource pack (entity/*.entity.json), no el behavior ni la geometría.');
  }
  function singleSlot(name) {
    const entries = description[name];
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) || Object.keys(entries).length !== 1 ||
        typeof Object.values(entries)[0] !== 'string') {
      throw new Error('La exportación guiada admite entidades con una geometría, una textura y un material. Esta entidad necesita una configuración específica.');
    }
    return Object.keys(entries)[0];
  }
  const geometrySlot = singleSlot('geometry');
  const textureSlot = singleSlot('textures');
  const materialSlot = singleSlot('materials');
  const before = description.materials[materialSlot];
  const replacements = new Map([
    ['entity_emissive_alpha', 'entity_emissive_alpha_one_sided'],
    ['entity_emissive_alpha_one_sided', 'entity_emissive_alpha_one_sided'],
    ['entity_alphatest', 'entity_alphatest_one_sided'],
    ['entity_alphatest_one_sided', 'entity_alphatest_one_sided']
  ]);
  const after = replacements.get(before);
  if (!after) {
    throw new Error(`El material «${before}» no tiene una conversión automática comprobada. Se conserva tu archivo; no se ha exportado una sustitución.`);
  }
  if (!/^geometry\.[a-z0-9_.-]+$/.test(geometryId) || !/^textures\/[a-z0-9_/-]+$/.test(texturePath) || texturePath.split('/').includes('..')) {
    throw new Error('La ruta de recursos generada no es válida.');
  }
  description.materials[materialSlot] = after;
  description.geometry[geometrySlot] = geometryId;
  description.textures[textureSlot] = texturePath;
  return {definition: copy, before, after, identifier: description.identifier};
}
const engine = createOutlineEngine();
const gradientEngine = createGradientEngine();
const ID = 'easy_outline';
const META = 'easy_outline_data';
const actions = [], properties = [];
let style, dialog, preview, previewTimer;
let hiddenMeshes = [];
let sessionOptions = {preset: 'normal', thickness: 0.25, color: '#ffffff', colorMode: 'solid',
  gradientTop: '#ffffff', gradientMiddle: [], gradientBottom: '#398dff', clean: false, embedTexture: true, sides: []};
const sideLabels = {west: 'Oeste (−X)', east: 'Este (+X)', down: 'Abajo (−Y)', up: 'Arriba (+Y)',
  north: 'Norte (−Z)', south: 'Sur (+Z)'};
const presets = {fine: 0.10, normal: 0.25, bold: 0.5};
const supported = () => !!Project && ['bedrock', 'bedrock_block', 'java_block', 'free'].includes(Format.id);
const isOutline = cube => cube[META]?.kind === 'outline';
const isSource = cube => cube[META]?.kind === 'source';
const sharedAtlas = () => Format.single_texture || Format.single_texture_default;
const own = texture => texture[META]?.kind === 'color';
function message(text) { Blockbench.showQuickMessage(text, 4000); }
function error(err) {
  console.error('[Easy Outline]', err);
  Blockbench.showMessageBox({title: 'Easy Outline', icon: 'info', message: err.message || String(err)});
}
function visible(cube) {
  if (cube.visibility === false || cube.export === false) return false;
  for (let p = cube.parent; p && p !== 'root'; p = p.parent) {
    if (p.visibility === false || p.export === false) return false;
  }
  return true;
}
function selectedCubes() {
  const result = new Set(Cube.selected);
  const groups = typeof Group.multi_selected !== 'undefined' ? Group.multi_selected : (Group.selected ? [Group.selected] : []);
  for (const cube of Cube.all) {
    for (let p = cube.parent; p && p !== 'root'; p = p.parent) {
      if (groups.includes(p) || p.selected) { result.add(cube); break; }
    }
  }
  return [...result];
}
function sourceBatches(cube) {
  const data = cube[META];
  if (!isSource(cube)) return {};
  // Projects from 1.1.0 and earlier stored one batch per source.
  return data.batches || (data.batch ? {[data.batch]: data.options || {}} : {});
}
function resolve(scope, batch) {
  if (batch) {
    const old = Cube.all.filter(c => isOutline(c) && c[META].batch === batch);
    const ids = new Set(old.map(c => c[META].source));
    const sources = Cube.all.filter(c => !isOutline(c) && (ids.has(c.uuid) || sourceBatches(c)[batch]));
    return {sources, old};
  }
  const ids = scope === 'selection' ? new Set(selectedCubes().map(c => isOutline(c) ? c[META].source : c.uuid)) : null;
  return {sources: Cube.all.filter(c => !isOutline(c) && visible(c) && (!ids || ids.has(c.uuid))), old: []};
}
function snapshot(c) {
  return {id: c.uuid, from: c.from.slice(), to: c.to.slice(), inflate: c.inflate,
    stretch: c.stretch?.slice(), rotation: c.rotation.slice(), origin: c.origin.slice(),
    rescale: c.rescale, parent: c.parent?.uuid || 'root',
    faces: Object.fromEntries(Object.entries(c.faces).map(([key, face]) => [key, face.texture !== null]))};
}
function gradientColors(options) {
  return [options.gradientTop, ...(options.gradientMiddle || []), options.gradientBottom];
}
function getOptions(data) {
  const color = typeof data.color === 'string' ? data.color : data.color?.toHexString?.();
  const gradientTop = typeof data.gradientTop === 'string' ? data.gradientTop : data.gradientTop?.toHexString?.();
  const gradientBottom = typeof data.gradientBottom === 'string' ? data.gradientBottom : data.gradientBottom?.toHexString?.();
  const gradientMiddle = Array.isArray(data.gradientMiddle) ? data.gradientMiddle.map(c => String(c).toLowerCase()) : [];
  const colorMode = data.colorMode === 'gradient' ? 'gradient' : 'solid';
  if (colorMode === 'solid' && !/^#[0-9a-f]{6}$/i.test(color || '')) {
    throw new Error('Elige un color válido de seis dígitos, por ejemplo #ffffff.');
  }
  if (colorMode === 'gradient' && [gradientTop, ...gradientMiddle, gradientBottom].some(c => !/^#[0-9a-f]{6}$/i.test(c))) {
    throw new Error('Cada color del degradado necesita un HEX de seis dígitos, por ejemplo #398dff.');
  }
  return {scope: data.scope === 'selection' ? 'selection' : 'all',
    sides: Object.keys(sideLabels).filter(side => Array.isArray(data.sides) && data.sides.includes(side)),
    color: /^#[0-9a-f]{6}$/i.test(color || '') ? color.toLowerCase() : '#ffffff',
    embedTexture: data.embedTexture !== false, targetTexture: data.targetTexture || null,
    colorMode, gradientMiddle, gradientTop: (gradientTop || '#ffffff').toLowerCase(), gradientBottom: (gradientBottom || '#398dff').toLowerCase(),
    thickness: Number(data.thickness), clean: !!data.clean, preset: data.preset || 'custom'};
}
function prepare(data) {
  if (!supported()) throw new Error('Abre un modelo Generic Model, Bedrock Entity, Bedrock Block o Java Block/Item.');
  const options = getOptions(data);
  const atlasTextures = getAtlasTextures(options);
  const target = resolve(options.scope, data.editBatch);
  const plan = engine.plan(target.sources.map(snapshot), options);
  if (Format.id === 'java_block' && Format.cube_size_limiter && plan.pieces.some(p => [...p.from, ...p.to].some(n => n < -16 || n > 32))) {
    throw new Error('El contorno supera el espacio disponible de este formato Java (−16 a 32). Reduce el grosor o mueve el modelo hacia el centro.');
  }
  return {...target, options, plan, atlasTextures};
}
function clearPreview() {
  clearTimeout(previewTimer);
  if (preview) {
    preview.parent?.remove(preview);
    preview.traverse(obj => { if (obj.geometry) obj.geometry.dispose(); });
    preview.userData.material?.map?.dispose();
    preview.userData.material?.dispose();
    preview = null;
  }
  for (const [mesh, value] of hiddenMeshes) mesh.visible = value;
  hiddenMeshes = [];
}
function showPreview(data) {
  clearPreview();
  const result = prepare(data);
  if (result.plan.pieces.length > 2500) return {...result, pausedPreview: true};
  const gradient = result.options.colorMode === 'gradient';
  const material = new THREE.MeshBasicMaterial({color: gradient ? '#ffffff' : result.options.color, side: THREE.FrontSide});
  if (gradient) {
    const canvas = document.createElement('canvas');
    canvas.width = 4; canvas.height = 68;
    drawGradient(canvas.getContext('2d'), 0, 0, 4, 68, gradientColors(result.options));
    material.map = new THREE.CanvasTexture(canvas);
    material.map.colorSpace = THREE.SRGBColorSpace;
    material.map.magFilter = material.map.minFilter = THREE.NearestFilter;
    material.map.generateMipmaps = false;
  }
  preview = new THREE.Group();
  preview.name = 'easy_outline_preview';
  preview.userData.material = material;
  Canvas.scene.add(preview);
  Canvas.scene.updateMatrixWorld(true);
  const sceneInverse = new THREE.Matrix4().copy(Canvas.scene.matrixWorld).invert();
  const sources = new Map(result.sources.map(c => [c.uuid, c]));
  const range = gradient ? gradientEngine.extent(result.plan.pieces) : null;
  const faceOrder = ['east', 'west', 'up', 'down', 'south', 'north'];
  for (const piece of result.plan.pieces) {
    const source = sources.get(piece.source);
    const geometry = new THREE.BoxGeometry(...piece.to.map((v, a) => v - piece.from[a]));
    geometry.translate(...piece.from.map((v, a) => (v + piece.to[a]) / 2 - source.origin[a]));
    if (gradient) {
      const position = geometry.attributes.position;
      for (let i = 0; i < position.count; i++) {
        const t = gradientEngine.factor(position.getY(i) + source.origin[1], range);
        geometry.attributes.uv.setXY(i, 0.5, 1 - (2 + 64 * t) / 68);
      }
    }
    const indices = [];
    geometry.groups.forEach((group, i) => {
      if (piece.faces.includes(faceOrder[i])) indices.push(...Array.from(geometry.index.array.slice(group.start, group.start + group.count)));
    });
    geometry.clearGroups();
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.multiplyMatrices(sceneInverse, source.mesh.matrixWorld);
    preview.add(mesh);
  }
  for (const c of result.old) if (c.mesh) { hiddenMeshes.push([c.mesh, c.mesh.visible]); c.mesh.visible = false; }
  return result;
}
function schedulePreview(data, view) {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    if (!dialog || !Project) return;
    try {
      const result = data.preview ? showPreview(data) : (clearPreview(), prepare(data));
      view.problem = '';
      view.pieces = result.plan.pieces.length;
      view.previewPaused = !!result.pausedPreview;
    } catch (e) {
      clearPreview();
      view.problem = e.message;
      view.pieces = 0;
    }
  }, 120);
}
function refreshSelectionPreview() {
  const view = dialog?.content_vue;
  if (view?.options.scope === 'selection') schedulePreview(view.options, view);
}
function closeDialogOnProjectChange() {
  if (dialog) dialog.cancel();
  else clearPreview();
}
// Prepare PNGs before opening an Undo transaction. Source images are copied
// pixel-for-pixel. UV sizing depends on the format's texture grid.
function getAtlasTextures(options) {
  if (!sharedAtlas() && !options.embedTexture) return [];
  let textures = Texture.all.slice();
  if (!sharedAtlas()) {
    const candidates = textures.filter(t => !own(t));
    if (!candidates.length && !options.targetTexture) return [];
    const target = candidates.find(t => t.uuid === options.targetTexture);
    if (!target) throw new Error('Elige una textura del proyecto para integrar el contorno.');
    textures = [target];
  }
  if (!textures.length) throw new Error('Añade primero la textura del modelo. Easy Outline reservará el color del borde automáticamente.');
  if (textures.some(t => t.error || !t.width || !t.height || !t.img.complete)) throw new Error('Espera a que termine de cargar la textura del modelo.');
  if (textures.some(t => t.frameCount > 1)) {
    throw new Error('La textura tiene varios fotogramas de animación. Esta versión necesita una textura estática para ampliar el atlas.');
  }
  // render_mode describes compositing multiple texture files. It does not
  // indicate animation or editable image layers inside a single texture.
  if (textures.length > 1 && textures.some(t => t.render_mode === 'layered')) {
    throw new Error('El modelo superpone varios archivos de textura. Usa una textura compuesta para crear el contorno; las capas editables dentro de una sola textura sí son compatibles.');
  }
  if (textures.some(t => t.width !== textures[0].width || t.height !== textures[0].height)) {
    throw new Error('Las variantes de textura deben tener el mismo tamaño para reservar un color sin alterar sus UV.');
  }
  return textures;
}
function drawGradient(ctx, x, y, width, height, colors) {
  const ramp = ctx.createLinearGradient(0, y + 2, 0, y + height - 2);
  colors.forEach((color, i) => ramp.addColorStop(i / (colors.length - 1), color));
  ctx.fillStyle = ramp;
  ctx.fillRect(x, y, width, height);
}
function prepareSeparatePaint(options) {
  const {color} = options;
  if (options.colorMode !== 'gradient') {
    const existing = Texture.all.find(t => own(t) && t[META].color === color);
    if (existing) return {kind: 'existing', texture: existing, uv: [4, 4, 12, 12]};
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, 16, 16);
    return {kind: 'new', data: canvas.toDataURL(), color, uv: [4, 4, 12, 12]};
  }
  const colors = gradientColors(options);
  const key = colors.join(':');
  const existing = Texture.all.find(t => own(t) && t[META].color === key &&
    t.width === 64 && t.height === 64 && !(t.frameCount > 1));
  const w = existing?.getUVWidth() || Project.texture_width, h = existing?.getUVHeight() || Project.texture_height;
  const uv = [w / 4, h / 32, 3 * w / 4, 31 * h / 32];
  if (existing) return {kind: 'existing', texture: existing, uv, gradient: true};
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  drawGradient(canvas.getContext('2d'), 0, 0, 64, 64, colors);
  const suffix = colors.length === 2 ? colors.map(c => c.slice(1)).join('_') : `${colors.length}col_${guid()}`;
  return {kind: 'new', data: canvas.toDataURL(), color: key,
    name: `easy_outline_gradient_${suffix}.png`, uv, gradient: true};
}
// A transparent texel can still belong to a face (holes, cutouts or hidden
// parts). Mask face bounds as well as painted pixels before looking for space.
function findFreeSwatch(textures, bounds, height) {
  const first = textures[0];
  if (first.width < 4 || first.height < height) return;
  const mask = document.createElement('canvas');
  mask.width = first.width; mask.height = first.height;
  const ctx = mask.getContext('2d', {willReadFrequently: true});
  for (const t of textures) {
    ctx.drawImage(t.canvas, 0, 0);
    if (t.layers_enabled) for (const layer of t.layers) {
      if (layer.canvas) ctx.drawImage(layer.canvas, ...layer.offset);
    }
  }
  for (const [x, y, w, h] of bounds) ctx.fillRect(x, y, w, h);
  const clearHeights = new Uint16Array(mask.width);
  for (let top = 0; top < mask.height; top += 64) {
    const rows = Math.min(64, mask.height - top);
    const pixels = ctx.getImageData(0, top, mask.width, rows).data;
    for (let dy = 0; dy < rows; dy++) {
      let clearWidth = 0;
      for (let x = 0; x < mask.width; x++) {
        const alpha = pixels[(dy * mask.width + x) * 4 + 3];
        clearHeights[x] = alpha ? 0 : clearHeights[x] + 1;
        clearWidth = clearHeights[x] >= height ? clearWidth + 1 : 0;
        if (clearWidth === 4) return {x: x - 3, y: top + dy + 1 - height};
      }
    }
  }
}
function prepareAtlas(options, textures) {
  const first = textures[0];
  const uvW = first.getUVWidth(), uvH = first.getUVHeight();
  const gradient = options.colorMode === 'gradient';
  const swatch = document.createElement('canvas');
  swatch.width = 4;
  swatch.height = gradient ? 68 : 4;
  const colors = gradient ? gradientColors(options) : [];
  const key = gradient ? colors.join(':') : options.color;
  const ctx = swatch.getContext('2d');
  if (gradient) drawGradient(ctx, 0, 0, 4, swatch.height, colors);
  else { ctx.fillStyle = options.color; ctx.fillRect(0, 0, 4, 4); }

  // Store positions in pixels so existing slots survive subsequent atlas growth.
  const meta = first[META];
  const compatible = meta?.swatches && textures.every(t => t[META]?.width === t.width &&
    t[META]?.height === t.height && JSON.stringify(t[META]?.swatches) === JSON.stringify(meta.swatches));
  const slots = compatible ? meta.swatches : {};
  function swatchUV(x, y, unitX, unitY) {
    const inset = gradient ? 2 : 1;
    return [(x + 1) * unitX, (y + inset) * unitY, (x + 3) * unitX, (y + swatch.height - inset) * unitY];
  }
  const previous = slots[key];
  if (previous) {
    const expected = ctx.getImageData(0, 0, 4, swatch.height).data;
    const intact = textures.every(t => t.ctx.getImageData(previous.x, previous.y, 4, swatch.height)
      .data.every((v, i) => v === expected[i]));
    if (intact) return {kind: 'atlas-existing', textures, gradient,
      uv: swatchUV(previous.x, previous.y, uvW / first.width, uvH / first.height)};
  }

  const cubesToRemap = [];
  const bounds = [];
  for (const element of Outliner.elements) {
    let usesAtlas = false;
    for (const face of Object.values(element.faces || {})) {
      if (face.texture === null || (!sharedAtlas() && face.getTexture() !== first)) continue;
      const coords = Array.isArray(face.uv) ? face.uv : Object.values(face.uv || {}).flat();
      if (coords.some((v, i) => v < -1e-6 || v > (i % 2 ? uvH : uvW) + 1e-6)) {
        throw new Error('Hay UV fuera de la textura de destino. Colócalas dentro del lienzo antes de ampliarlo.');
      }
      if (coords.length) {
        const xs = coords.filter((_, i) => i % 2 === 0).map(u => u * first.width / uvW);
        const ys = coords.filter((_, i) => i % 2 === 1).map(v => v * first.height / uvH);
        const x = Math.floor(Math.min(...xs)), y = Math.floor(Math.min(...ys));
        bounds.push([x, y, Math.max(1, Math.ceil(Math.max(...xs)) - x), Math.max(1, Math.ceil(Math.max(...ys)) - y)]);
      }
      usesAtlas = true;
    }
    if (usesAtlas && Format.id === 'java_block') cubesToRemap.push(element);
  }
  const free = options.embedTexture && findFreeSwatch(textures, bounds, swatch.height);
  const {x, y} = free || {x: 0, y: first.height};
  let width = Math.max(first.width, 4), height = Math.max(first.height, y + swatch.height);
  // Java has a shared UV grid and reads tall sprites as animation frames.
  // Keep the sprite aspect ratio and remap only faces sampling this texture.
  const fixedUV = Format.id === 'java_block';
  if (fixedUV) {
    const scale = 2 ** Math.ceil(Math.log2(Math.max(width / first.width, height / first.height)));
    width = first.width * scale;
    height = first.height * scale;
  }
  if (width > 8192 || height > 8192) throw new Error('La textura resultante excedería 8192 píxeles.');
  const uvWidth = fixedUV ? uvW : width * uvW / first.width;
  const uvHeight = fixedUV ? uvH : height * uvH / first.height;
  const changes = textures.map(texture => {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const dest = canvas.getContext('2d');
    dest.drawImage(texture.canvas, 0, 0);
    dest.drawImage(swatch, x, y);
    return {texture, data: canvas.toDataURL(), swatch: {x, y, canvas: swatch},
      meta: {kind: 'atlas', width, height, originalSides: texture[META]?.originalSides ?? texture.render_sides,
        swatches: {...slots, [key]: {x, y}}}};
  });
  return {kind: 'atlas', changes, textures, uvWidth, uvHeight, gradient,
    uv: swatchUV(x, y, uvWidth / width, uvHeight / height),
    cubesToRemap: width === first.width && height === first.height ? [] : cubesToRemap,
    scaleX: first.width / width, scaleY: first.height / height};
}
function applyColor(prepared, trackedTextures) {
  if (prepared.kind === 'existing') return prepared.texture;
  if (prepared.kind === 'new') {
    const texture = new Texture({name: prepared.name || `easy_outline_${prepared.color.slice(1)}.png`, folder: 'block',
      namespace: 'minecraft', render_sides: 'front', keep_size: true});
    texture[META] = {kind: 'color', color: prepared.color};
    texture.fromDataURL(prepared.data).add(false);
    trackedTextures.push(texture);
    return texture;
  }
  if (prepared.kind === 'atlas') {
    if (sharedAtlas()) {
      Project.texture_width = prepared.uvWidth;
      Project.texture_height = prepared.uvHeight;
    }
    for (const cube of prepared.cubesToRemap) {
      if (cube.box_uv) cube.setUVMode(false);
      for (const face of Object.values(cube.faces)) {
        if (face.getTexture() === prepared.textures[0]) {
          face.uv = face.uv.map((v, i) => v * (i % 2 ? prepared.scaleY : prepared.scaleX));
        }
      }
    }
    for (const change of prepared.changes) {
      if (Format.per_texture_uv_size) {
        change.texture.uv_width = prepared.uvWidth;
        change.texture.uv_height = prepared.uvHeight;
      }
      change.texture[META] = change.meta;
      change.texture.keep_size = true;
      change.texture.render_sides = 'front';
      if (change.texture.layers_enabled) {
        // Preserve all original layers (including hidden ones, blend modes,
        // offsets and the active selection). Append only the reserved swatch.
        const layer = new TextureLayer({name: prepared.gradient ? 'Easy Outline degradado' : 'Easy Outline color',
          offset: [change.swatch.x, change.swatch.y], visible: true, opacity: 100,
          blend_mode: 'default'}, change.texture);
        layer.setSize(4, change.swatch.canvas.height);
        layer.ctx.drawImage(change.swatch.canvas, 0, 0);
        change.texture.layers.push(layer);
        change.texture.width = change.meta.width;
        change.texture.height = change.meta.height;
        change.texture.updateLayerChanges(true);
        change.texture.saved = false;
      } else {
        change.texture.fromDataURL(change.data);
      }
      change.texture.updateMaterial();
    }
  } else {
    for (const texture of prepared.textures) { texture.render_sides = 'front'; texture.updateMaterial(); }
  }
  return sharedAtlas() ? Texture.getDefault() || prepared.textures[0] : prepared.textures[0];
}
function cleanupColors() {
  const used = new Set();
  const outlineTextures = new Set();
  for (const element of Outliner.elements) {
    for (const face of Object.values(element.faces || {})) if (face.texture) {
      used.add(face.texture);
      if (isOutline(element)) outlineTextures.add(face.texture);
    }
  }
  for (const texture of Texture.all.slice()) {
    if (own(texture) && !used.has(texture.uuid)) texture.remove(true);
    if (['atlas', 'gradient-atlas'].includes(texture[META]?.kind) &&
        (sharedAtlas() ? !outlineTextures.size : !outlineTextures.has(texture.uuid))) {
      texture.render_sides = texture[META].originalSides || 'auto';
      texture.updateMaterial();
    }
  }
}
function apply(data) {
  clearPreview();
  const result = prepare(data);
  const color = result.atlasTextures.length ? prepareAtlas(result.options, result.atlasTextures) : prepareSeparatePaint(result.options);
  const elements = [...new Set([...result.sources, ...result.old, ...(color.cubesToRemap || [])])];
  const textures = Texture.all.slice();
  Undo.initEdit({elements, textures, bitmap: true, uv_mode: true, outliner: true, selection: true});
  try {
    const texture = applyColor(color, textures);
    const batch = data.editBatch || guid();
    const byId = new Map(result.sources.map(c => [c.uuid, c]));
    const range = color.gradient ? gradientEngine.extent(result.plan.pieces) : null;
    result.old.forEach(c => c.remove());
    for (const c of result.sources) {
      c[META] = {kind: 'source', batches: {...sourceBatches(c), [batch]: result.options}};
    }
    for (const piece of result.plan.pieces) {
      const source = byId.get(piece.source);
      const faces = Object.fromEntries(Object.keys(source.faces).map(face => [face,
        {uv: color.gradient ? gradientEngine.faceUV(face, piece, range, color.uv) : color.uv.slice(),
          texture: piece.faces.includes(face) ? texture.uuid : null, cullface: '', tint: -1}]));
      const cube = new Cube({name: `EO_${source.name}`, from: piece.from, to: piece.to,
        origin: source.origin.slice(), rotation: source.rotation.slice(), rescale: source.rescale,
        box_uv: false, autouv: 0, inflate: 0, shade: false, faces,
        [META]: {kind: 'outline', batch, source: source.uuid}});
      cube.addTo(source.parent).init();
      elements.push(cube);
    }
    cleanupColors();
    Canvas.updateAll();
    Undo.finishEdit(data.editBatch ? 'Easy Outline: editar contorno' : 'Easy Outline: crear contorno', {
      elements: elements.filter(c => Cube.all.includes(c)), textures: Texture.all.slice(),
      bitmap: true, uv_mode: true, outliner: true, selection: true
    });
    sessionOptions = {...result.options};
    message(`Contorno listo · ${result.sources.length} cubos · Ctrl+Z para deshacer`);
    return result;
  } catch (e) {
    Undo.cancelEdit(true);
    throw e;
  }
}
function removeOutlines(batch) {
  clearPreview();
  const old = Cube.all.filter(c => isOutline(c) && (!batch || c[META].batch === batch));
  const tracked = Cube.all.filter(c => isSource(c) && (!batch || sourceBatches(c)[batch]));
  if (!old.length && !tracked.length) { message('No hay contornos de Easy Outline en este ámbito.'); return; }
  Undo.initEdit({elements: [...old, ...tracked], textures: Texture.all.slice(), bitmap: true, outliner: true, selection: true});
  try {
    old.forEach(c => c.remove());
    for (const c of tracked) {
      const batches = {...sourceBatches(c)};
      delete batches[batch];
      c[META] = batch && Object.keys(batches).length ? {kind: 'source', batches} : {};
    }
    cleanupColors();
    Canvas.updateAll();
    Undo.finishEdit('Easy Outline: quitar contorno', {elements: tracked, textures: Texture.all.slice(), bitmap: true, outliner: true, selection: true});
    message(`Se quitaron ${old.length} piezas de contorno. Los cubos originales se conservan.`);
  } catch (e) { Undo.cancelEdit(true); throw e; }
}
function selectedTextures() {
  return Texture.all.filter(t => t.selected || t.multi_selected);
}
// Blockbench normally clears the extra selections when the context menu is
// opened on a secondary texture. Keep the native menu and the selected set.
function openSelectedTextureMenu(event) {
  if (!supported()) return;
  const row = event.target.closest?.('#texture_list li.texture.multi_selected');
  if (!row) return;
  const selected = selectedTextures();
  const texture = selected.find(t => t.uuid === row.getAttribute('texid'));
  if (!texture || texture === Texture.selected || selected.length < 2) return;
  event.preventDefault();
  event.stopPropagation();
  Prop.active_panel = 'textures';
  texture.menu.open(event, texture);
}
function packTextures(textures) {
  const sorted = textures.slice().sort((a, b) => b.height - a.height || b.width - a.width);
  const area = sorted.reduce((sum, t) => sum + t.width * t.height, 0);
  const limit = 8192;
  const tooLarge = () => new Error('El atlas resultante supera el límite de 8192 × 8192 píxeles.');
  if (sorted.some(t => Math.max(t.width, t.height) > limit) || area > limit * limit) throw tooLarge();
  let rowWidth = Math.max(...sorted.map(t => t.width), 2 ** Math.ceil(Math.log2(Math.sqrt(area))));
  while (rowWidth <= limit) {
    const slots = new Map();
    let x = 0, y = 0, rowHeight = 0, width = 0;
    for (const t of sorted) {
      if (x && x + t.width > rowWidth) { y += rowHeight; x = 0; rowHeight = 0; }
      slots.set(t.uuid, {texture: t, x, y});
      x += t.width;
      width = Math.max(width, x);
      rowHeight = Math.max(rowHeight, t.height);
    }
    const height = y + rowHeight;
    // A tall bitmap on a shared UV grid is interpreted as a flipbook.
    if (Format.animated_textures && !Format.per_texture_uv_size) {
      width = Math.max(width, Math.ceil(height * Project.texture_width / Project.texture_height));
    }
    if (width <= limit && height <= limit) return {slots, width, height};
    if (rowWidth === limit) break;
    rowWidth = Math.min(limit, rowWidth * 2);
  }
  throw tooLarge();
}
function mergeTextures() {
  const textures = selectedTextures();
  if (!supported() || textures.length < 2) return;
  if (textures.some(t => t.error || !t.img.complete || !t.width || !t.height)) {
    throw new Error('Espera a que carguen todas las texturas seleccionadas.');
  }
  if (textures.some(t => t.frameCount > 1)) throw new Error('Unir texturas requiere imágenes estáticas.');
  if (textures.some(t => t.getGroup()?.is_material || t.render_mode === 'layered' || t.render_mode !== textures[0].render_mode)) {
    throw new Error('El atlas necesita texturas de color con un mismo modo de renderizado. Las capas editables de cada textura sí son compatibles.');
  }
  if (Format.single_texture && textures.length !== Texture.all.length && Outliner.elements.some(e => e.faces)) {
    throw new Error('En Bedrock Entity todas las variantes comparten las UV. Selecciona todas las texturas del modelo para unirlas.');
  }
  const {slots, width, height} = packTextures(textures);
  const uvWidth = Format.per_texture_uv_size ? width : Project.texture_width;
  const uvHeight = Format.per_texture_uv_size ? height : Project.texture_height;
  const edits = [];
  let hasOutline = false;
  for (const element of Outliner.elements) {
    if (element.type === 'texture_mesh' && slots.has(element.getTexture()?.uuid)) {
      throw new Error('Una malla de textura usa la imagen completa como geometría. Conviértela a cubos antes de unir su textura.');
    }
    const faces = [];
    for (const face of Object.values(element.faces || {})) {
      if (face.texture === null) continue;
      const slot = slots.get(face.texture) || slots.get(face.getTexture()?.uuid);
      if (!slot) continue;
      const {texture, x, y} = slot;
      function transform(coords) {
        return coords.map((value, i) => {
          const uvSize = i % 2 ? texture.getUVHeight() : texture.getUVWidth();
          if (!Number.isFinite(value) || !(uvSize > 0) || value < -1e-6 || value > uvSize + 1e-6) {
            throw new Error(`«${element.name}» tiene UV fuera de «${texture.name}». Ajusta sus UV al lienzo antes de unir las texturas.`);
          }
          return i % 2 ? (y + value * texture.height / uvSize) * uvHeight / height
            : (x + value * texture.width / uvSize) * uvWidth / width;
        });
      }
      const uv = Array.isArray(face.uv) ? transform(face.uv) :
        Object.fromEntries(Object.entries(face.uv).map(([vertex, point]) => [vertex, transform(point)]));
      faces.push({face, uv});
    }
    const retarget = Object.entries(sourceBatches(element)).filter(([, options]) => slots.has(options.targetTexture));
    if (faces.length || retarget.length) edits.push({element, faces, retarget});
    if (faces.length && isOutline(element)) hasOutline = true;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  for (const {texture, x, y} of slots.values()) ctx.drawImage(texture.canvas, x, y);
  const png = canvas.toDataURL('image/png');
  const names = new Set(Texture.all.map(t => t.name.toLowerCase()));
  let name = 'atlas.png';
  for (let n = 2; names.has(name); n++) name = `atlas_${n}.png`;
  const base = textures.find(t => t === Texture.selected) || textures[0];
  const index = Texture.all.indexOf(textures[0]);
  const tracked = textures.slice();
  const aspects = {elements: edits.map(edit => edit.element), textures: tracked, bitmap: true,
    texture_order: true, selected_texture: true};
  if (dialog) dialog.cancel();
  Undo.initEdit(aspects);
  try {
    const atlas = new Texture({name, uv_width: uvWidth, uv_height: uvHeight, keep_size: true,
      namespace: base.namespace, folder: base.folder, render_mode: base.render_mode,
      render_sides: hasOutline ? 'front' : base.render_sides, particle: textures.some(t => t.particle),
      use_as_default: textures.some(t => t.use_as_default)});
    if (hasOutline) atlas[META] = {kind: 'atlas', originalSides: base[META]?.originalSides || base.render_sides};
    atlas.fromDataURL(png).add(false);
    tracked.push(atlas);
    for (const {element, faces, retarget} of edits) {
      if (element instanceof Cube && faces.length) {
        if (element.box_uv) element.setUVMode(false);
        element.autouv = 0;
      }
      for (const {face, uv} of faces) { face.uv = uv; face.texture = atlas.uuid; }
      if (retarget.length) {
        const batches = {...sourceBatches(element)};
        for (const [id, options] of retarget) batches[id] = {...options, targetTexture: atlas.uuid};
        element[META] = {kind: 'source', batches};
      }
    }
    for (const t of textures) {
      t.remove(true);
      tracked.splice(tracked.indexOf(t), 1);
    }
    Texture.all.splice(Texture.all.indexOf(atlas), 1);
    Texture.all.splice(index, 0, atlas);
    atlas.select();
    Canvas.updateAll();
    Undo.finishEdit('Easy Outline: unir texturas', {...aspects, textures: [atlas]});
    message(`${textures.length} texturas unidas en ${name} · Ctrl+Z para deshacer`);
  } catch (e) { Undo.cancelEdit(true); throw e; }
}
function exportBedrockEntity() {
  if (!Project || Format.id !== 'bedrock') return;
  const project = Project;
  Blockbench.import({type: 'Entidad Bedrock del resource pack', extensions: ['json'], readtype: 'text',
    multiple: false, resource_id: 'easy_outline_entity', title: 'Elegir entidad: se leerá sin modificar el archivo'}, files => {
    if (!files?.length) return;
    if (Project !== project) { error(new Error('El proyecto cambió. Vuelve a iniciar la exportación desde el modelo correcto.')); return; }
    try {
      const definition = autoParseJSON(files[0].content);
      if (!definition) throw new Error('No se pudo leer el JSON de la entidad.');
      exportBundle({definition, name: files[0].name || files[0].path.split(/[\\/]/).pop()}).catch(error);
    } catch (e) { error(e); }
  });
}
async function exportBundle(entityTemplate) {
  if (!supported()) return;
  clearPreview();
  const cleanName = name => String(name).toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'modelo';
  const name = cleanName(Project.name);
  if (Format.id === 'free') {
    const zip = new JSZip();
    for (const [i, texture] of Texture.all.entries()) {
      if (texture.error || !texture.img.complete) throw new Error('Espera a que todas las texturas terminen de cargar antes de exportar.');
      const filename = cleanName(texture.name.replace(/\.[^.]+$/, ''));
      zip.file(`textures/${name}/${filename}_${i}.png`, texture.getDataURL().split(',')[1], {base64: true});
    }
    zip.file(`${name}.bbmodel`, Codecs.project.compile({bitmaps: true, absolute_paths: false}));
    zip.file('LEEME.txt', [
      'EASY OUTLINE · Generic Model · Por Pavito', '',
      'El archivo .bbmodel conserva el modelo editable y las texturas incrustadas.',
      'La carpeta textures/ incluye copias PNG independientes.',
      'Generic Model no tiene un formato de exportación único para Minecraft.',
      'Si vas a usarlo en un juego, exporta desde Blockbench al formato que necesites y comprueba el material de una sola cara.'
    ].join('\n'));
    const content = await zip.generateAsync({type: 'blob'});
    Blockbench.export({resource_id: 'easy_outline_bundle', type: 'Easy Outline ZIP', extensions: ['zip'],
      name: `${name}_outline`, content, savetype: 'zip'});
    return;
  }
  const java = Format.id === 'java_block';
  const raw = Codecs[java ? 'java_block' : 'bedrock'].compile({raw: true});
  const model = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const zip = new JSZip();
  let entityIntegration;
  const textureName = (texture, i) => `${cleanName(texture.name.replace(/\.[^.]+$/, ''))}_${i}`;
  if (entityTemplate) {
    if (Format.id !== 'bedrock' || Texture.all.length !== 1 || model['minecraft:geometry']?.length !== 1) {
      throw new Error('La exportación de entidad necesita un proyecto Bedrock Entity con una sola textura y geometría.');
    }
    const geometryId = `geometry.easy_outline.${name}`;
    entityIntegration = prepareBedrockEntity(entityTemplate.definition, geometryId,
      `textures/entity/${name}/${textureName(Texture.all[0], 0)}`);
    model['minecraft:geometry'][0].description.identifier = geometryId;
    const filename = cleanName(entityTemplate.name.replace(/\.entity\.json$|\.json$/i, ''));
    zip.file(`entity/${filename}.entity.json`, JSON.stringify(entityIntegration.definition, null, 2));
  }
  for (const [i, texture] of Texture.all.entries()) {
    if (texture.error || !texture.img.complete) throw new Error('Espera a que todas las texturas terminen de cargar antes de exportar.');
    const filename = textureName(texture, i);
    if (java) {
      const resource = `easy_outline:block/${name}/${filename}`;
      const oldLink = texture.javaTextureLink();
      for (const key of Object.keys(model.textures || {})) {
        const entry = model.textures[key];
        if (key === texture.id || (typeof entry === 'string' ? entry : entry.sprite) === oldLink) {
          model.textures[key] = typeof entry === 'object' ? {...entry, sprite: resource} : resource;
        }
      }
      zip.file(`assets/easy_outline/textures/block/${name}/${filename}.png`, texture.getDataURL().split(',')[1], {base64: true});
    } else {
      zip.file(`textures/entity/${name}/${filename}.png`, texture.getDataURL().split(',')[1], {base64: true});
    }
  }
  zip.file(java ? `assets/easy_outline/models/block/${name}.json` : `models/entity/${name}.geo.json`, JSON.stringify(model, null, 2));
  zip.file(`${name}.bbmodel`, Codecs.project.compile());
  const instructions = entityIntegration ? [
    'EASY OUTLINE · Entidad Bedrock · Por Pavito', '',
    `Entidad: ${entityIntegration.identifier}`,
    `Material en la copia exportada: ${entityIntegration.before} → ${entityIntegration.after}`, '',
    'El archivo que elegiste solo se ha leído. No se ha escrito en el pack ni cambiado el material del proyecto.',
    'Este ZIP no es un addon instalable. Usa una copia de tu resource pack para probarlo:',
    '1. Sustituye su archivo de entidad original por el JSON de entity/ incluido aquí. No dejes dos definiciones del mismo identificador.',
    '2. Copia las carpetas models/ y textures/ del ZIP respetando sus rutas. La nueva geometría tiene un identificador propio para no reemplazar otras geometrías.',
    '3. Conserva los behavior packs, animaciones y render controllers de tu addon. El JSON exportado mantiene sus referencias; esos archivos externos no se incluyen.',
    '4. Recarga el resource pack en Minecraft. Exportar solo la .geo.json no aplica el cambio de material.', '',
    'La variante de una sola cara se aplica al material de toda esta entidad. Las láminas originales que dependían de verse por ambos lados pueden cambiar de aspecto.',
    'La geometría y la textura están enlazadas en la copia. La apariencia final debe verificarse en Minecraft; esta exportación no ejecuta el juego.',
    'El .bbmodel incluido conserva la edición del contorno en Blockbench.'
  ] : [
    'EASY OUTLINE · Modelo y texturas', '',
    'Este ZIP contiene los recursos de tu modelo y una copia editable .bbmodel.',
    'No es un pack instalable: no reemplaza el manifest, los controladores ni las definiciones de tu proyecto.',
    java ? 'Java: las referencias de textura del JSON ya apuntan a las rutas incluidas en assets/easy_outline.' :
      'En Bedrock usa la geometría con las texturas incluidas. Todas las variantes contienen el color del contorno.',
    'La silueta requiere descartar caras traseras. Si el modelo queda tapado, revisa el material de doble cara de tu juego/addon.',
    'Las texturas del editor configuradas como una sola cara no cambian los materiales del juego.',
    'La compatibilidad del material y del motor debe comprobarse en tu versión de Minecraft.',
    'La exportación del modelo no incluye animaciones, behavior packs ni controladores externos.'
  ];
  zip.file('LEEME.txt', instructions.join('\n'));
  const content = await zip.generateAsync({type: 'blob'});
  Blockbench.export({resource_id: 'easy_outline_bundle', type: 'Easy Outline ZIP', extensions: ['zip'],
    name: `${name}_${entityIntegration ? 'entidad_outline' : 'outline'}`, content, savetype: 'zip'});
}
function help() {
  new Dialog({id: 'easy_outline_help', title: 'Easy Outline · Guía rápida', width: 620,
    lines: [
      '1. Abre un modelo Generic Model, Bedrock Entity, Bedrock Block o Java Block/Item con su textura.',
      '2. Ve a Tools / Objetos → Easy Outline. Elige Nieve, Tinta, Dorado o un color personalizado.',
      '3. En Degradado, elige los colores de arriba y abajo. Usa Añadir color para insertar tonos intermedios. En Dirección, elige hacia qué lados crecerá el borde. Ajusta el grosor y pulsa Aplicar.',
      'Cada vez que abres Easy Outline se propone un contorno nuevo. Para modificar uno existente, elígelo en Contorno. También puedes quitar ese contorno desde Opciones adicionales. Ctrl+Z deshace la operación.',
      'El modo Ligero crea una pieza por cubo original. Puedes elegirlo al editar un contorno para reducir su número de piezas.',
      'El modo Uniones limpias recorta superficies interiores entre cubos alineados del mismo hueso y puede crear más piezas. No une huesos independientes ni rotaciones distintas. El borde sigue el volumen del cubo, no los píxeles transparentes de su textura.',
      'Junto a Vista previa aparece el número de piezas que se crearán.',
      'Elige la textura de destino para integrar el contorno. En Generic Model y Java puedes desactivar la integración para usar una textura independiente. En Bedrock puedes elegir entre aprovechar el espacio libre del atlas y añadir una franja.',
      'Guarda el proyecto .bbmodel para conservar los controles de actualización. Exporta el modelo junto con sus texturas.',
      'Tools / Objetos → Easy Outline: exportar modelo + texturas reúne los recursos en un ZIP. En Generic Model incluye el .bbmodel y los PNG; es un paquete de recursos, no un addon instalable.',
      'Para una entidad Bedrock, usa Easy Outline: exportar entidad Bedrock y elige su JSON del resource pack. Se exporta una copia enlazada al modelo y a la textura, con el material de una sola cara. No se modifica el archivo que elegiste.',
      'En Minecraft, la silueta requiere un material que descarte caras traseras. Un material de doble cara puede tapar el modelo. La opción del editor no cambia el material de tu addon. Los motores de mods Java y sus formatos no se incluyen en esta versión.',
      'La limpieza y la exportación se comprueban en Blockbench; prueba el modelo en tu versión de Minecraft antes de distribuirlo.'
    ], buttons: ['Entendido'], singleButton: true}).show();
}
function openDialog() {
  if (dialog) { dialog.focus(); return; }
  if (!supported()) { help(); return; }
  clearPreview();
  const picked = selectedCubes();
  const scope = picked.length ? 'selection' : 'all';
  const batches = new Map();
  for (const c of Cube.all) {
    for (const [id, options] of Object.entries(sourceBatches(c))) {
      if (batches.has(id)) continue;
      const colors = options.colorMode === 'gradient' ? gradientColors(options).join(' → ') : options.color;
      batches.set(id, {id, options, label: `Editar contorno ${batches.size + 1} · ${c.name} · ${colors} · ${options.thickness} u`});
    }
  }
  const initial = {...sessionOptions, gradientMiddle: sessionOptions.gradientMiddle.slice(), scope, editBatch: '', preview: true};
  let outerThickness = 0;
  for (const c of resolve(scope).sources) {
    for (const options of Object.values(sourceBatches(c))) outerThickness = Math.max(outerThickness, options.thickness || 0);
  }
  if (outerThickness && initial.thickness <= outerThickness) {
    initial.thickness = Math.min(8, Math.round((outerThickness + 0.1) * 1000) / 1000);
    initial.preset = 'custom';
  }
  const textures = Texture.all.filter(t => !own(t));
  const target = textures.find(t => t === Texture.selected) || textures.find(t => t.uuid === initial.targetTexture) || textures[0];
  initial.targetTexture = target?.uuid || null;
  let draft = initial;
  dialog = new Dialog({id: 'easy_outline_dialog', title: 'Easy Outline', width: 440, darken: false,
    cancel_on_click_outside: false,
    buttons: ['Aplicar', 'Cancelar'],
    component: {
      data() { return {options: {...initial}, batches: [...batches.values()].map(({id, label}) => ({id, label})),
        pieces: 0, problem: '', previewPaused: false,
        sideLabels, sharedAtlas: !!sharedAtlas(), textures: textures.map(t => ({id: t.uuid, name: t.name})),
        swatches: [
          {label: 'Nieve', color: '#ffffff'}, {label: 'Tinta', color: '#171923'},
          {label: 'Dorado', color: '#967342'}, {label: 'Menta', color: '#66e3c4'},
          {label: 'Rosa', color: '#ec8cdb'}]}; },
      mounted() { schedulePreview(this.options, this); },
      computed: {
        rampStyle() { return {background: `linear-gradient(to bottom, ${gradientColors(this.options).join(', ')})`}; }
      },
      watch: {options: {deep: true, handler() { schedulePreview(this.options, this); }}},
      methods: {
        chooseBatch(id) {
          if (!this.options.editBatch) draft = {...this.options};
          const saved = batches.get(id)?.options;
          this.options = saved ? {...initial, ...saved, sides: saved.sides || [], gradientMiddle: (saved.gradientMiddle || []).slice(),
            editBatch: id, preview: this.options.preview} : {...draft};
          if (!textures.some(t => t.uuid === this.options.targetTexture)) this.options.targetTexture = target?.uuid || null;
        },
        toggleSide(side) {
          const current = this.options.sides;
          const next = current.includes(side) ? current.filter(value => value !== side) : [...current, side];
          this.options.sides = next.length === Object.keys(sideLabels).length ? [] : next;
        },
        preset(name) { this.options.preset = name; this.options.thickness = presets[name]; },
        custom() { this.options.preset = 'custom'; },
        addGradientColor() {
          const colors = gradientColors(this.options);
          const swatch = this.swatches.find(s => !colors.includes(s.color));
          this.options.gradientMiddle.push(swatch?.color || '#808080');
        },
        swapGradient() {
          [this.options.gradientTop, this.options.gradientBottom] =
            [this.options.gradientBottom, this.options.gradientTop];
          this.options.gradientMiddle.reverse();
        },
        remove() {
          if (!this.options.editBatch) return;
          try { removeOutlines(this.options.editBatch); dialog.hide(); dialog = null; } catch (e) { error(e); }
        },
        help() { help(); }
      },
      template: `<div class="eo-ui">
        <div class="eo-row" v-if="batches.length">
          <label for="eo-batch">Contorno</label>
          <select id="eo-batch" :value="options.editBatch" @change="chooseBatch($event.target.value)">
            <option value="">Crear otro contorno</option><option v-for="b in batches" :key="b.id" :value="b.id">{{b.label}}</option>
          </select>
        </div>
        <div class="eo-row" v-if="!options.editBatch">
          <label for="eo-scope">Aplicar a</label>
          <select id="eo-scope" v-model="options.scope"><option value="all">Todo el modelo visible</option><option value="selection">Selección actual</option></select>
        </div>

        <section class="eo-section" aria-labelledby="eo-color">
          <div class="eo-line"><h3 id="eo-color">Color</h3>
            <div class="eo-segments"><button :aria-pressed="options.colorMode === 'solid'" @click="options.colorMode = 'solid'">Sólido</button>
              <button :aria-pressed="options.colorMode === 'gradient'" @click="options.colorMode = 'gradient'">Degradado</button></div>
          </div>
          <div class="eo-line eo-palette" v-if="options.colorMode === 'solid'">
            <div class="eo-swatches"><button v-for="s in swatches" :key="s.color" :style="{'--swatch': s.color}"
              :title="s.label" :aria-label="s.label" :aria-pressed="options.color.toLowerCase() === s.color" @click="options.color = s.color"></button></div>
            <div class="eo-picker"><input type="color" aria-label="Color personalizado" v-model="options.color">
              <input id="eo-hex" type="text" aria-label="Código HEX" maxlength="7" spellcheck="false" v-model="options.color"></div>
          </div>
          <div v-else class="eo-gradient">
            <span class="eo-ramp" :style="rampStyle" aria-hidden="true"></span>
            <div class="eo-stops">
              <div class="eo-stop"><label for="eo-top">Arriba</label><div class="eo-picker"><input type="color" aria-label="Color superior" v-model="options.gradientTop">
                <input id="eo-top" type="text" maxlength="7" spellcheck="false" v-model="options.gradientTop"></div></div>
              <div class="eo-stop" v-for="(color, i) in options.gradientMiddle" :key="i"><label :for="'eo-mid-' + i">Intermedio {{i + 1}}</label>
                <div class="eo-picker"><input type="color" :aria-label="'Color intermedio ' + (i + 1)" v-model="options.gradientMiddle[i]">
                  <input :id="'eo-mid-' + i" type="text" maxlength="7" spellcheck="false" v-model="options.gradientMiddle[i]"></div>
                <button :aria-label="'Quitar color intermedio ' + (i + 1)" title="Quitar color" @click="options.gradientMiddle.splice(i, 1)">×</button></div>
              <div class="eo-stop"><label for="eo-bottom">Abajo</label><div class="eo-picker"><input type="color" aria-label="Color inferior" v-model="options.gradientBottom">
                <input id="eo-bottom" type="text" maxlength="7" spellcheck="false" v-model="options.gradientBottom"></div></div>
            </div>
            <div class="eo-gradient-actions"><button @click="addGradientColor">Añadir color</button>
              <button title="Invertir el orden de los colores" aria-label="Intercambiar colores" @click="swapGradient"><i class="material-icons" aria-hidden="true">swap_vert</i></button></div>
          </div>
        </section>

        <section class="eo-section" aria-labelledby="eo-thickness">
          <div class="eo-line"><h3 id="eo-thickness">Grosor</h3>
            <div class="eo-measure"><input type="number" aria-label="Grosor exacto" min="0.005" max="8" step="0.005" v-model.number="options.thickness" @input="custom"><span>u</span></div>
          </div>
          <input class="eo-range" type="range" aria-label="Grosor del contorno" min="0.025" max="1.5" step="0.025" v-model.number="options.thickness" @input="custom">
          <div class="eo-segments eo-presets"><button :aria-pressed="options.preset === 'fine'" @click="preset('fine')">Fino</button>
            <button :aria-pressed="options.preset === 'normal'" @click="preset('normal')">Normal</button>
            <button :aria-pressed="options.preset === 'bold'" @click="preset('bold')">Grueso</button></div>
        </section>

        <details class="eo-details eo-directions">
          <summary>Dirección <span>{{options.sides.length ? options.sides.map(s => sideLabels[s]).join(', ') : 'Todas'}}</span></summary>
          <div class="eo-sides"><button :aria-pressed="!options.sides.length" @click="options.sides = []">Todas</button>
            <button v-for="(label, side) in sideLabels" :key="side" :aria-pressed="options.sides.includes(side)" @click="toggleSide(side)">{{label}}</button></div>
          <p class="eo-hint">Puedes combinar lados. Los ejes giran con cada cubo.</p>
        </details>
        <details class="eo-details"><summary>Opciones adicionales</summary>
          <div class="eo-advanced">
            <label class="eo-check"><input type="checkbox" v-model="options.embedTexture">{{sharedAtlas ? 'Usar espacio libre en la textura de Bedrock' : 'Integrar el contorno en una textura existente'}}</label>
            <div class="eo-row" v-if="options.embedTexture && !sharedAtlas && textures.length"><label for="eo-target">Textura de destino</label>
              <select id="eo-target" v-model="options.targetTexture"><option v-for="t in textures" :key="t.id" :value="t.id">{{t.name}}</option></select></div>
            <p class="eo-hint" v-if="sharedAtlas && !options.embedTexture">Los colores nuevos se añadirán al pie del atlas.</p>
            <p class="eo-hint" v-else-if="options.embedTexture && !textures.length">Se creará una textura para el contorno.</p>
            <div class="eo-row"><label for="eo-geometry">Geometría</label>
              <select id="eo-geometry" v-model="options.clean"><option :value="false">Ligero</option><option :value="true">Uniones limpias</option></select></div>
            <p class="eo-hint">{{options.clean ? 'Recorta las caras interiores entre cubos. Puede generar más piezas.' : 'Genera una pieza por cubo.'}}</p>
            <div class="eo-line"><button @click="help">Ayuda</button><button v-if="options.editBatch" @click="remove">Quitar este contorno</button></div>
          </div>
        </details>
        <div class="eo-line eo-preview"><label class="eo-check"><input type="checkbox" v-model="options.preview">Vista previa</label>
          <span v-if="!problem && pieces">{{pieces}} {{pieces === 1 ? 'pieza' : 'piezas'}}</span></div>
        <p class="eo-problem" v-if="problem" role="alert">{{problem}}</p>
        <p class="eo-hint" v-else-if="previewPaused">Vista previa pausada por el tamaño del modelo. Puedes aplicar el contorno.</p>
      </div>`
    },
    onConfirm() {
      try { apply(dialog.content_vue.options); dialog = null; }
      catch (e) { error(e); return false; }
    },
    onCancel() { clearPreview(); dialog = null; }
  });
  // Dialog normally places an invisible modal blocker over the viewport.
  // Keep Blockbench's dialog buttons/keyboard behavior, but let canvas events through.
  const nativeFocus = dialog.focus;
  dialog.focus = function (...args) {
    const result = nativeFocus.apply(this, args);
    if (Dialog.open === this) document.getElementById('blackout').style.display = 'none';
    return result;
  };
  dialog.show();
  if (window.innerWidth >= 1100) {
    dialog.object.style.left = '20px';
    dialog.object.style.top = '62px';
  }
}
Plugin.register(ID, {
  title: 'Easy Outline', author: 'Pavito', icon: 'icon.png', version: '1.3.0',
  description: 'Contornos automáticos con color sólido o degradado para Minecraft.',
  tags: ['Minecraft: Bedrock Edition', 'Minecraft: Java Edition'], variant: 'both', min_version: '5.0.0',
  onload() {
    properties.push(new Property(Cube, 'object', META, {default: {}, exposed: false}));
    properties.push(new Property(Texture, 'object', META, {default: {}, exposed: false}));
    style = Blockbench.addCSS(`
      #easy_outline_dialog {min-width:0; max-width:calc(100vw - 16px); border-radius:8px}
      #easy_outline_dialog .dialog_content {margin:0; overflow:auto; max-height:calc(100vh - 190px)}
      #easy_outline_dialog .button_bar {margin:0; padding:10px 16px; border-top:1px solid var(--color-button)}
      #easy_outline_dialog .confirm_btn {background:var(--color-accent); color:var(--color-accent_text)}
      .eo-ui {padding:14px 18px; color:var(--color-text); font-size:13px; line-height:1.4}
      .eo-ui *, .eo-ui *::after {box-sizing:border-box}
      .eo-ui button, .eo-ui select {min-width:0; min-height:28px; height:auto; border-radius:4px; font:inherit}
      .eo-ui select {appearance:auto; width:100%; padding:4px 8px}
      .eo-ui :focus-visible {outline:2px solid var(--color-accent); outline-offset:2px}
      .eo-ui h3, .eo-ui p {margin:0}
      .eo-ui h3, .eo-details summary {font-size:13px; font-weight:600}
      .eo-row {display:grid; grid-template-columns:minmax(84px,1fr) minmax(0,2fr); align-items:center; gap:10px}
      .eo-row + .eo-row {margin-top:8px}
      .eo-line {display:flex; align-items:center; justify-content:space-between; gap:10px}
      .eo-section {margin-top:14px; padding:12px 0; border-top:1px solid var(--color-button)}
      .eo-section + .eo-section {margin-top:0}
      .eo-segments {display:flex; gap:2px; padding:2px; background:var(--color-back); border-radius:5px}
      .eo-segments button, .eo-sides button {background:transparent; padding:3px 10px; border:1px solid transparent}
      .eo-segments button[aria-pressed=true], .eo-sides button[aria-pressed=true] {background:var(--color-selected); color:var(--color-light); border-color:var(--color-subtle_text)}
      .eo-ui button:hover, .eo-details summary:hover {color:var(--color-light); background-color:var(--color-button)}
      .eo-palette, .eo-gradient {margin-top:10px}
      .eo-swatches {display:flex; align-items:center; gap:3px}
      .eo-swatches button {width:25px; min-height:25px; padding:3px; background:transparent; border:1px solid transparent; border-radius:50%}
      .eo-swatches button::after {content:''; display:block; width:100%; height:17px; border-radius:50%; border:1px solid var(--color-subtle_text); background:var(--swatch)}
      .eo-swatches button[aria-pressed=true] {border-color:var(--color-accent)}
      .eo-picker, .eo-measure {display:inline-flex; align-items:center; gap:4px; padding:2px 5px; border-radius:4px; background:var(--color-back)}
      .eo-picker input[type=color] {width:26px; height:24px; padding:0; background:transparent; cursor:pointer}
      .eo-picker input[type=text], .eo-measure input {padding:2px 3px; border:0; background:transparent; font-variant-numeric:tabular-nums}
      .eo-picker input[type=text] {width:8ch; text-transform:uppercase}
      .eo-gradient {display:grid; grid-template-columns:8px minmax(0,1fr); gap:8px 10px}
      .eo-ramp {border-radius:3px}
      .eo-stops {display:grid; gap:6px}
      .eo-stop {display:grid; grid-template-columns:6.5em max-content 28px; gap:6px; align-items:center}
      .eo-gradient-actions {grid-column:2; display:flex; gap:6px}
      .eo-gradient-actions i {font-size:17px; vertical-align:middle}
      .eo-measure input {width:8ch; text-align:right}
      .eo-range {display:block; width:100%; margin:7px 0}
      .eo-presets button {flex:1}
      .eo-details {border-top:1px solid var(--color-button)}
      .eo-details summary {display:flex; align-items:center; cursor:pointer; padding:10px 2px; list-style:none}
      .eo-details summary::-webkit-details-marker {display:none}
      .eo-details summary::after {content:''; width:7px; height:7px; flex:none; margin:0 4px 3px auto; border:solid var(--color-subtle_text); border-width:0 1.5px 1.5px 0; transform:rotate(45deg)}
      .eo-details[open] summary::after {transform:rotate(225deg); margin-bottom:-3px}
      .eo-details summary span, .eo-preview span, .eo-hint, .eo-measure span {font-size:12px; font-weight:400; color:var(--color-subtle_text)}
      .eo-details summary span {margin-left:8px}
      .eo-sides {display:grid; grid-template-columns:1fr 1fr; gap:4px}
      .eo-sides button {border-color:var(--color-button)}
      .eo-sides button:first-child {grid-column:1/-1}
      .eo-directions .eo-hint {margin:6px 0 12px}
      .eo-advanced {display:grid; gap:8px; padding-bottom:12px}
      .eo-check {display:inline-flex; gap:7px; align-items:center; cursor:pointer}
      .eo-preview {padding-top:10px; border-top:1px solid var(--color-button)}
      .eo-ui .eo-problem {padding:8px 10px; margin-top:8px; border-left:2px solid var(--color-warning); background:var(--color-back)}
      @media (max-width:420px) {
        .eo-ui {padding:10px 12px}
        .eo-palette {flex-wrap:wrap}
        .eo-row {grid-template-columns:minmax(72px,1fr) minmax(0,2fr)}
      }
    `);
    actions.push(new Action('easy_outline_open', {name: 'Easy Outline…', icon: 'border_outer',
      description: 'Crear o actualizar un contorno automáticamente', condition: supported, click: openDialog}));
    actions.push(new Action('easy_outline_remove', {name: 'Easy Outline: quitar todos los contornos', icon: 'layers_clear',
      condition: () => supported() && Cube.all.some(isOutline), click() { try { removeOutlines(); } catch (e) { error(e); } }}));
    actions.push(new Action('easy_outline_help', {name: 'Easy Outline: ayuda', icon: 'help_outline', click: help}));
    actions.push(new Action('easy_outline_export', {name: 'Easy Outline: exportar modelo + texturas', icon: 'folder_zip',
      condition: supported, click() { exportBundle().catch(error); }}));
    actions.push(new Action('easy_outline_export_entity', {name: 'Easy Outline: exportar entidad Bedrock', icon: 'inventory_2',
      condition: () => !!Project && Format.id === 'bedrock', click: exportBedrockEntity}));
    actions.forEach(action => MenuBar.addAction(action, 'tools'));
    const merge = new Action('easy_outline_merge_textures', {name: 'Unir texturas', icon: 'texture',
      description: 'Combinar las imágenes seleccionadas en un atlas y ajustar las UV del modelo',
      condition: () => supported() && selectedTextures().length > 1,
      click() { try { mergeTextures(); } catch (e) { error(e); } }});
    actions.push(merge);
    Texture.prototype.menu.addAction(merge, 1);
    document.addEventListener('contextmenu', openSelectedTextureMenu, true);
    Blockbench.on('select_project', closeDialogOnProjectChange);
    Blockbench.on('close_project', closeDialogOnProjectChange);
    Blockbench.on('update_selection', refreshSelectionPreview);
  },
  onunload() {
    document.removeEventListener('contextmenu', openSelectedTextureMenu, true);
    clearPreview();
    dialog?.hide(); dialog = null;
    actions.splice(0).forEach(a => a.delete());
    properties.splice(0).forEach(p => p.delete());
    style?.delete();
    Blockbench.removeListener('select_project', closeDialogOnProjectChange);
    Blockbench.removeListener('close_project', closeDialogOnProjectChange);
    Blockbench.removeListener('update_selection', refreshSelectionPreview);
  }
});

})();
