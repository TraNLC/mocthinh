import { Canvas, FabricImage, Rect, StaticCanvas, Textbox } from 'fabric';
import { formatPrice, matchRecordsToImages, rowsFromMatrix, safeFileName, uniqueOutputNames, validateRecord } from './core.js';

const $ = id => document.getElementById(id);
const DEFAULT_DESIGN = {
  width: 1080, height: 1080, fontFamily: 'Be Vietnam Pro', textColor: '#18212f', priceColor: '#d92d20',
  boxColor: '#ffffff', boxOpacity: 0.92, boxRadius: 24, titleSize: 46, priceSize: 70,
  overlay: { left: 64, top: 706, scaleX: 1, scaleY: 1, angle: 0 }
};
const LAYOUTS = {
  single: { name: 'Một ảnh', slots: [[0, 0, 1, 1]] },
  duo: { name: 'Hai ảnh dọc', slots: [[0, 0, .58, 1], [.59, 0, .41, 1]] },
  split: { name: 'Hai ảnh ngang', slots: [[0, 0, 1, .58], [0, .59, 1, .41]] },
  trio: { name: 'Ba ảnh', slots: [[0, 0, .62, 1], [.63, 0, .37, .495], [.63, .505, .37, .495]] },
  quad: { name: 'Bốn ảnh', slots: [[0, 0, .495, .495], [.505, 0, .495, .495], [0, .505, .495, .495], [.505, .505, .495, .495]] }
};
const state = {
  records: [], imageAssets: [], activeId: null, excelName: '', renderToken: 0,
  design: loadDesign(), canvas: null, mainImages: [], selectedSlot: 0, overlay: null
};

function loadDesign() {
  try { return { ...structuredClone(DEFAULT_DESIGN), ...JSON.parse(localStorage.getItem('mt-price-design') || '{}') }; }
  catch { return structuredClone(DEFAULT_DESIGN); }
}

function activeRecord() { return state.records.find(record => record.id === state.activeId) || null; }
function readyRecords() { return state.records.filter(record => validateRecord(record).ready); }

function toast(message, type = '') {
  const item = document.createElement('div'); item.className = `toast ${type}`; item.textContent = message;
  $('toast-region').append(item); setTimeout(() => item.remove(), 3400);
}

function initCanvas() {
  state.canvas = new Canvas('editor-canvas', {
    width: state.design.width, height: state.design.height, backgroundColor: '#ffffff', preserveObjectStacking: true,
    selectionColor: 'rgba(21,94,239,.12)', selectionBorderColor: '#155eef'
  });
  state.canvas.on('object:modified', ({ target }) => {
    const record = activeRecord();
    if (target?.data?.role === 'mainImage' && record) {
      record.imageTransforms ||= [];
      record.imageTransforms[target.data.slot] = objectTransform(target);
    }
    if (target?.data?.role === 'overlay') state.design.overlay = { ...state.design.overlay, left: target.left, top: target.top };
    markChanged();
  });
  state.canvas.on('object:moving', ({ target }) => { if (target?.data?.role === 'overlay') syncOverlayChildren(state.canvas, target); });
  state.canvas.on('selection:created', ({ selected }) => selectCanvasSlot(selected?.[0]));
  state.canvas.on('selection:updated', ({ selected }) => selectCanvasSlot(selected?.[0]));
  window.addEventListener('resize', fitEditorToShell);
  fitEditorToShell();
}

function selectCanvasSlot(object) {
  if (object?.data?.role !== 'mainImage') return;
  state.selectedSlot = object.data.slot;
  renderAssignedImages();
}

function objectTransform(object) {
  return { left: object.left, top: object.top, scaleX: object.scaleX, scaleY: object.scaleY, angle: object.angle || 0 };
}

function slotRect(layoutId, index) {
  const slot = (LAYOUTS[layoutId] || LAYOUTS.single).slots[index] || LAYOUTS.single.slots[0];
  const gap = (LAYOUTS[layoutId]?.slots.length || 1) > 1 ? 8 : 0;
  return { left: slot[0] * state.design.width + gap, top: slot[1] * state.design.height + gap, width: slot[2] * state.design.width - gap * 2, height: slot[3] * state.design.height - gap * 2 };
}

