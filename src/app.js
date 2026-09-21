import { Canvas, FabricImage, Rect, StaticCanvas, Textbox } from 'fabric';
import { formatPrice, matchRecordsToImages, rowsFromMatrix, safeFileName, uniqueOutputNames, validateRecord } from './core.js';

const $ = id => document.getElementById(id);
const DEFAULT_DESIGN = {
  width: 1080, height: 1080, fontFamily: 'Be Vietnam Pro', textColor: '#18212f', priceColor: '#d92d20',
  boxColor: '#ffffff', boxOpacity: 0.92, boxRadius: 24, titleSize: 46, priceSize: 70,
  overlay: { left: 64, top: 706, scaleX: 1, scaleY: 1, angle: 0 }
};
const state = {
  records: [], imageAssets: [], activeId: null, excelName: '', renderToken: 0,
  design: loadDesign(), canvas: null, mainImage: null, overlay: null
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
    if (target?.data?.role === 'mainImage' && record) record.imageTransform = objectTransform(target);
    if (target?.data?.role === 'overlay') state.design.overlay = { ...state.design.overlay, left: target.left, top: target.top };
    markChanged();
  });
  state.canvas.on('object:moving', ({ target }) => { if (target?.data?.role === 'overlay') syncOverlayChildren(state.canvas, target); });
  window.addEventListener('resize', fitEditorToShell);
  fitEditorToShell();
}

function objectTransform(object) {
  return { left: object.left, top: object.top, scaleX: object.scaleX, scaleY: object.scaleY, angle: object.angle || 0 };
}

function fitTransform(image, mode = 'contain') {
  const scale = mode === 'cover'
    ? Math.max(state.design.width / image.width, state.design.height / image.height)
    : Math.min(state.design.width / image.width, state.design.height / image.height);
  return { left: (state.design.width - image.width * scale) / 2, top: (state.design.height - image.height * scale) / 2, scaleX: scale, scaleY: scale, angle: 0 };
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
  if (!record?.image) { canvas.requestRenderAll(); return {}; }
  const image = await loadFabricImage(record.image.url);
  image.set({ ...(record.imageTransform || fitTransform(image, 'contain')), originX: 'left', originY: 'top', selectable: interactive, evented: interactive, data: { role: 'mainImage' }, cornerColor: '#155eef', borderColor: '#155eef', transparentCorners: false, cornerStyle: 'circle' });
  const overlayObjects = createOverlayObjects(record, interactive); const overlay = overlayObjects[0];
  canvas.add(image); canvas.add(...overlayObjects); canvas.requestRenderAll();
  return { image, overlay };
}

async function renderPreview() {
  const token = ++state.renderToken; const record = activeRecord();
  $('canvas-empty').hidden = Boolean(record?.image); $('export-current').disabled = !validateRecord(record || {}).ready;
  if (!record?.image) { state.canvas.clear(); state.canvas.backgroundColor = '#ffffff'; state.canvas.requestRenderAll(); updateActiveForm(); return; }
  try {
    const scene = await buildScene(state.canvas, record, true); if (token !== state.renderToken) return;
    state.mainImage = scene.image; state.overlay = scene.overlay; state.canvas.setActiveObject(state.overlay); state.canvas.requestRenderAll(); fitEditorToShell();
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
    const thumb = record.image ? Object.assign(document.createElement('img'), { className: 'record-thumb', src: record.image.url, alt: '' }) : Object.assign(document.createElement('div'), { className: 'record-thumb missing', textContent: '!' });
    const info = document.createElement('div'); info.className = 'record-info'; const strong = document.createElement('strong'); strong.textContent = record.productName || record.code || `Dòng ${record.excelRow}`; const span = document.createElement('span'); span.textContent = validation.ready ? `${record.code || 'Không mã'} · ${record.price} ₫` : validation.issues.join(' · '); info.append(strong, span);
    const dot = document.createElement('span'); dot.className = `dot${validation.ready ? '' : ' error'}`; card.append(thumb, info, dot); card.addEventListener('click', () => selectRecord(record.id)); list.append(card);
  });
  const ready = readyRecords().length; $('record-counter').textContent = `${state.records.length} sản phẩm · ${ready} sẵn sàng`; $('export-all').disabled = ready === 0;
  $('save-state').textContent = state.records.length ? `${ready}/${state.records.length} sẵn sàng` : 'Chưa có dữ liệu';
}