function fitTransform(image, mode = 'cover', rect = slotRect('single', 0)) {
  const scale = mode === 'cover' ? Math.max(rect.width / image.width, rect.height / image.height) : Math.min(rect.width / image.width, rect.height / image.height);
  return { left: rect.left + (rect.width - image.width * scale) / 2, top: rect.top + (rect.height - image.height * scale) / 2, scaleX: scale, scaleY: scale, angle: 0 };
}

function fitEditorToShell() {
  if (!state.canvas) return;
  const shell = $('canvas-shell'); const availableW = Math.max(200, shell.clientWidth - 64); const availableH = Math.max(200, shell.clientHeight - 64);
  const scale = Math.min(availableW / state.design.width, availableH / state.design.height, 1);
  const displayWidth = Math.round(state.design.width * scale); const displayHeight = Math.round(state.design.height * scale);
  state.canvas.setDimensions({ width: displayWidth, height: displayHeight }, { cssOnly: true });
  state.canvas.wrapperEl.style.width = `${displayWidth}px`; state.canvas.wrapperEl.style.height = `${displayHeight}px`;
  state.canvas.calcOffset();
}

async function loadFabricImage(url) {
  const image = await FabricImage.fromURL(url);
  if (!image?.width || !image?.height) throw new Error('Không đọc được kích thước ảnh');
  return image;
}

function createOverlayObjects(record, selectable = true) {
  const d = state.design; const width = 820; const height = 304; const pad = 34;
  const at = (offsetX, offsetY) => ({ left: d.overlay.left + offsetX, top: d.overlay.top + offsetY, originX: 'left', originY: 'top', data: { role: 'overlayChild', offsetX, offsetY }, selectable: false, evented: false });
  const box = new Rect({ left: d.overlay.left, top: d.overlay.top, originX: 'left', originY: 'top', width, height, rx: d.boxRadius, ry: d.boxRadius, fill: d.boxColor, opacity: d.boxOpacity, selectable, evented: selectable, data: { role: 'overlay' }, hasControls: false, lockRotation: true, cornerColor: '#155eef', borderColor: '#155eef', transparentCorners: false });
  const title = new Textbox(record.productName || 'TÊN SẢN PHẨM', { ...at(pad, 24), width: 540, fontFamily: d.fontFamily, fontSize: d.titleSize, fontWeight: 800, fill: d.textColor, lineHeight: 1.05 });
  const code = new Textbox(record.code ? `Mã: ${record.code}` : '', { ...at(598, 36), width: 185, textAlign: 'right', fontFamily: d.fontFamily, fontSize: 22, fontWeight: 700, fill: d.textColor });
  const size = new Textbox(record.size ? `Kích thước: ${record.size}` : '', { ...at(pad, 112), width: 750, fontFamily: d.fontFamily, fontSize: 22, fontWeight: 500, fill: d.textColor });
  const material = new Textbox(record.material ? `Chất liệu: ${record.material}` : '', { ...at(pad, 154), width: 750, fontFamily: d.fontFamily, fontSize: 20, fontWeight: 400, fill: d.textColor, lineHeight: 1.15 });
  const price = new Textbox(record.price ? `${formatPrice(record.price)} ₫` : 'CHƯA CÓ GIÁ', { ...at(pad, 218), width: 750, fontFamily: d.fontFamily, fontSize: d.priceSize, fontWeight: 800, fill: d.priceColor });
  return [box, title, code, size, material, price];
}

function syncOverlayChildren(canvas, box) {
  canvas.getObjects().filter(object => object.data?.role === 'overlayChild').forEach(object => { object.set({ left: box.left + object.data.offsetX, top: box.top + object.data.offsetY }); object.setCoords(); });
  canvas.requestRenderAll();
}

async function buildScene(canvas, record, interactive = false) {
  canvas.clear(); canvas.backgroundColor = '#ffffff';
  const assets = record?.images?.length ? record.images : (record?.image ? [record.image] : []);
  if (!assets.length) { canvas.requestRenderAll(); return {}; }
  const layout = LAYOUTS[record.layoutId] || LAYOUTS.single;
  const loadedImages = [];
  for (let index = 0; index < layout.slots.length; index++) {
    const asset = assets[index]; if (!asset) continue;
    const image = await loadFabricImage(asset.url); const rect = slotRect(record.layoutId, index);
    const clip = new Rect({ ...rect, absolutePositioned: true, fill: '#000', rx: 10, ry: 10 });
    image.set({ ...(record.imageTransforms?.[index] || fitTransform(image, 'cover', rect)), originX: 'left', originY: 'top', selectable: interactive, evented: interactive, clipPath: clip, data: { role: 'mainImage', slot: index }, cornerColor: '#155eef', borderColor: '#155eef', transparentCorners: false, cornerStyle: 'circle' });
    loadedImages.push(image); canvas.add(image);
  }
  const overlayObjects = createOverlayObjects(record, interactive); const overlay = overlayObjects[0];
  canvas.add(...overlayObjects); canvas.requestRenderAll();
  return { images: loadedImages, overlay };
}

async function renderPreview() {
  const token = ++state.renderToken; const record = activeRecord();
  $('canvas-empty').hidden = Boolean(record?.images?.length || record?.image); $('export-current').disabled = !validateRecord(record || {}).ready;
  if (!(record?.images?.length || record?.image)) { state.canvas.clear(); state.canvas.backgroundColor = '#ffffff'; state.canvas.requestRenderAll(); updateActiveForm(); return; }
  try {
    const scene = await buildScene(state.canvas, record, true); if (token !== state.renderToken) return;
    state.mainImages = scene.images; state.overlay = scene.overlay; state.canvas.setActiveObject(state.mainImages[state.selectedSlot] || state.overlay); state.canvas.requestRenderAll(); fitEditorToShell();
  } catch (error) { toast(`Không mở được ảnh: ${error.message}`, 'error'); }
  updateActiveForm();
}

function renderRecordList() {
  const list = $('record-list'); list.replaceChildren();
  const query = $('record-search').value.trim().toLowerCase(); const filter = $('status-filter').value;
  const shown = state.records.filter(record => {
    const validation = validateRecord(record); const matches = `${record.code} ${record.productName} ${record.imageFile}`.toLowerCase().includes(query);
    return matches && (filter === 'all' || (filter === 'ready' ? validation.ready : !validation.ready));
  });
  if (!shown.length) { const empty = document.createElement('div'); empty.className = 'empty-state'; empty.innerHTML = '<strong>Không có sản phẩm</strong><span>Kiểm tra bộ lọc hoặc file Excel</span>'; list.append(empty); }
  shown.forEach(record => {
    const validation = validateRecord(record); const card = document.createElement('button'); card.type = 'button'; card.className = `record-card${record.id === state.activeId ? ' active' : ''}`;
    const thumbAsset = record.images?.[0] || record.image; const thumb = thumbAsset ? Object.assign(document.createElement('img'), { className: 'record-thumb', src: thumbAsset.url, alt: '' }) : Object.assign(document.createElement('div'), { className: 'record-thumb missing', textContent: '!' });
    const info = document.createElement('div'); info.className = 'record-info'; const strong = document.createElement('strong'); strong.textContent = record.productName || record.code || `Dòng ${record.excelRow}`; const span = document.createElement('span'); span.textContent = validation.ready ? `${record.code || 'Không mã'} · ${record.price} ₫` : validation.issues.join(' · '); info.append(strong, span);
    const dot = document.createElement('span'); dot.className = `dot${validation.ready ? '' : ' error'}`; card.append(thumb, info, dot); card.addEventListener('click', () => selectRecord(record.id)); list.append(card);
  });
  const ready = readyRecords().length; $('record-counter').textContent = `${state.records.length} sản phẩm · ${ready} sẵn sàng`; $('export-all').disabled = ready === 0;
  $('save-state').textContent = state.records.length ? `${ready}/${state.records.length} sẵn sàng` : 'Chưa có dữ liệu';
}