function selectRecord(id) { state.activeId = id; renderRecordList(); renderPreview(); }

function updateActiveForm() {
  const record = activeRecord(); const keys = ['productName', 'code', 'size', 'material', 'price', 'imageFile'];
  keys.forEach(key => { $(`field-${key}`).value = record?.[key] || ''; $(`field-${key}`).disabled = !record; });
  const status = $('active-status'); const validation = validateRecord(record || {}); status.className = `status-pill ${record ? (validation.ready ? 'ready' : 'error') : 'neutral'}`; status.textContent = record ? (validation.ready ? 'Sẵn sàng' : validation.issues.join(', ')) : '—';
  $('active-record-label').textContent = record ? `${record.productName || 'Sản phẩm'}${record.code ? ` · ${record.code}` : ''}` : 'Chưa chọn sản phẩm';
}

function rematchImages() {
  state.records = matchRecordsToImages(state.records, state.imageAssets);
  if (!state.activeId && state.records.length) state.activeId = state.records[0].id;
  renderRecordList(); renderPreview();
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
  $('image-summary').textContent = `${state.imageAssets.length} ảnh đã chọn`; rematchImages(); toast(`Đã nạp ${state.imageAssets.length} ảnh`, 'success');
}

function setImageFit(mode) {
  const record = activeRecord(); if (!record || !state.mainImage) return;
  record.imageTransform = fitTransform(state.mainImage, mode); state.mainImage.set(record.imageTransform); state.mainImage.setCoords(); state.canvas.requestRenderAll(); markChanged();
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
  syncDesignControls(); state.records.forEach(record => { record.imageTransform = null; }); renderPreview(); markChanged();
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
  const sheet = utils.aoa_to_sheet([['Tên file ảnh', 'Mã sản phẩm', 'Tên sản phẩm', 'Kích thước', 'Chất liệu', 'Giá'], ['sofa-a01.jpg', 'A01', 'Sofa Milano', '2800 × 950 mm', 'Da bò Ý', 15700000]]);
  sheet['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 28 }, { wch: 22 }, { wch: 28 }, { wch: 16 }]; const workbook = utils.book_new(); utils.book_append_sheet(workbook, sheet, 'Sản phẩm'); writeFileXLSX(workbook, 'mau-du-lieu-chen-gia.xlsx');
}

function changeCanvasSize(value) {
  const [width, height] = value.split('x').map(Number); const oldW = state.design.width; const oldH = state.design.height;
  state.design.overlay.left *= width / oldW; state.design.overlay.top *= height / oldH; state.design.width = width; state.design.height = height;
  state.records.forEach(record => { record.imageTransform = null; }); state.canvas.setDimensions({ width, height }); renderPreview(); fitEditorToShell(); markChanged();
}

function bindEvents() {
  $('excel-input').addEventListener('change', event => event.target.files[0] && importExcel(event.target.files[0])); $('image-input').addEventListener('change', event => importImages(event.target.files));
  $('record-search').addEventListener('input', renderRecordList); $('status-filter').addEventListener('change', renderRecordList); $('rematch-images').addEventListener('click', rematchImages);
  ['productName', 'code', 'size', 'material', 'price', 'imageFile'].forEach(key => $(`field-${key}`).addEventListener('input', event => { const record = activeRecord(); if (!record) return; record[key] = key === 'price' ? formatPrice(event.target.value) : event.target.value; renderRecordList(); renderPreview(); }));
  ['font-family', 'text-color', 'price-color', 'box-color', 'title-size', 'price-size', 'box-opacity', 'box-radius'].forEach(id => $(id).addEventListener('input', applyDesignControls));
  $('fit-image').addEventListener('click', () => setImageFit('contain')); $('cover-image').addEventListener('click', () => setImageFit('cover')); $('save-design').addEventListener('click', saveDesign); $('reset-layout').addEventListener('click', resetLayout);
  $('export-current').addEventListener('click', exportCurrent); $('export-all').addEventListener('click', exportAll); $('download-template').addEventListener('click', downloadTemplate); $('canvas-preset').addEventListener('change', event => changeCanvasSize(event.target.value));
}

initCanvas(); syncDesignControls(); bindEvents(); updateActiveForm(); renderRecordList();