function selectRecord(id) { state.activeId = id; state.selectedSlot = 0; renderRecordList(); renderPreview(); }

function navigateRecord(direction) {
  if (!state.records.length) return;
  const current = Math.max(0, state.records.findIndex(record => record.id === state.activeId));
  const next = Math.min(state.records.length - 1, Math.max(0, current + direction));
  if (next !== current) selectRecord(state.records[next].id);
}

function navigateImage(direction) {
  const record = activeRecord(); if (!record) return;
  const count = (LAYOUTS[record.layoutId] || LAYOUTS.single).slots.length;
  state.selectedSlot = (state.selectedSlot + direction + count) % count;
  const image = state.mainImages[state.selectedSlot]; if (image) state.canvas.setActiveObject(image);
  renderAssignedImages();
}

function updateNavigation() {
  const index = state.records.findIndex(record => record.id === state.activeId); const total = state.records.length;
  const previous = index > 0 ? state.records[index - 1] : null; const next = index >= 0 && index < total - 1 ? state.records[index + 1] : null;
  $('previous-record').disabled = !previous; $('next-record').disabled = !next;
  $('previous-record-label').textContent = previous ? (previous.code || previous.productName || `Dòng ${previous.excelRow}`) : '—';
  $('next-record-label').textContent = next ? (next.code || next.productName || `Dòng ${next.excelRow}`) : '—';
  $('record-position').textContent = total ? `${index + 1} / ${total}` : '0 / 0';
  $('record-progress-bar').style.width = total ? `${((index + 1) / total) * 100}%` : '0%';
}

function updateActiveForm() {
  const record = activeRecord(); const keys = ['productName', 'code', 'size', 'material', 'price', 'imageFile'];
  keys.forEach(key => { $(`field-${key}`).value = record?.[key] || ''; $(`field-${key}`).disabled = !record; });
  const status = $('active-status'); const validation = validateRecord(record || {}); status.className = `status-pill ${record ? (validation.ready ? 'ready' : 'error') : 'neutral'}`; status.textContent = record ? (validation.ready ? 'Sẵn sàng' : validation.issues.join(', ')) : '—';
  $('active-record-label').textContent = record ? `${record.productName || 'Sản phẩm'}${record.code ? ` · ${record.code}` : ''}` : 'Chưa chọn sản phẩm';
  document.querySelectorAll('.layout-card').forEach(button => button.classList.toggle('active', button.dataset.layout === (record?.layoutId || 'single')));
  renderAssignedImages(); updateNavigation();
}

function rematchImages() {
  state.records = matchRecordsToImages(state.records, state.imageAssets);
  if (!state.activeId && state.records.length) state.activeId = state.records[0].id;
  renderRecordList(); renderPreview();
}

function renderAssetTray() {
  const tray = $('asset-tray'); tray.replaceChildren();
  if (!state.imageAssets.length) { tray.innerHTML = '<span class="asset-empty">Ảnh đã tải lên sẽ hiện ở đây</span>'; return; }
  state.imageAssets.forEach((asset, index) => {
    const item = document.createElement('button'); item.type = 'button'; item.className = 'asset-item'; item.draggable = true; item.title = asset.name;
    const image = document.createElement('img'); image.src = asset.url; image.alt = ''; const label = document.createElement('span'); label.textContent = asset.name; item.append(image, label);
    item.addEventListener('dragstart', event => event.dataTransfer.setData('text/asset-index', String(index)));
    item.addEventListener('click', () => assignAsset(index, state.selectedSlot)); tray.append(item);
  });
}

function renderAssignedImages() {
  const wrap = $('assigned-images'); wrap.replaceChildren(); const record = activeRecord();
  const count = (LAYOUTS[record?.layoutId] || LAYOUTS.single).slots.length;
  for (let index = 0; index < count; index++) {
    const asset = record?.images?.[index]; const slot = document.createElement('button'); slot.type = 'button'; slot.className = `assigned-slot${index === state.selectedSlot ? ' active' : ''}`;
    if (asset) { const image = document.createElement('img'); image.src = asset.url; image.alt = ''; slot.append(image); }
    else { const plus = document.createElement('b'); plus.textContent = '+'; slot.append(plus); }
    const badge = document.createElement('span'); badge.textContent = String(index + 1); const caption = document.createElement('small'); caption.textContent = asset?.name || 'Thả ảnh'; slot.append(badge, caption);
    slot.addEventListener('click', () => { state.selectedSlot = index; const image = state.mainImages[index]; if (image) state.canvas.setActiveObject(image); renderAssignedImages(); });
    slot.addEventListener('dragover', event => { event.preventDefault(); slot.classList.add('dragover'); });
    slot.addEventListener('dragleave', () => slot.classList.remove('dragover'));
    slot.addEventListener('drop', event => { event.preventDefault(); slot.classList.remove('dragover'); assignAsset(Number(event.dataTransfer.getData('text/asset-index')), index); });
    wrap.append(slot);
  }
  $('image-position').textContent = `Ảnh ${Math.min(state.selectedSlot + 1, count)} / ${count}`;
  $('previous-image').disabled = !record || count < 2; $('next-image').disabled = !record || count < 2;
}

function assignAsset(assetIndex, slotIndex) {
  const record = activeRecord(); const asset = state.imageAssets[assetIndex]; if (!record || !asset || slotIndex > 3) return;
  record.images ||= []; record.imageTransforms ||= []; record.images[slotIndex] = asset; record.image = record.images[0] || asset; record.imageTransforms[slotIndex] = null;
  state.selectedSlot = slotIndex; renderRecordList(); renderPreview(); markChanged();
}

function applyLayout(layoutId) {
  const record = activeRecord(); if (!record || !LAYOUTS[layoutId]) return;
  record.layoutId = layoutId; record.imageTransforms = []; state.selectedSlot = 0;
  document.querySelectorAll('.layout-card').forEach(button => button.classList.toggle('active', button.dataset.layout === layoutId));
  renderPreview(); markChanged();
}

async function importExcel(file) {
  try {
    const { read, utils } = await import('xlsx');
    const buffer = await file.arrayBuffer();
    const workbook = file.name.toLowerCase().endsWith('.csv')
      ? read(new TextDecoder('utf-8').decode(buffer), { type: 'string', cellDates: false })
      : read(buffer, { type: 'array', cellDates: false });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const matrix = utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' }); const result = rowsFromMatrix(matrix);
    if (result.errors.length) throw new Error(result.errors.join('. '));
    state.records = matchRecordsToImages(result.records, state.imageAssets); state.activeId = state.records[0]?.id || null; state.excelName = file.name;
    $('excel-summary').textContent = `${file.name} · ${state.records.length} dòng`; renderRecordList(); await renderPreview(); toast(`Đã đọc ${state.records.length} sản phẩm`, 'success');
  } catch (error) { toast(`Lỗi Excel: ${error.message}`, 'error'); $('excel-input').value = ''; }
}

function importImages(files) {
  state.imageAssets.forEach(asset => URL.revokeObjectURL(asset.url));
  state.imageAssets = [...files].map(file => ({ name: file.name, file, url: URL.createObjectURL(file) }));
  $('image-summary').textContent = `${state.imageAssets.length} ảnh đã chọn`; renderAssetTray(); rematchImages(); toast(`Đã nạp ${state.imageAssets.length} ảnh`, 'success');
}

function setImageFit(mode) {
  const record = activeRecord(); const image = state.mainImages[state.selectedSlot] || state.mainImages[0]; if (!record || !image) return;
  state.selectedSlot = image.data.slot; const transform = fitTransform(image, mode, slotRect(record.layoutId, state.selectedSlot)); record.imageTransforms ||= []; record.imageTransforms[state.selectedSlot] = transform; image.set(transform); image.setCoords(); state.canvas.requestRenderAll(); markChanged();
}

function applyDesignControls() {
  Object.assign(state.design, {
    fontFamily: $('font-family').value, textColor: $('text-color').value, priceColor: $('price-color').value, boxColor: $('box-color').value,
    titleSize: Number($('title-size').value), priceSize: Number($('price-size').value), boxOpacity: Number($('box-opacity').value) / 100, boxRadius: Number($('box-radius').value)
  });
  $('box-opacity-value').textContent = `${$('box-opacity').value}%`; $('box-radius-value').textContent = $('box-radius').value; markChanged(); renderPreview();
}

function markChanged() { $('save-state').textContent = 'Thiết kế chưa lưu'; }
function saveDesign() { localStorage.setItem('mt-price-design', JSON.stringify(state.design)); $('save-state').textContent = 'Đã lưu thiết kế'; toast('Đã lưu thiết kế trên máy', 'success'); }

function resetLayout() {
  const dimensions = { width: state.design.width, height: state.design.height }; state.design = { ...structuredClone(DEFAULT_DESIGN), ...dimensions };
  syncDesignControls(); state.records.forEach(record => { record.imageTransforms = []; record.layoutId = 'single'; }); renderPreview(); markChanged();
}

function syncDesignControls() {
  $('font-family').value = state.design.fontFamily; $('text-color').value = state.design.textColor; $('price-color').value = state.design.priceColor; $('box-color').value = state.design.boxColor;
  $('title-size').value = state.design.titleSize; $('price-size').value = state.design.priceSize; $('box-opacity').value = Math.round(state.design.boxOpacity * 100); $('box-radius').value = state.design.boxRadius;
  $('box-opacity-value').textContent = `${Math.round(state.design.boxOpacity * 100)}%`; $('box-radius-value').textContent = state.design.boxRadius;
}

async function renderRecordBlob(record) {
  const element = document.createElement('canvas'); const canvas = new StaticCanvas(element, { width: state.design.width, height: state.design.height, backgroundColor: '#ffffff', enableRetinaScaling: false });
  await buildScene(canvas, record, false); canvas.requestRenderAll();
  const out = canvas.toCanvasElement(1); const blob = await new Promise((resolve, reject) => out.toBlob(value => value ? resolve(value) : reject(new Error('Không tạo được PNG')), 'image/png', 1));
  canvas.dispose(); return blob;
}

function downloadBlob(blob, name) { const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); }

async function exportCurrent() {
  const record = activeRecord(); if (!validateRecord(record || {}).ready) return toast('Sản phẩm còn thiếu ảnh hoặc giá', 'error');
  try { $('export-current').disabled = true; await document.fonts.ready; const blob = await renderRecordBlob(record); downloadBlob(blob, `${safeFileName(record.code || record.productName)}.png`); toast('Đã xuất ảnh', 'success'); }
  catch (error) { toast(`Xuất ảnh lỗi: ${error.message}`, 'error'); } finally { $('export-current').disabled = false; }
}

async function exportAll() {
  const records = readyRecords(); if (!records.length) return;
  $('export-overlay').hidden = false; $('export-progress-bar').style.width = '0%';
  try {
    const { zipSync } = await import('fflate');
    await document.fonts.ready; const names = uniqueOutputNames(records); const files = {};
    for (let i = 0; i < records.length; i++) {
      $('export-progress').textContent = `${i + 1}/${records.length} · ${records[i].code || records[i].productName}`;
      const blob = await renderRecordBlob(records[i]); files[names[i]] = new Uint8Array(await blob.arrayBuffer()); $('export-progress-bar').style.width = `${Math.round((i + 1) / records.length * 100)}%`;
    }
    const zipped = zipSync(files, { level: 6 }); downloadBlob(new Blob([zipped], { type: 'application/zip' }), `anh-da-chen-gia-${new Date().toISOString().slice(0, 10)}.zip`); toast(`Đã xuất ${records.length} ảnh`, 'success');
  } catch (error) { toast(`Xuất ZIP lỗi: ${error.message}`, 'error'); } finally { $('export-overlay').hidden = true; }
}

async function downloadTemplate() {
  const { utils, writeFileXLSX } = await import('xlsx');
  const sheet = utils.aoa_to_sheet([['Tên file ảnh', 'Tên file ảnh 2', 'Tên file ảnh 3', 'Tên file ảnh 4', 'Mã sản phẩm', 'Tên sản phẩm', 'Kích thước', 'Chất liệu', 'Giá'], ['sofa-a01.jpg', 'sofa-a01-2.jpg', '', '', 'A01', 'Sofa Milano', '2800 × 950 mm', 'Da bò Ý', 15700000]]);
  sheet['!cols'] = [{ wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 16 }, { wch: 28 }, { wch: 22 }, { wch: 28 }, { wch: 16 }]; const workbook = utils.book_new(); utils.book_append_sheet(workbook, sheet, 'Sản phẩm'); writeFileXLSX(workbook, 'mau-du-lieu-chen-gia.xlsx');
}

function changeCanvasSize(value) {
  const [width, height] = value.split('x').map(Number); const oldW = state.design.width; const oldH = state.design.height;
  state.design.overlay.left *= width / oldW; state.design.overlay.top *= height / oldH; state.design.width = width; state.design.height = height;
  state.records.forEach(record => { record.imageTransforms = []; }); state.canvas.setDimensions({ width, height }); renderPreview(); fitEditorToShell(); markChanged();
}

function bindEvents() {
  $('excel-input').addEventListener('change', event => event.target.files[0] && importExcel(event.target.files[0])); $('image-input').addEventListener('change', event => importImages(event.target.files));
  $('record-search').addEventListener('input', renderRecordList); $('status-filter').addEventListener('change', renderRecordList); $('rematch-images').addEventListener('click', rematchImages);
  ['productName', 'code', 'size', 'material', 'price', 'imageFile'].forEach(key => $(`field-${key}`).addEventListener('input', event => { const record = activeRecord(); if (!record) return; record[key] = key === 'price' ? formatPrice(event.target.value) : event.target.value; renderRecordList(); renderPreview(); }));
  ['font-family', 'text-color', 'price-color', 'box-color', 'title-size', 'price-size', 'box-opacity', 'box-radius'].forEach(id => $(id).addEventListener('input', applyDesignControls));
  $('fit-image').addEventListener('click', () => setImageFit('contain')); $('cover-image').addEventListener('click', () => setImageFit('cover')); $('save-design').addEventListener('click', saveDesign); $('reset-layout').addEventListener('click', resetLayout);
  $('previous-record').addEventListener('click', () => navigateRecord(-1)); $('next-record').addEventListener('click', () => navigateRecord(1));
  $('previous-image').addEventListener('click', () => navigateImage(-1)); $('next-image').addEventListener('click', () => navigateImage(1));
  document.querySelectorAll('.layout-card').forEach(button => button.addEventListener('click', () => applyLayout(button.dataset.layout)));
  const shell = $('canvas-shell'); shell.addEventListener('dragover', event => event.preventDefault()); shell.addEventListener('drop', event => { event.preventDefault(); const index = Number(event.dataTransfer.getData('text/asset-index')); if (!Number.isInteger(index)) return; const record = activeRecord(); if (!record) return; const rect = shell.getBoundingClientRect(); const layout = LAYOUTS[record.layoutId] || LAYOUTS.single; const x = (event.clientX - rect.left) / rect.width; const y = (event.clientY - rect.top) / rect.height; let slot = 0; let best = Infinity; layout.slots.forEach((s, i) => { const distance = Math.hypot(x - (s[0] + s[2] / 2), y - (s[1] + s[3] / 2)); if (distance < best) { best = distance; slot = i; } }); assignAsset(index, slot); });
  $('export-current').addEventListener('click', exportCurrent); $('export-all').addEventListener('click', exportAll); $('download-template').addEventListener('click', downloadTemplate); $('canvas-preset').addEventListener('change', event => changeCanvasSize(event.target.value));
  document.addEventListener('keydown', event => { if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || event.ctrlKey || event.metaKey || event.altKey) return; if (event.key === 'ArrowLeft') { event.preventDefault(); navigateRecord(-1); } if (event.key === 'ArrowRight') { event.preventDefault(); navigateRecord(1); } });
}

initCanvas(); syncDesignControls(); bindEvents(); renderAssetTray(); updateActiveForm(); renderRecordList();
