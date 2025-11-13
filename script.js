// ========================================
// Moc Thinh Tool - JavaScript Logic
// ========================================

// State
let images = [];
let activeIndex = 0;
let fabricCanvas = null;
let mainImageObj = null;
let backgroundImageObjs = {};
let textGroupObj = null;
let selectedObject = null;
let canvasHistory = [];
let historyStep = -1;
let canvasSettings = {
  width: 1280, // Default HD width
  height: 720 // Default HD height
};
let isCropMode = false;
let cropObject = null;

// Templates
let templates = [];

// FilePond setup
let pond = null;

function initFilePond() {
  const input = document.getElementById('image-upload');
  if (!input) return;
  
  // Wait a bit for FilePond to be ready
  setTimeout(() => {
    pond = FilePond.create(input, {
      allowMultiple: true,
      labelIdle: 'Kéo & thả hoặc <span class="filepond--label-action">chọn ảnh</span>',
      onaddfile: (err, fileItem) => {
        if (!err) {
          const reader = new FileReader();
          reader.onload = e => {
            const newImageIndex = images.length;
            images.push({
              id: fileItem.id,
              src: e.target.result,
              sofa: `SOFA ${newImageIndex + 1}`,
              code: `MA ${1000 + newImageIndex}`,
              size: '3.45m + đơn (0.95x0.75m)',
              material: 'khung gỗ tự nhiên, nệm cao su non...',
              price: '15.700.000',
              backgrounds: []
            });
            activeIndex = newImageIndex;
            renderAll();
            showNotification('Đã thêm ảnh thành công!', 'success');
          };
          reader.readAsDataURL(fileItem.file);
        }
      },
    });
    
    // Handle file removal from FilePond
    const filepondRoot = document.querySelector('.filepond--root');
    if (filepondRoot) {
      filepondRoot.addEventListener('FilePond:removefile', (e) => {
        const removedFileId = e.detail.file.id;
        const idx = images.findIndex(img => img.id === removedFileId);
        if (idx !== -1) {
          images.splice(idx, 1);
          if (activeIndex >= images.length) {
            activeIndex = Math.max(0, images.length - 1);
          }
          renderAll();
          showNotification('Đã xóa ảnh', 'info');
        }
      });
    }
  }, 100);
}

// Initialize Fabric Canvas
function initFabricCanvas() {
  if (fabricCanvas) {
    fabricCanvas.dispose();
  }
  const canvasEl = document.getElementById('fabric-canvas');
  if (!canvasEl) return;
  
  // Use custom width if set, otherwise use default
  const width = canvasSettings.width || 800;
  const height = canvasSettings.height || 600;
  
  fabricCanvas = new fabric.Canvas('fabric-canvas', {
    width: width,
    height: height,
    backgroundColor: '#e9ecef',
    preserveObjectStacking: true,
    // Selection styling - BRIGHT blue border like preview frame
    selectionColor: 'rgba(102, 126, 234, 0.15)',
    selectionBorderColor: '#667eea',
    selectionLineWidth: 4, // Thicker border
    // Control styling - make it more visible
    borderColor: '#667eea',
    cornerColor: '#ffffff',
    cornerStrokeColor: '#667eea',
    cornerSize: 14,
    transparentCorners: false,
    cornerStyle: 'circle',
    borderDashArray: null, // Solid line instead of dashed
    borderOpacityWhenMoving: 1,
    borderScaleFactor: 2
  });
  
  // Set default object controls styling
  fabric.Object.prototype.set({
    borderColor: '#667eea',
    borderScaleFactor: 2,
    cornerColor: '#ffffff',
    cornerStrokeColor: '#667eea',
    cornerSize: 14,
    transparentCorners: false,
    cornerStyle: 'circle',
    padding: 5
  });
  
  // Auto-fit canvas to container
  fitCanvasToContainer();
  
  // Handle object selection
  fabricCanvas.on('selection:created', (e) => {
    selectedObject = e.selected[0];
    updateControls();
    updateLayersList();
    animateSelection();
  });
  
  fabricCanvas.on('selection:updated', (e) => {
    selectedObject = e.selected[0];
    updateControls();
    updateLayersList();
  });
  
  fabricCanvas.on('selection:cleared', () => {
    selectedObject = null;
    updateControls();
    updateLayersList();
  });
  
  // Handle object movement
  fabricCanvas.on('object:moving', () => {
    fabricCanvas.renderAll();
  });
  
  // Handle object modification (only save state if not crop rect)
  fabricCanvas.on('object:modified', (e) => {
    updateLayersList();
    // Don't save state if modifying crop rectangle
    if (!e.target || !e.target.cropRect) {
      saveState();
    }
  });
  
  // Handle object added/removed (only save state if not crop rect)
  fabricCanvas.on('object:added', (e) => {
    updateLayersList();
    // Don't save state if adding crop rectangle
    if (!e.target || !e.target.cropRect) {
      saveState();
    }
  });
  
  fabricCanvas.on('object:removed', (e) => {
    updateLayersList();
    // Don't save state if removing crop rectangle
    if (!e.target || !e.target.cropRect) {
      saveState();
    }
  });
  
  // Handle text editing
  fabricCanvas.on('text:editing:entered', () => {
    fabricCanvas.renderAll();
  });
  
  fabricCanvas.on('text:editing:exited', (e) => {
    updateFieldFromTextObject(e.target);
    saveState();
    updateInputs();
  });
  
  // Handle double-click on text
  fabricCanvas.on('mouse:dblclick', (e) => {
    const pointer = fabricCanvas.getPointer(e.e);
    let clickedObj = null;
    
    const objects = fabricCanvas.getObjects();
    for (let i = objects.length - 1; i >= 0; i--) {
      const obj = objects[i];
      if (obj.type === 'group' && obj === textGroupObj) {
        const groupObjects = obj.getObjects();
        for (let j = groupObjects.length - 1; j >= 0; j--) {
          const subObj = groupObjects[j];
          if (subObj.fieldName && subObj.type === 'i-text') {
            const objCoords = obj.toLocalPoint(pointer, 'center', 'center');
            if (subObj.containsPoint(objCoords)) {
              clickedObj = subObj;
              break;
            }
          }
        }
      } else if (obj.fieldName && obj.type === 'i-text' && obj.containsPoint(pointer)) {
        clickedObj = obj;
      }
      if (clickedObj) break;
    }
    
    if (clickedObj && clickedObj.type === 'i-text') {
      clickedObj.enterEditing();
      fabricCanvas.setActiveObject(clickedObj);
    }
  });
}

// Save canvas state for undo/redo
function saveState() {
  if (!fabricCanvas) return;
  
  // Serialize canvas state
  const state = fabricCanvas.toJSON();
  
  // Filter out crop rectangles from state before saving
  if (state.objects) {
    state.objects = state.objects.filter(obj => !obj.cropRect);
  }
  
  const json = JSON.stringify(state);
  
  historyStep++;
  canvasHistory = canvasHistory.slice(0, historyStep);
  canvasHistory.push(json);
  if (canvasHistory.length > 50) {
    canvasHistory.shift();
    historyStep--;
  }
}

function undoAction() {
  if (!fabricCanvas || historyStep <= 0) {
    showNotification('Không thể undo thêm', 'warning');
    return;
  }
  
  // Cancel crop mode if active
  if (isCropMode) {
    cancelCrop();
  }
  
  historyStep--;
  const state = JSON.parse(canvasHistory[historyStep]);
  
  // Filter out crop rectangles from state
  if (state.objects) {
    state.objects = state.objects.filter(obj => !obj.cropRect);
  }
  
  fabricCanvas.loadFromJSON(JSON.stringify(state), () => {
    fabricCanvas.renderAll();
    restoreObjects();
    updateLayersList();
    showNotification('Đã undo', 'info');
  });
}

function redoAction() {
  if (!fabricCanvas || historyStep >= canvasHistory.length - 1) {
    showNotification('Không thể redo thêm', 'warning');
    return;
  }
  
  // Cancel crop mode if active
  if (isCropMode) {
    cancelCrop();
  }
  
  historyStep++;
  const state = JSON.parse(canvasHistory[historyStep]);
  
  // Filter out crop rectangles from state
  if (state.objects) {
    state.objects = state.objects.filter(obj => !obj.cropRect);
  }
  
  fabricCanvas.loadFromJSON(JSON.stringify(state), () => {
    fabricCanvas.renderAll();
    restoreObjects();
    updateLayersList();
    showNotification('Đã redo', 'info');
  });
}

// Handle background image upload
function initBackgroundUpload() {
  const backgroundInput = document.getElementById('background-upload');
  if (!backgroundInput) return;
  
  backgroundInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const img = images[activeIndex];
    if (!img) {
      showNotification('Vui lòng tải ảnh chính trước', 'warning');
      e.target.value = '';
      return;
    }
    
    if (!img.backgrounds) img.backgrounds = [];
    
    if (img.backgrounds.length >= 3) {
      showNotification('Chỉ được thêm tối đa 3 ảnh nền!', 'error');
      e.target.value = '';
      return;
    }
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const bgId = 'bg-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
      img.backgrounds.push({
        id: bgId,
        src: event.target.result,
        name: file.name,
        x: 50,
        y: 50,
        scale: 1,
        rotation: 0
      });
      e.target.value = '';
      renderAll();
      updateBackgroundList();
      showNotification('Đã thêm ảnh nền thành công!', 'success');
    };
    reader.readAsDataURL(file);
  });
}

function updateBackgroundList() {
  const bgList = document.getElementById('background-images-list');
  const bgCount = document.getElementById('bg-count');
  const bgUploadBtn = document.getElementById('bg-upload-btn');
  
  if (!bgList) return;
  
  const img = images[activeIndex];
  if (!img || !img.backgrounds || img.backgrounds.length === 0) {
    bgList.innerHTML = '<div class="empty-state-small">Chưa có ảnh nền</div>';
    if (bgCount) bgCount.textContent = '0/3';
    if (bgUploadBtn) bgUploadBtn.disabled = false;
    return;
  }
  
  // Update count
  if (bgCount) bgCount.textContent = `${img.backgrounds.length}/3`;
  
  // Disable upload button if limit reached
  if (bgUploadBtn) {
    bgUploadBtn.disabled = img.backgrounds.length >= 3;
  }
  
  // Render list
  bgList.innerHTML = img.backgrounds.map(bg => `
    <div class="bg-image-item">
      <img src="${bg.src}" class="bg-image-thumb" alt="${bg.name || 'Background'}">
      <div class="bg-image-info">
        <div class="bg-image-name">${bg.name || 'Background'}</div>
      </div>
      <div class="bg-image-actions">
        <button class="btn btn-sm btn-outline-danger" onclick="removeBackgroundFromList('${bg.id}')" title="Xóa">
          <i class="bi bi-trash"></i>
        </button>
      </div>
    </div>
  `).join('');
}

function removeBackgroundFromList(bgId) {
  const img = images[activeIndex];
  if (!img || !img.backgrounds) return;
  
  const bgIndex = img.backgrounds.findIndex(bg => bg.id === bgId);
  if (bgIndex === -1) return;
  
  if (backgroundImageObjs[bgId]) {
    fabricCanvas.remove(backgroundImageObjs[bgId]);
    delete backgroundImageObjs[bgId];
  }
  
  img.backgrounds.splice(bgIndex, 1);
  saveState();
  updateBackgroundList();
  updateLayersList();
  updateControls();
  fabricCanvas.renderAll();
  showNotification('Đã xóa ảnh nền', 'info');
}

// Render functions
function renderAll() {
  renderTabs();
  updateInputs();
  renderPreview();
  updateLayersList();
  updateBackgroundList();
}

function renderTabs() {
  const tabDiv = document.getElementById('image-tabs');
  if (!tabDiv) return;
  
  if (images.length === 0) {
    tabDiv.innerHTML = '';
    return;
  }
  tabDiv.innerHTML = images.map((img, i) =>
    `<li class="nav-item">
       <a class="nav-link ${i === activeIndex ? 'active' : ''}" href="#" onclick="event.preventDefault(); setActive(${i})">Ảnh ${i + 1}</a>
     </li>`
  ).join('');
}

function setActive(i) {
  activeIndex = i;
  renderAll();
  showNotification(`Đã chuyển sang ảnh ${i + 1}`, 'info');
}

function updateInputs() {
  // Info section is always visible in right sidebar
  // Just update input values
  
  const img = images[activeIndex];
  if (!img) return;
  
  // Update input values directly without re-rendering
  const sofaInput = document.getElementById('input-sofa');
  const codeInput = document.getElementById('input-code');
  const sizeInput = document.getElementById('input-size');
  const materialInput = document.getElementById('input-material');
  const priceInput = document.getElementById('input-price');
  
  if (sofaInput) sofaInput.value = img.sofa || '';
  if (codeInput) codeInput.value = img.code || '';
  if (sizeInput) sizeInput.value = img.size || '';
  if (materialInput) materialInput.value = img.material || '';
  if (priceInput) priceInput.value = img.price || '';
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// renderBackgroundList removed - now handled by updateLayersList

function selectBackground(bgId) {
  if (backgroundImageObjs[bgId]) {
    fabricCanvas.setActiveObject(backgroundImageObjs[bgId]);
    fabricCanvas.renderAll();
    updateLayersList();
    updateControls();
    showNotification('Đã chọn ảnh nền', 'info');
  }
}

function removeBackground(bgId) {
  const img = images[activeIndex];
  if (!img || !img.backgrounds) return;
  
  const bgIndex = img.backgrounds.findIndex(bg => bg.id === bgId);
  if (bgIndex === -1) return;
  
  if (backgroundImageObjs[bgId]) {
    fabricCanvas.remove(backgroundImageObjs[bgId]);
    delete backgroundImageObjs[bgId];
  }
  
  img.backgrounds.splice(bgIndex, 1);
  saveState();
  updateLayersList();
  updateControls();
  fitCanvasToContainer();
  showNotification('Đã xóa ảnh nền', 'info');
}

function updateField(field, value) {
  if (images[activeIndex]) {
    images[activeIndex][field] = value;
    updateTextObjects();
  }
}

function updateTextObjects() {
  if (!textGroupObj || !fabricCanvas) return;
  const img = images[activeIndex];
  if (!img) return;
  
  const textObjects = textGroupObj.getObjects();
  let sofaTextObj = null;
  let codeTextObj = null;
  let materialTextObj = null;
  let priceLabelObj = null;
  let priceTextObj = null;
  
  // Update text content and find objects
  textObjects.forEach((textObj) => {
    if (textObj.fieldName) {
      const field = textObj.fieldName;
      let displayText = img[field] || '';
      if (field === 'price' && displayText) {
        displayText = `${displayText} VNĐ`;
      }
      textObj.set('text', displayText);
      
      if (field === 'sofa') sofaTextObj = textObj;
      if (field === 'code') codeTextObj = textObj;
      if (field === 'material') materialTextObj = textObj;
      if (field === 'price') priceTextObj = textObj;
    }
    // Find price label (non-editable text)
    if (textObj.text === 'Giá: ') {
      priceLabelObj = textObj;
    }
  });
  
  // Reposition code text based on sofa text width
  if (sofaTextObj && codeTextObj) {
    sofaTextObj.setCoords();
    const sofaWidth = sofaTextObj.getBoundingRect().width;
    const sofaLeft = sofaTextObj.left;
    codeTextObj.set('left', sofaLeft + sofaWidth + 15);
    codeTextObj.setCoords();
  }
  
  // Reposition price based on material text height
  if (materialTextObj && priceLabelObj && priceTextObj) {
    const materialTop = materialTextObj.top;
    const materialHeight = materialTextObj.height;
    const newPriceTop = materialTop + Math.max(25, materialHeight + 5);
    
    priceLabelObj.set('top', newPriceTop);
    priceTextObj.set('top', newPriceTop);
    priceLabelObj.setCoords();
    priceTextObj.setCoords();
  }
  
  fabricCanvas.renderAll();
}

function updateFieldFromTextObject(textObj) {
  if (!textObj.fieldName) return;
  const field = textObj.fieldName;
  let value = textObj.text;
  
  if (field === 'price') {
    value = value.replace(' VNĐ', '').trim();
  }
  
  if (images[activeIndex]) {
    images[activeIndex][field] = value;
    renderInputs();
  }
}

function renderPreview() {
  if (!fabricCanvas) {
    initFabricCanvas();
  }
  
  if (images.length === 0) {
    if (fabricCanvas) {
      fabricCanvas.clear();
      fabricCanvas.backgroundColor = '#e9ecef';
      fabricCanvas.renderAll();
    }
    updateControls();
    return;
  }
  
  const img = images[activeIndex];
  fabricCanvas.clear();
  fabricCanvas.backgroundColor = '#e9ecef';
  
  // Load main image - NO AUTO SCALING, keep original resolution
  fabric.Image.fromURL(img.src, (fabricImg) => {
    const canvasWidth = fabricCanvas.width;
    const canvasHeight = fabricCanvas.height;
    
    // Place image at center without scaling - user will scale manually
    fabricImg.set({
      left: (canvasWidth - fabricImg.width) / 2,
      top: (canvasHeight - fabricImg.height) / 2,
      selectable: true,
      evented: true,
      hasControls: true,
      hasBorders: true,
      lockUniScaling: false
    });
    
    mainImageObj = fabricImg;
    fabricCanvas.add(fabricImg);
    fabricCanvas.sendToBack(fabricImg);
    
    loadBackgroundImages(img);
    loadTextObjects(img);
    
    fabricCanvas.renderAll();
    updateLayersList();
    saveState();
    updateControls();
    
    // Auto-fit canvas after rendering - call multiple times to ensure proper sizing
    // This is critical to ensure canvas always fits, even for large sizes
    requestAnimationFrame(() => {
      fitCanvasToContainer();
    });
    setTimeout(() => {
      fitCanvasToContainer();
      setTimeout(() => {
        fitCanvasToContainer();
        // Final check after all animations complete
        setTimeout(() => fitCanvasToContainer(), 200);
      }, 150);
    }, 100);
  }, { crossOrigin: 'anonymous' });
}

function loadBackgroundImages(img) {
  if (!img.backgrounds || img.backgrounds.length === 0) {
    backgroundImageObjs = {};
    return;
  }
  
  img.backgrounds.forEach((bg, index) => {
    fabric.Image.fromURL(bg.src, (fabricImg) => {
      // Use saved dimensions if available, otherwise use original size
      const scaleX = bg.width ? bg.width / fabricImg.width : 1;
      const scaleY = bg.height ? bg.height / fabricImg.height : 1;
      
      fabricImg.set({
        left: bg.x || 50 + index * 220,
        top: bg.y || 50 + index * 220,
        scaleX: scaleX,
        scaleY: scaleY,
        angle: bg.rotation || 0,
        selectable: true,
        evented: true,
        hasControls: true,
        hasBorders: true,
        lockUniScaling: false,
        bgId: bg.id
      });
      
      backgroundImageObjs[bg.id] = fabricImg;
      fabricCanvas.add(fabricImg);
      
      // Store bgId in closure for event handler
      const currentBgId = bg.id;
      fabricImg.on('modified', () => {
        const img = images[activeIndex];
        if (img && img.backgrounds) {
          const bgItem = img.backgrounds.find(b => b.id === currentBgId);
          if (bgItem) {
            bgItem.x = fabricImg.left;
            bgItem.y = fabricImg.top;
            bgItem.width = fabricImg.width * fabricImg.scaleX;
            bgItem.height = fabricImg.height * fabricImg.scaleY;
            bgItem.rotation = fabricImg.angle || 0;
            updateLayersList();
          }
        }
      });
      
      fabricCanvas.renderAll();
    }, { crossOrigin: 'anonymous' });
  });
}

function loadTextObjects(img) {
  if (textGroupObj) {
    fabricCanvas.remove(textGroupObj);
  }
  
  const textObjects = [];
  const padding = 8;
  let currentY = 20;
  const left = 20;
  
  const sofaText = new fabric.IText(img.sofa || 'SOFA', {
    left: left,
    top: currentY,
    fontSize: 24,
    fontFamily: 'Arial',
    fontWeight: 'bold',
    fill: '#000000',
    fieldName: 'sofa'
  });
  
  // Force Fabric.js to calculate dimensions
  sofaText.setCoords();
  const sofaTextWidth = sofaText.getBoundingRect().width;
  
  textObjects.push(sofaText);
  
  const codeText = new fabric.IText(img.code || 'MA 1000', {
    left: left + sofaTextWidth + 15, // Use actual width + spacing
    top: currentY,
    fontSize: 24,
    fontFamily: 'Arial',
    fontWeight: 'bold',
    fill: '#e11d48',
    fieldName: 'code'
  });
  textObjects.push(codeText);
  
  currentY += 35;
  
  const sizeLabel = new fabric.Text('Kích thước: ', {
    left: left,
    top: currentY,
    fontSize: 16,
    fontFamily: 'Arial',
    fontStyle: 'italic',
    fill: '#222222'
  });
  textObjects.push(sizeLabel);
  
  const sizeText = new fabric.IText(img.size || '', {
    left: left + 120,
    top: currentY,
    fontSize: 16,
    fontFamily: 'Arial',
    fontWeight: 'bold',
    fill: '#222222',
    fieldName: 'size'
  });
  textObjects.push(sizeText);
  
  currentY += 25;
  
  const materialLabel = new fabric.Text('Chất liệu: ', {
    left: left,
    top: currentY,
    fontSize: 16,
    fontFamily: 'Arial',
    fontStyle: 'italic',
    fill: '#222222'
  });
  textObjects.push(materialLabel);
  
  const materialText = new fabric.Textbox(img.material || '', {
    left: left + 120,
    top: currentY,
    width: 400, // Shorter width - will wrap to multiple lines if needed
    fontSize: 16,
    fontFamily: 'Arial',
    fontWeight: 'bold',
    fill: '#222222',
    fieldName: 'material',
    splitByGrapheme: true // Better word wrap for Vietnamese
  });
  textObjects.push(materialText);
  
  // Calculate actual height of material text (including wrapped lines)
  const materialHeight = materialText.height;
  currentY += Math.max(25, materialHeight + 5); // Dynamic spacing based on text height
  
  const priceLabel = new fabric.Text('Giá: ', {
    left: left,
    top: currentY,
    fontSize: 16,
    fontFamily: 'Arial',
    fontWeight: 'bold',
    fill: '#000000'
  });
  textObjects.push(priceLabel);
  
  const priceDisplay = img.price ? `${img.price} VNĐ` : '';
  const priceText = new fabric.IText(priceDisplay, {
    left: left + 120, // Same column as other values (120px from left)
    top: currentY,
    fontSize: 20,
    fontFamily: 'Arial',
    fontWeight: 'bold',
    fill: '#2563eb',
    fieldName: 'price'
  });
  textObjects.push(priceText);
  
  const groupWidth = Math.max(...textObjects.map(t => t.left + t.width)) + padding * 2;
  const groupHeight = currentY + 30 + padding * 2;
  
  const bgRect = new fabric.Rect({
    left: left - padding,
    top: 10,
    width: groupWidth,
    height: groupHeight,
    fill: 'rgba(255, 255, 255, 0.85)',
    rx: 8,
    ry: 8,
    selectable: false,
    evented: false
  });
  
  textGroupObj = new fabric.Group([bgRect, ...textObjects], {
    left: img.overlayLeft || left - padding,
    top: img.overlayTop || 10,
    selectable: true,
    evented: true,
    hasControls: true,
    hasBorders: true,
    lockUniScaling: true,
    subTargetCheck: true,
    interactive: true
  });
  
  textGroupObj.on('modified', () => {
    if (images[activeIndex]) {
      images[activeIndex].overlayLeft = textGroupObj.left;
      images[activeIndex].overlayTop = textGroupObj.top;
    }
  });
  
  textObjects.forEach(textObj => {
    if (textObj.fieldName && textObj.type === 'i-text') {
      textObj.selectable = true;
      textObj.evented = true;
    }
  });
  
  fabricCanvas.add(textGroupObj);
  fabricCanvas.bringToFront(textGroupObj);
  fabricCanvas.renderAll();
}

function restoreObjects() {
  const objects = fabricCanvas.getObjects();
  mainImageObj = null;
  backgroundImageObjs = {};
  textGroupObj = null;
  
  objects.forEach(obj => {
    // Skip crop rectangles
    if (obj.cropRect) return;
    
    // Restore main image reference (first image without bgId)
    if (obj.type === 'image' && !obj.bgId && !mainImageObj) {
      // Check if this is not part of a group with text fields
      const isInTextGroup = obj.group && obj.group.getObjects && obj.group.getObjects().some(o => o.fieldName);
      if (!isInTextGroup) {
        mainImageObj = obj;
      }
    }
    
    // Restore background image references
    if (obj.bgId) {
      backgroundImageObjs[obj.bgId] = obj;
    }
    
    // Restore text group reference
    if (obj.type === 'group' && obj.getObjects && obj.getObjects().some(o => o.fieldName)) {
      textGroupObj = obj;
    }
  });
  
  // If main image not found, try to find it by checking all images
  if (!mainImageObj) {
    objects.forEach(obj => {
      if (obj.type === 'image' && !obj.bgId && !obj.cropRect) {
        // Check if it's not in a group with text
        let isInTextGroup = false;
        if (obj.group) {
          try {
            isInTextGroup = obj.group.getObjects && obj.group.getObjects().some(o => o.fieldName);
          } catch(e) {}
        }
        if (!isInTextGroup && !mainImageObj) {
          mainImageObj = obj;
        }
      }
    });
  }
  
  // Update layers list after restore
  updateLayersList();
}

function updateControls() {
  const controls = document.getElementById('cropper-controls');
  const objectControls = document.getElementById('object-controls');
  if (!controls) return;
  
  if (!fabricCanvas || images.length === 0) {
    controls.innerHTML = '';
    if (objectControls) objectControls.style.display = 'none';
    return;
  }
  
  const activeObj = fabricCanvas.getActiveObject();
  
  // Show/hide layer controls - show for any selected object except text group and crop rect
  if (objectControls) {
    if (activeObj && activeObj !== textGroupObj && !activeObj.cropRect) {
      objectControls.style.display = 'flex';
    } else {
      objectControls.style.display = 'none';
    }
  }
  
  // Show object-specific controls (zoom, rotate) based on selected object type
  if (activeObj && activeObj.bgId) {
    // Background image selected
    controls.innerHTML = `
      <span class="toolbar-label">Ảnh nền:</span>
      <button type="button" class="toolbar-btn btn-sm" onclick="zoomObject(1.1)" title="Phóng to">
        <i class="bi bi-zoom-in"></i>
      </button>
      <button type="button" class="toolbar-btn btn-sm" onclick="zoomObject(0.9)" title="Thu nhỏ">
        <i class="bi bi-zoom-out"></i>
      </button>
      <button type="button" class="toolbar-btn btn-sm" onclick="rotateObject(90)" title="Xoay 90°">
        <i class="bi bi-arrow-clockwise"></i>
      </button>
      <button type="button" class="toolbar-btn btn-sm" onclick="rotateObject(-90)" title="Xoay -90°">
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
      <button type="button" class="toolbar-btn btn-sm btn-danger" onclick="deleteSelectedObject()" title="Xóa">
        <i class="bi bi-trash"></i>
      </button>
    `;
    controls.style.display = 'flex';
  } else if (activeObj && activeObj.type === 'image' && !activeObj.bgId && !activeObj.cropRect && (activeObj === mainImageObj || !mainImageObj)) {
    // Main image selected
    controls.innerHTML = `
      <span class="toolbar-label">Ảnh chính:</span>
      <button type="button" class="toolbar-btn btn-sm" onclick="zoomObject(1.1)" title="Phóng to">
        <i class="bi bi-zoom-in"></i>
      </button>
      <button type="button" class="toolbar-btn btn-sm" onclick="zoomObject(0.9)" title="Thu nhỏ">
        <i class="bi bi-zoom-out"></i>
      </button>
      <button type="button" class="toolbar-btn btn-sm" onclick="rotateObject(90)" title="Xoay 90°">
        <i class="bi bi-arrow-clockwise"></i>
      </button>
      <button type="button" class="toolbar-btn btn-sm" onclick="rotateObject(-90)" title="Xoay -90°">
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
    `;
    controls.style.display = 'flex';
  } else if (activeObj && activeObj.type === 'group' && activeObj === textGroupObj) {
    // Text group selected
    controls.innerHTML = `
      <span class="toolbar-label">Text:</span>
      <button type="button" class="toolbar-btn btn-sm" onclick="editTextGroup()" title="Chỉnh sửa text">
        <i class="bi bi-pencil"></i>
        <span>Chỉnh sửa</span>
      </button>
    `;
    controls.style.display = 'flex';
  } else {
    // No object selected or crop mode
    controls.innerHTML = '';
    controls.style.display = 'none';
  }
}

function zoomObject(factor) {
  const obj = fabricCanvas.getActiveObject();
  if (obj) {
    const scaleX = obj.scaleX * factor;
    const scaleY = obj.scaleY * factor;
    obj.set({ scaleX: scaleX, scaleY: scaleY });
    fabricCanvas.renderAll();
    saveState();
  }
}

function rotateObject(angle) {
  const obj = fabricCanvas.getActiveObject();
  if (obj) {
    obj.rotate((obj.angle || 0) + angle);
    fabricCanvas.renderAll();
    saveState();
    
    if (obj.bgId && images[activeIndex]) {
      const bg = images[activeIndex].backgrounds.find(b => b.id === obj.bgId);
      if (bg) {
        bg.rotation = obj.angle;
        bg.x = obj.left;
        bg.y = obj.top;
      }
    }
  }
}

function deleteSelectedObject() {
  const obj = fabricCanvas.getActiveObject();
  if (obj && obj.bgId) {
    removeBackground(obj.bgId);
  } else if (obj) {
    fabricCanvas.remove(obj);
    fabricCanvas.renderAll();
    saveState();
    updateControls();
    showNotification('Đã xóa object', 'info');
  }
}

function editTextGroup() {
  if (textGroupObj) {
    const textObjects = textGroupObj.getObjects().filter(obj => obj.fieldName);
    if (textObjects.length > 0) {
      fabricCanvas.setActiveObject(textGroupObj);
      fabricCanvas.renderAll();
    }
  }
}

async function exportCurrentImage() {
  if (!fabricCanvas || images.length === 0) {
    showNotification('Chưa có ảnh để xuất', 'warning');
    return;
  }
  
  // Cancel crop mode if active
  if (isCropMode) {
    cancelCrop();
  }
  
  const img = images[activeIndex];
  
  // Show loading
  const exportBtn = document.querySelector('.btn-primary');
  const originalText = exportBtn?.innerHTML;
  if (exportBtn) {
    exportBtn.innerHTML = '<span class="loading"></span> Đang xuất...';
    exportBtn.disabled = true;
  }
  
  try {
    // Temporarily hide crop rectangles and deselect objects
    const objects = fabricCanvas.getObjects();
    const cropRects = objects.filter(obj => obj.cropRect);
    cropRects.forEach(rect => {
      rect.visible = false;
    });
    
    fabricCanvas.discardActiveObject();
    fabricCanvas.renderAll();
    
    const dataURL = fabricCanvas.toDataURL({
      format: 'png',
      quality: 1,
      multiplier: 2
    });
    
    // Restore crop rectangles visibility
    cropRects.forEach(rect => {
      rect.visible = true;
    });
    fabricCanvas.renderAll();
    
    const link = document.createElement('a');
    link.download = `sofa_${img.code || activeIndex + 1}.png`;
    link.href = dataURL;
    link.click();
    
    showNotification('Đã xuất ảnh thành công!', 'success');
  } catch (error) {
    console.error('Export error:', error);
    showNotification('Lỗi khi xuất ảnh: ' + error.message, 'error');
  } finally {
    if (exportBtn) {
      exportBtn.innerHTML = originalText;
      exportBtn.disabled = false;
    }
  }
}

async function exportAllImages() {
  if (images.length === 0) {
    showNotification('Chưa có ảnh để xuất', 'warning');
    return;
  }
  
  const exportAllBtn = document.querySelector('.btn-secondary');
  const exportBtn = document.querySelector('.btn-primary');
  const originalTextAll = exportAllBtn?.innerHTML;
  const originalText = exportBtn?.innerHTML;
  
  if (exportAllBtn) {
    exportAllBtn.innerHTML = '<span class="loading"></span> Đang xuất tất cả...';
    exportAllBtn.disabled = true;
  }
  if (exportBtn) {
    exportBtn.disabled = true;
  }
  
  try {
    for (let i = 0; i < images.length; i++) {
      setActive(i);
      await new Promise(r => setTimeout(r, 800));
      
      // Export without showing notification for each
      if (!fabricCanvas) continue;
      const img = images[activeIndex];
      fabricCanvas.discardActiveObject();
      fabricCanvas.renderAll();
      
      const dataURL = fabricCanvas.toDataURL({
        format: 'png',
        quality: 1,
        multiplier: 2
      });
      
      const link = document.createElement('a');
      link.download = `sofa_${img.code || i + 1}.png`;
      link.href = dataURL;
      link.click();
      
      await new Promise(r => setTimeout(r, 300));
    }
    showNotification(`Đã xuất ${images.length} ảnh thành công!`, 'success');
  } catch (error) {
    console.error('Export all error:', error);
    showNotification('Lỗi khi xuất ảnh: ' + error.message, 'error');
  } finally {
    if (exportAllBtn) {
      exportAllBtn.innerHTML = originalTextAll;
      exportAllBtn.disabled = false;
    }
    if (exportBtn) {
      exportBtn.innerHTML = originalText;
      exportBtn.disabled = false;
    }
  }
}

// Notification system
function showNotification(message, type = 'info') {
  const notification = document.createElement('div');
  notification.className = `notification notification-${type}`;
  notification.innerHTML = `
    <div class="notification-content">
      <i class="bi bi-${getNotificationIcon(type)}"></i>
      <span>${message}</span>
    </div>
  `;
  
  document.body.appendChild(notification);
  
  setTimeout(() => {
    notification.classList.add('show');
  }, 10);
  
  setTimeout(() => {
    notification.classList.remove('show');
    setTimeout(() => {
      notification.remove();
    }, 300);
  }, 3000);
}

function getNotificationIcon(type) {
  const icons = {
    success: 'check-circle',
    error: 'exclamation-circle',
    warning: 'exclamation-triangle',
    info: 'info-circle'
  };
  return icons[type] || 'info-circle';
}

function animateSelection() {
  const controls = document.getElementById('cropper-controls');
  if (controls) {
    controls.classList.add('bounce');
    setTimeout(() => {
      controls.classList.remove('bounce');
    }, 600);
  }
}

// Canvas Size Settings
function initCanvasSizeSettings() {
  // Update inputs when modal is shown
  const canvasSizeModal = document.getElementById('canvasSizeModal');
  if (canvasSizeModal) {
    canvasSizeModal.addEventListener('show.bs.modal', function() {
      // Update inputs with current canvas size
      const widthInput = document.getElementById('custom-width');
      const heightInput = document.getElementById('custom-height');
      
      if (fabricCanvas) {
        widthInput.value = fabricCanvas.width;
        heightInput.value = fabricCanvas.height;
      } else {
        widthInput.value = canvasSettings.width || 800;
        heightInput.value = canvasSettings.height || 600;
      }
      
      // Clear active states
      document.querySelectorAll('.preset-size-btn').forEach(b => {
        b.classList.remove('active');
      });
    });
  }
  
  // Handle preset size buttons
  document.querySelectorAll('.preset-size-btn').forEach(btn => {
    btn.addEventListener('click', function() {
      const width = parseInt(this.dataset.width);
      const height = parseInt(this.dataset.height);
      
      // Update custom inputs
      document.getElementById('custom-width').value = width;
      document.getElementById('custom-height').value = height;
      
      // Remove active class from all buttons
      document.querySelectorAll('.preset-size-btn').forEach(b => {
        b.classList.remove('active');
      });
      
      // Add active class to clicked button
      this.classList.add('active');
    });
  });
  
  // Handle aspect ratio buttons
  document.querySelectorAll('.aspect-ratio-btn').forEach(btn => {
    btn.addEventListener('click', function() {
      const ratio = this.dataset.ratio.split('/');
      const ratioValue = parseFloat(ratio[0]) / parseFloat(ratio[1]);
      
      const widthInput = document.getElementById('custom-width');
      const heightInput = document.getElementById('custom-height');
      
      const currentWidth = parseInt(widthInput.value) || 800;
      const newHeight = Math.round(currentWidth / ratioValue);
      
      heightInput.value = newHeight;
      
      // Clear preset button active states
      document.querySelectorAll('.preset-size-btn').forEach(b => {
        b.classList.remove('active');
      });
    });
  });
}

function applyCanvasSize() {
  const widthInput = document.getElementById('custom-width');
  const heightInput = document.getElementById('custom-height');
  
  const newWidth = parseInt(widthInput.value);
  const newHeight = parseInt(heightInput.value);
  
  if (!newWidth || !newHeight || newWidth < 100 || newHeight < 100) {
    showNotification('Vui lòng nhập kích thước hợp lệ (tối thiểu 100px)', 'error');
    return;
  }
  
  if (newWidth > 10000 || newHeight > 10000) {
    showNotification('Kích thước tối đa là 10000px', 'error');
    return;
  }
  
  // Save settings
  canvasSettings.width = newWidth;
  canvasSettings.height = newHeight;
  
  // Update canvas size directly if canvas exists
  if (fabricCanvas) {
    // Set new canvas dimensions - objects keep their original size and position
    fabricCanvas.setWidth(newWidth);
    fabricCanvas.setHeight(newHeight);
    
    // Clear wrapper styles - let fitCanvasToContainer handle sizing and scaling
    const canvasWrapper = document.querySelector('.canvas-wrapper');
    if (canvasWrapper) {
      canvasWrapper.style.width = '';
      canvasWrapper.style.height = '';
      canvasWrapper.style.transform = '';
    }
    
    fabricCanvas.renderAll();
    saveState();
    
    // Force canvas to fit - call multiple times to ensure it works for large sizes
    requestAnimationFrame(() => {
      fitCanvasToContainer();
      setTimeout(() => {
        fitCanvasToContainer();
        setTimeout(() => fitCanvasToContainer(), 150);
      }, 100);
    });
  } else {
    // If no canvas, reinitialize
    initFabricCanvas();
    
    // Re-render if there are images
    if (images.length > 0) {
      renderPreview();
    }
  }
  
  showNotification(`Đã thay đổi kích thước canvas: ${newWidth} × ${newHeight}px. Khung preview cố định, ảnh và text giữ nguyên kích thước.`, 'success');
  
  // Close modal
  const modal = bootstrap.Modal.getInstance(document.getElementById('canvasSizeModal'));
  if (modal) {
    modal.hide();
  }
}

// Layer Management Functions
function bringToFront() {
  const obj = fabricCanvas.getActiveObject();
  if (obj) {
    fabricCanvas.bringToFront(obj);
    fabricCanvas.renderAll();
    saveState();
    updateLayersList();
    showNotification('Đã đưa lên trên cùng', 'info');
  }
}

function sendToBack() {
  const obj = fabricCanvas.getActiveObject();
  if (obj) {
    fabricCanvas.sendToBack(obj);
    fabricCanvas.renderAll();
    saveState();
    updateLayersList();
    showNotification('Đã đưa xuống dưới cùng', 'info');
  }
}

function bringForward() {
  const obj = fabricCanvas.getActiveObject();
  if (obj) {
    fabricCanvas.bringForward(obj);
    fabricCanvas.renderAll();
    saveState();
    updateLayersList();
    showNotification('Đã đưa lên 1 lớp', 'info');
  }
}

function sendBackward() {
  const obj = fabricCanvas.getActiveObject();
  if (obj) {
    fabricCanvas.sendBackwards(obj);
    fabricCanvas.renderAll();
    saveState();
    updateLayersList();
    showNotification('Đã đưa xuống 1 lớp', 'info');
  }
}

// Auto-fit canvas to FIXED preview frame
// Preview frame is FIXED (fills container), canvas scales inside it
function fitCanvasToContainer() {
  if (!fabricCanvas) return;
  
  const canvasEl = fabricCanvas.lowerCanvasEl;
  const wrapper = document.getElementById('canvas-wrapper');
  const container = document.querySelector('.canvas-wrapper-container');
  
  if (!canvasEl || !wrapper || !container) return;
  
  // Use requestAnimationFrame for smooth updates
  requestAnimationFrame(() => {
    // Get actual container dimensions - this is our FIXED preview frame
    const containerRect = container.getBoundingClientRect();
    const padding = 30; // padding on each side for better visibility
    const frameWidth = Math.max(containerRect.width - (padding * 2), 50);
    const frameHeight = Math.max(containerRect.height - (padding * 2), 50);
    
    // Get canvas dimensions (can change when user changes canvas size)
    const canvasWidth = fabricCanvas.width;
    const canvasHeight = fabricCanvas.height;
    
    // Skip if dimensions are invalid
    if (canvasWidth <= 0 || canvasHeight <= 0 || frameWidth <= 0 || frameHeight <= 0) {
      return;
    }
    
    // Calculate scale to fit canvas inside frame
    const scaleX = frameWidth / canvasWidth;
    const scaleY = frameHeight / canvasHeight;
    
    // Use the smaller scale to ensure canvas fits completely in frame
    const scale = Math.min(scaleX, scaleY);
    
    // Calculate actual display size of canvas after scaling
    const displayWidth = canvasWidth * scale;
    const displayHeight = canvasHeight * scale;
    
    // Set wrapper to FULL frame dimensions (fills container, like Canva)
    wrapper.style.width = `${frameWidth}px`;
    wrapper.style.height = `${frameHeight}px`;
    wrapper.style.flexShrink = '0';
    wrapper.style.display = 'block';
    wrapper.style.position = 'relative';
    wrapper.style.overflow = 'hidden';
    wrapper.style.transform = 'none';
    
    // Calculate centering offsets
    const offsetX = (frameWidth - displayWidth) / 2;
    const offsetY = (frameHeight - displayHeight) / 2;
    
    // Get device pixel ratio for crisp rendering
    const dpr = window.devicePixelRatio || 1;
    
    // Get the canvas wrapper created by Fabric.js
    const fabricWrapper = canvasEl.parentElement;
    if (fabricWrapper) {
      fabricWrapper.style.position = 'absolute';
      fabricWrapper.style.left = `${offsetX}px`;
      fabricWrapper.style.top = `${offsetY}px`;
      fabricWrapper.style.width = `${displayWidth}px`;
      fabricWrapper.style.height = `${displayHeight}px`;
    }
    
    // Set canvas internal resolution (higher for crisp text)
    canvasEl.width = canvasWidth * dpr;
    canvasEl.height = canvasHeight * dpr;
    
    // Set canvas display size (CSS)
    canvasEl.style.width = `${displayWidth}px`;
    canvasEl.style.height = `${displayHeight}px`;
    
    // Scale context to match device pixel ratio
    const ctx = canvasEl.getContext('2d');
    ctx.scale(dpr, dpr);
    
    const upperCanvasEl = fabricCanvas.upperCanvasEl;
    if (upperCanvasEl) {
      upperCanvasEl.width = canvasWidth * dpr;
      upperCanvasEl.height = canvasHeight * dpr;
      upperCanvasEl.style.width = `${displayWidth}px`;
      upperCanvasEl.style.height = `${displayHeight}px`;
      
      const upperCtx = upperCanvasEl.getContext('2d');
      upperCtx.scale(dpr, dpr);
    }
    
    // Re-render canvas with new resolution
    fabricCanvas.renderAll();
    
    // Show scale info in console for debugging
    console.log('Khung preview CỐ ĐỊNH:', {
      'Kích thước khung preview (cố định)': `${frameWidth.toFixed(0)}x${frameHeight.toFixed(0)}px`,
      'Kích thước canvas': `${canvasWidth}x${canvasHeight}px`,
      'Tỷ lệ scale canvas': `${(scale * 100).toFixed(1)}%`,
      'Kích thước canvas hiển thị': `${(canvasWidth * scale).toFixed(0)}x${(canvasHeight * scale).toFixed(0)}px`
    });
  });
  
  // Setup resize handler (only once)
  if (!window.canvasResizeHandler) {
    let resizeTimeout;
    window.canvasResizeHandler = () => {
      clearTimeout(resizeTimeout);
      resizeTimeout = setTimeout(() => {
        fitCanvasToContainer();
      }, 150);
    };
    window.addEventListener('resize', window.canvasResizeHandler);
  }
}

// Update Layers List
function updateLayersList() {
  const layersList = document.getElementById('layers-list');
  const bgUploadSection = document.getElementById('background-upload-section');
  if (!layersList || !fabricCanvas) return;
  
  // Filter out crop rectangles from layers list
  const objects = fabricCanvas.getObjects().filter(obj => !obj.cropRect);
  const activeObj = fabricCanvas.getActiveObject();
  
  // Get background images from data
  const img = images[activeIndex];
  const backgrounds = img && img.backgrounds ? img.backgrounds : [];
  
  // Show/hide background upload button
  if (bgUploadSection) {
    if (images.length > 0 && backgrounds.length < 3) {
      bgUploadSection.style.display = 'block';
    } else {
      bgUploadSection.style.display = 'none';
    }
  }
  
  if (objects.length === 0 && backgrounds.length === 0) {
    layersList.innerHTML = '<div class="empty-state-small">Chưa có layers</div>';
    return;
  }
  
  let html = '';
  
  // Add main image section first
  if (mainImageObj) {
    html += '<div class="layer-section-header">Ảnh chính</div>';
    const isActive = activeObj === mainImageObj;
    html += `
      <div class="layer-item ${isActive ? 'active' : ''}" onclick="selectMainImage()">
        <div class="layer-icon">
          <i class="bi bi-image-fill"></i>
        </div>
        <div class="layer-info">
          <div class="layer-name">Ảnh chính</div>
          <div class="layer-type">Main Image</div>
        </div>
      </div>
    `;
    html += '<div class="layer-section-divider"></div>';
  }
  
  // Add background images section
  if (backgrounds.length > 0) {
    html += '<div class="layer-section-header">Ảnh nền (${backgrounds.length}/3)</div>';
    backgrounds.forEach((bg, idx) => {
      const bgObj = backgroundImageObjs[bg.id];
      const isActive = bgObj && activeObj === bgObj;
      html += `
        <div class="layer-item ${isActive ? 'active' : ''}" onclick="selectBackground('${bg.id}')">
          <div class="layer-icon">
            <i class="bi bi-images"></i>
          </div>
          <div class="layer-info">
            <div class="layer-name">Ảnh nền ${idx + 1}</div>
            <div class="layer-type">Background</div>
          </div>
          <button class="btn btn-sm btn-danger btn-mini ms-auto" onclick="event.stopPropagation(); removeBackground('${bg.id}');" title="Xóa">
            <i class="bi bi-trash"></i>
          </button>
        </div>
      `;
    });
    html += '<div class="layer-section-divider"></div>';
  }
  
  // Add other objects section
  const otherObjects = objects.filter(obj => obj !== mainImageObj && !obj.bgId);
  if (otherObjects.length > 0) {
    html += '<div class="layer-section-header">Các lớp khác</div>';
  }
  
  const reversedObjects = [...otherObjects].reverse();
  reversedObjects.forEach((obj, index) => {
    const actualIndex = objects.indexOf(obj);
    const isActive = activeObj === obj;
    let icon = 'bi-image';
    let name = 'Object';
    let type = 'Unknown';
    
    if (obj === mainImageObj) {
      // Skip main image as it's already shown above
      return;
    } else if (obj.bgId) {
      // Skip backgrounds as they're already shown above
      return;
    } else if (obj === textGroupObj) {
      icon = 'bi-type';
      name = 'Text Overlay';
      type = 'Text Group';
    } else if (obj.type === 'group') {
      icon = 'bi-collection';
      name = 'Group';
      type = 'Group';
    } else if (obj.type === 'i-text' || obj.type === 'text') {
      icon = 'bi-type';
      name = (obj.text || 'Text').substring(0, 20);
      type = 'Text';
    } else {
      icon = 'bi-square';
      name = obj.type || 'Object';
      type = obj.type || 'Object';
    }
    
    html += `
      <div class="layer-item ${isActive ? 'active' : ''}" onclick="selectLayerFromList(${actualIndex})">
        <div class="layer-icon">
          <i class="bi ${icon}"></i>
        </div>
        <div class="layer-info">
          <div class="layer-name">${name}</div>
          <div class="layer-type">${type}</div>
        </div>
      </div>
    `;
  });
  
  layersList.innerHTML = html || '<div class="empty-state-small">Chưa có layers</div>';
}

function selectLayerFromList(index) {
  if (!fabricCanvas) return;
  // Filter out crop rectangles to get actual objects
  const objects = fabricCanvas.getObjects().filter(obj => !obj.cropRect);
  if (index >= 0 && index < objects.length) {
    fabricCanvas.setActiveObject(objects[index]);
    fabricCanvas.renderAll();
    updateControls();
  }
}

// selectLayer function is now selectLayerFromList (defined above)

// Crop Functionality
function toggleCropMode() {
  if (!fabricCanvas) return;
  
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj || activeObj.type !== 'image') {
    showNotification('Vui lòng chọn một ảnh để crop', 'warning');
    return;
  }
  
  if (isCropMode && cropObject) {
    // Cancel crop mode
    isCropMode = false;
    cropObject = null;
    const cropBtn = document.getElementById('crop-btn');
    if (cropBtn) cropBtn.classList.remove('active');
    showNotification('Đã tắt chế độ Crop', 'info');
    return;
  }
  
  // Enable crop mode
  enableCropMode();
}

function enableCropMode() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj || activeObj.type !== 'image') {
    showNotification('Vui lòng chọn một ảnh để crop', 'warning');
    return;
  }
  
  isCropMode = true;
  cropObject = activeObj;
  const cropBtn = document.getElementById('crop-btn');
  if (cropBtn) cropBtn.classList.add('active');
  
  // Make image non-selectable during crop
  activeObj.selectable = false;
  activeObj.evented = false;
  
  // Calculate image bounds (accounting for rotation)
  const imgBounds = activeObj.getBoundingRect();
  
  // Create a crop rectangle overlay that covers the entire image
  const cropRect = new fabric.Rect({
    left: imgBounds.left,
    top: imgBounds.top,
    width: imgBounds.width,
    height: imgBounds.height,
    fill: 'rgba(0, 0, 0, 0.1)',
    stroke: '#667eea',
    strokeWidth: 2,
    strokeDashArray: [8, 4],
    selectable: true,
    evented: true,
    hasControls: true,
    hasBorders: true,
    lockRotation: true,
    lockSkewingX: true,
    lockSkewingY: true,
    lockScalingFlip: true,
    lockUniScaling: false,
    cropRect: true, // Custom property to identify crop rect
    excludeFromExport: true,
    transparentCorners: false,
    cornerColor: '#667eea',
    cornerSize: 10,
    borderColor: '#667eea'
  });
  
  // Constrain crop rect to image bounds
  cropRect.on('modified', () => {
    const rectBounds = cropRect.getBoundingRect();
    const imgBounds = activeObj.getBoundingRect();
    
    // Check if crop rect is outside image bounds and constrain it
    if (rectBounds.left < imgBounds.left) {
      cropRect.set({ left: imgBounds.left });
    }
    if (rectBounds.top < imgBounds.top) {
      cropRect.set({ top: imgBounds.top });
    }
    if (rectBounds.left + rectBounds.width > imgBounds.left + imgBounds.width) {
      cropRect.set({ width: (imgBounds.left + imgBounds.width) - cropRect.left });
    }
    if (rectBounds.top + rectBounds.height > imgBounds.top + imgBounds.height) {
      cropRect.set({ height: (imgBounds.top + imgBounds.height) - cropRect.top });
    }
    
    fabricCanvas.renderAll();
  });
  
  // Store crop rectangle reference
  activeObj.cropRect = cropRect;
  fabricCanvas.add(cropRect);
  fabricCanvas.setActiveObject(cropRect);
  fabricCanvas.renderAll();
  
  showNotification('Kéo để chọn vùng crop, nhấn Enter để áp dụng hoặc ESC để hủy', 'info');
  
  // Single handler for both Enter and Escape
  const cropKeyHandler = (e) => {
    if (!isCropMode) {
      document.removeEventListener('keydown', cropKeyHandler);
      return;
    }
    
    if (e.key === 'Enter') {
      e.preventDefault();
      applyCropToImage(cropRect, activeObj);
      document.removeEventListener('keydown', cropKeyHandler);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelCrop();
      document.removeEventListener('keydown', cropKeyHandler);
    }
  };
  
  document.addEventListener('keydown', cropKeyHandler);
}

function cancelCrop() {
  if (cropObject) {
    // Restore image selectability
    if (cropObject.type === 'image') {
      cropObject.selectable = true;
      cropObject.evented = true;
    }
    
    // Remove crop rectangle
    if (cropObject.cropRect) {
      fabricCanvas.remove(cropObject.cropRect);
      cropObject.cropRect = null;
    }
  }
  
  isCropMode = false;
  cropObject = null;
  const cropBtn = document.getElementById('crop-btn');
  if (cropBtn) cropBtn.classList.remove('active');
  fabricCanvas.renderAll();
  showNotification('Đã hủy crop', 'info');
}

function applyCropToImage(cropRect, imageObj) {
  if (!cropRect || !imageObj || !fabricCanvas) return;
  
  // Get image element
  const imgElement = imageObj.getElement();
  if (!imgElement) {
    showNotification('Không thể crop ảnh này', 'error');
    cancelCrop();
    return;
  }
  
  // For simplicity, only allow cropping of non-rotated images
  // User should rotate to 0° before cropping
  if (imageObj.angle && Math.abs(imageObj.angle) > 0.1) {
    showNotification('Vui lòng xoay ảnh về 0° trước khi crop', 'warning');
    return;
  }
  
  // Get actual image dimensions (before scaling)
  const imgWidth = imageObj.width;
  const imgHeight = imageObj.height;
  const scaleX = imageObj.scaleX || 1;
  const scaleY = imageObj.scaleY || 1;
  
  // Get image bounding rect (accounting for scale)
  const imgBounds = imageObj.getBoundingRect();
  const imgLeft = imgBounds.left;
  const imgTop = imgBounds.top;
  const imgScaledWidth = imgBounds.width;
  const imgScaledHeight = imgBounds.height;
  
  // Get crop rect bounds
  const cropBounds = cropRect.getBoundingRect();
  
  // Calculate crop rectangle position relative to image origin
  const cropLeft = cropBounds.left - imgLeft;
  const cropTop = cropBounds.top - imgTop;
  const cropWidth = cropBounds.width;
  const cropHeight = cropBounds.height;
  
  // Ensure crop is within image bounds
  const relativeLeft = Math.max(0, Math.min(cropLeft, imgScaledWidth));
  const relativeTop = Math.max(0, Math.min(cropTop, imgScaledHeight));
  const relativeWidth = Math.max(1, Math.min(cropWidth, imgScaledWidth - relativeLeft));
  const relativeHeight = Math.max(1, Math.min(cropHeight, imgScaledHeight - relativeTop));
  
  // Convert to source image coordinates (undo scaling)
  const srcX = (relativeLeft / imgScaledWidth) * imgWidth;
  const srcY = (relativeTop / imgScaledHeight) * imgHeight;
  const srcWidth = (relativeWidth / imgScaledWidth) * imgWidth;
  const srcHeight = (relativeHeight / imgScaledHeight) * imgHeight;
  
  // Create a canvas to crop the image
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(srcWidth);
  canvas.height = Math.round(srcHeight);
  const ctx = canvas.getContext('2d');
  
  // Enable image smoothing for better quality
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  
  // Draw cropped portion
  try {
    ctx.drawImage(
      imgElement,
      Math.round(srcX),
      Math.round(srcY),
      Math.round(srcWidth),
      Math.round(srcHeight),
      0,
      0,
      Math.round(srcWidth),
      Math.round(srcHeight)
    );
  } catch (error) {
    console.error('Error drawing image to canvas:', error);
    showNotification('Lỗi khi crop ảnh: ' + error.message, 'error');
    cancelCrop();
    return;
  }
  
  // Create new image from cropped canvas
  const dataURL = canvas.toDataURL('image/png');
  
  // Show loading
  showNotification('Đang crop ảnh...', 'info');
  
  fabric.Image.fromURL(dataURL, (croppedImg) => {
    // Set properties - use crop rect position and maintain visual size
    const visualWidth = cropBounds.width;
    const visualHeight = cropBounds.height;
    const newScaleX = visualWidth / croppedImg.width;
    const newScaleY = visualHeight / croppedImg.height;
    
    croppedImg.set({
      left: cropBounds.left,
      top: cropBounds.top,
      scaleX: newScaleX,
      scaleY: newScaleY,
      selectable: true,
      evented: true,
      hasControls: true,
      hasBorders: true
    });
    
    // Copy properties from original image
    if (imageObj.bgId) {
      croppedImg.bgId = imageObj.bgId;
    }
    if (imageObj.opacity !== undefined) {
      croppedImg.opacity = imageObj.opacity;
    }
    // Don't copy angle - cropped image should be at 0°
    croppedImg.angle = 0;
    
    // Remove old image and crop rect
    fabricCanvas.remove(imageObj);
    if (cropRect && cropRect.cropRect) {
      fabricCanvas.remove(cropRect);
    }
    
    // Update references
    if (imageObj === mainImageObj) {
      mainImageObj = croppedImg;
    } else if (imageObj.bgId) {
      backgroundImageObjs[imageObj.bgId] = croppedImg;
      // Update background data
      const img = images[activeIndex];
      if (img && img.backgrounds) {
        const bgItem = img.backgrounds.find(b => b.id === imageObj.bgId);
        if (bgItem) {
          bgItem.x = croppedImg.left;
          bgItem.y = croppedImg.top;
          bgItem.width = croppedImg.width * croppedImg.scaleX;
          bgItem.height = croppedImg.height * croppedImg.scaleY;
        }
      }
    }
    
    // Add cropped image
    fabricCanvas.add(croppedImg);
    fabricCanvas.setActiveObject(croppedImg);
    fabricCanvas.renderAll();
    
    // Reset crop mode
    isCropMode = false;
    cropObject = null;
    const cropBtn = document.getElementById('crop-btn');
    if (cropBtn) cropBtn.classList.remove('active');
    
    // Save state after crop
    setTimeout(() => {
      saveState();
      updateLayersList();
      fitCanvasToContainer();
    }, 100);
    
    showNotification('Đã crop ảnh thành công', 'success');
  }, { crossOrigin: 'anonymous' });
}

// ========================================
// TEMPLATES FUNCTIONALITY
// ========================================

function loadTemplates() {
  const saved = localStorage.getItem('mocthinhTemplates');
  if (saved) {
    try {
      templates = JSON.parse(saved);
    } catch (e) {
      templates = [];
    }
  }
  renderTemplatesList();
}

function saveTemplates() {
  localStorage.setItem('mocthinhTemplates', JSON.stringify(templates));
}

function saveAsTemplate() {
  const img = images[activeIndex];
  if (!img) {
    showNotification('Chưa có ảnh để lưu template', 'warning');
    return;
  }
  
  const templateName = prompt('Nhập tên template:', img.sofa || 'Template mới');
  if (!templateName) return;
  
  const template = {
    id: 'tpl-' + Date.now(),
    name: templateName,
    sofa: img.sofa || '',
    code: img.code || '',
    size: img.size || '',
    material: img.material || '',
    price: img.price || '',
    createdAt: new Date().toISOString()
  };
  
  templates.push(template);
  saveTemplates();
  renderTemplatesList();
  showNotification('Đã lưu template: ' + templateName, 'success');
}

function loadTemplate(templateId) {
  const template = templates.find(t => t.id === templateId);
  if (!template) return;
  
  const img = images[activeIndex];
  if (!img) {
    showNotification('Chưa có ảnh để áp dụng template', 'warning');
    return;
  }
  
  img.sofa = template.sofa;
  img.code = template.code;
  img.size = template.size;
  img.material = template.material;
  img.price = template.price;
  
  updateInputs();
  updateTextObjects();
  saveState();
  showNotification('Đã áp dụng template: ' + template.name, 'success');
}

function deleteTemplate(templateId) {
  const template = templates.find(t => t.id === templateId);
  if (!template) return;
  
  if (!confirm(`Xóa template "${template.name}"?`)) return;
  
  templates = templates.filter(t => t.id !== templateId);
  saveTemplates();
  renderTemplatesList();
  showNotification('Đã xóa template', 'info');
}

function renderTemplatesList() {
  const container = document.getElementById('templates-list');
  if (!container) return;
  
  if (templates.length === 0) {
    container.innerHTML = '<div class="empty-state-small">Chưa có template nào</div>';
    return;
  }
  
  container.innerHTML = templates.map(tpl => `
    <div class="template-item">
      <div class="template-info">
        <div class="template-name">${escapeHtml(tpl.name)}</div>
        <div class="template-preview">
          ${tpl.sofa ? `<span>${escapeHtml(tpl.sofa)}</span>` : ''}
          ${tpl.code ? `<span class="text-danger">${escapeHtml(tpl.code)}</span>` : ''}
        </div>
      </div>
      <div class="template-actions">
        <button class="btn btn-sm btn-outline-primary" onclick="loadTemplate('${tpl.id}')" title="Áp dụng">
          <i class="bi bi-check-circle"></i>
        </button>
        <button class="btn btn-sm btn-outline-danger" onclick="deleteTemplate('${tpl.id}')" title="Xóa">
          <i class="bi bi-trash"></i>
        </button>
      </div>
    </div>
  `).join('');
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  // Initialize in correct order
  initFabricCanvas();
  initFilePond();
  initBackgroundUpload();
  initCanvasSizeSettings();
  loadTemplates();
  
  // Initial render (will be empty until images are loaded)
  setTimeout(() => {
    renderAll();
  }, 200);
});

// Handle window resize
let resizeTimeout;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    if (fabricCanvas) {
      // Only resize if using container width (not custom width)
      if (!canvasSettings.width) {
        const canvasEl = document.getElementById('fabric-canvas');
        if (canvasEl) {
          const container = canvasEl.parentElement;
          const width = container.clientWidth;
          fabricCanvas.setWidth(width);
          fabricCanvas.renderAll();
        }
      }
    }
  }, 250);
});



// ========================================
// Filters & Effects Functions
// ========================================

function applyFilter(filterType, value) {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj || activeObj.type !== 'image') {
    showNotification('Vui lòng chọn một ảnh để áp dụng filter', 'warning');
    return;
  }
  
  // Update value display
  const valueDisplay = document.getElementById(`${filterType}-value`);
  if (valueDisplay) {
    valueDisplay.textContent = filterType === 'blur' ? parseFloat(value).toFixed(2) : Math.round(value);
  }
  
  // Apply filter based on type
  switch(filterType) {
    case 'brightness':
      applyBrightness(activeObj, parseFloat(value));
      break;
    case 'contrast':
      applyContrast(activeObj, parseFloat(value));
      break;
    case 'saturation':
      applySaturation(activeObj, parseFloat(value));
      break;
    case 'blur':
      applyBlur(activeObj, parseFloat(value));
      break;
  }
  
  fabricCanvas.renderAll();
}

function applyBrightness(obj, value) {
  // Remove existing brightness filter
  obj.filters = obj.filters ? obj.filters.filter(f => f.type !== 'Brightness') : [];
  
  if (value !== 0) {
    obj.filters.push(new fabric.Image.filters.Brightness({
      brightness: value / 100
    }));
  }
  
  obj.applyFilters();
}

function applyContrast(obj, value) {
  // Remove existing contrast filter
  obj.filters = obj.filters ? obj.filters.filter(f => f.type !== 'Contrast') : [];
  
  if (value !== 0) {
    obj.filters.push(new fabric.Image.filters.Contrast({
      contrast: value / 100
    }));
  }
  
  obj.applyFilters();
}

function applySaturation(obj, value) {
  // Remove existing saturation filter
  obj.filters = obj.filters ? obj.filters.filter(f => f.type !== 'Saturation') : [];
  
  if (value !== 0) {
    obj.filters.push(new fabric.Image.filters.Saturation({
      saturation: value / 100
    }));
  }
  
  obj.applyFilters();
}

function applyBlur(obj, value) {
  // Remove existing blur filter
  obj.filters = obj.filters ? obj.filters.filter(f => f.type !== 'Blur') : [];
  
  if (value > 0) {
    obj.filters.push(new fabric.Image.filters.Blur({
      blur: value
    }));
  }
  
  obj.applyFilters();
}

function applyEffect(effectType) {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj || activeObj.type !== 'image') {
    showNotification('Vui lòng chọn một ảnh để áp dụng hiệu ứng', 'warning');
    return;
  }
  
  // Toggle effect
  const hasEffect = obj.filters && obj.filters.some(f => f.type === effectType.charAt(0).toUpperCase() + effectType.slice(1));
  
  if (hasEffect) {
    // Remove effect
    activeObj.filters = activeObj.filters.filter(f => f.type !== effectType.charAt(0).toUpperCase() + effectType.slice(1));
  } else {
    // Add effect
    switch(effectType) {
      case 'grayscale':
        activeObj.filters = activeObj.filters || [];
        activeObj.filters.push(new fabric.Image.filters.Grayscale());
        break;
      case 'sepia':
        activeObj.filters = activeObj.filters || [];
        activeObj.filters.push(new fabric.Image.filters.Sepia());
        break;
      case 'invert':
        activeObj.filters = activeObj.filters || [];
        activeObj.filters.push(new fabric.Image.filters.Invert());
        break;
    }
  }
  
  activeObj.applyFilters();
  fabricCanvas.renderAll();
  saveState();
  
  showNotification(`Đã ${hasEffect ? 'tắt' : 'bật'} hiệu ứng ${effectType}`, 'success');
}

function resetFilters() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj || activeObj.type !== 'image') {
    showNotification('Vui lòng chọn một ảnh để reset filters', 'warning');
    return;
  }
  
  // Remove all filters
  activeObj.filters = [];
  activeObj.applyFilters();
  fabricCanvas.renderAll();
  saveState();
  
  // Reset sliders
  document.getElementById('brightness-slider').value = 0;
  document.getElementById('contrast-slider').value = 0;
  document.getElementById('saturation-slider').value = 0;
  document.getElementById('blur-slider').value = 0;
  
  // Reset value displays
  document.getElementById('brightness-value').textContent = '0';
  document.getElementById('contrast-value').textContent = '0';
  document.getElementById('saturation-value').textContent = '0';
  document.getElementById('blur-value').textContent = '0';
  
  showNotification('Đã reset tất cả filters', 'success');
}


// ========================================
// CANVA-STYLE PANEL TOGGLE
// ========================================

function toggleRightPanel(panelName) {
  // Toggle menu items
  const menuItems = document.querySelectorAll('.menu-item');
  menuItems.forEach(item => {
    if (item.dataset.panel === panelName) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });
  
  // Toggle panels
  const panels = document.querySelectorAll('.panel-content');
  panels.forEach(panel => {
    panel.style.display = 'none';
  });
  
  const targetPanel = document.getElementById(`panel-${panelName}`);
  if (targetPanel) {
    targetPanel.style.display = 'block';
  }
}

// Initialize panel toggle on menu click
document.addEventListener('DOMContentLoaded', () => {
  const menuItems = document.querySelectorAll('.menu-item');
  menuItems.forEach(item => {
    item.addEventListener('click', () => {
      const panelName = item.dataset.panel;
      toggleRightPanel(panelName);
    });
  });
  
  // Show upload panel by default
  toggleRightPanel('upload');
});


// ========================================
// TEXT STYLING FUNCTIONS
// ========================================

function applyTextStyle(property, value) {
  const activeObj = fabricCanvas.getActiveObject();
  
  if (!activeObj || (activeObj.type !== 'i-text' && activeObj.type !== 'textbox')) {
    showNotification('Vui lòng chọn text để chỉnh sửa', 'warning');
    return;
  }
  
  // Update value display
  if (property === 'fontSize') {
    document.getElementById('font-size-value').textContent = value;
    activeObj.set(property, parseInt(value));
  } else if (property === 'lineHeight') {
    document.getElementById('line-height-value').textContent = value;
    activeObj.set(property, parseFloat(value));
  } else if (property === 'fill') {
    // Update both color picker and hex input
    document.getElementById('text-color').value = value;
    document.getElementById('text-color-hex').value = value;
    activeObj.set(property, value);
  } else {
    activeObj.set(property, value);
  }
  
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã áp dụng style', 'success');
}

function toggleTextEffect(effect) {
  const activeObj = fabricCanvas.getActiveObject();
  
  if (!activeObj || (activeObj.type !== 'i-text' && activeObj.type !== 'textbox')) {
    showNotification('Vui lòng chọn text để chỉnh sửa', 'warning');
    return;
  }
  
  switch(effect) {
    case 'italic':
      activeObj.set('fontStyle', activeObj.fontStyle === 'italic' ? 'normal' : 'italic');
      break;
    case 'underline':
      activeObj.set('underline', !activeObj.underline);
      break;
    case 'linethrough':
      activeObj.set('linethrough', !activeObj.linethrough);
      break;
  }
  
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã áp dụng hiệu ứng', 'success');
}

function addTextShadow() {
  const activeObj = fabricCanvas.getActiveObject();
  
  if (!activeObj || (activeObj.type !== 'i-text' && activeObj.type !== 'textbox')) {
    showNotification('Vui lòng chọn text để chỉnh sửa', 'warning');
    return;
  }
  
  activeObj.set('shadow', {
    color: 'rgba(0,0,0,0.5)',
    blur: 10,
    offsetX: 5,
    offsetY: 5
  });
  
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã thêm bóng đổ', 'success');
}

function removeTextShadow() {
  const activeObj = fabricCanvas.getActiveObject();
  
  if (!activeObj || (activeObj.type !== 'i-text' && activeObj.type !== 'textbox')) {
    showNotification('Vui lòng chọn text để chỉnh sửa', 'warning');
    return;
  }
  
  activeObj.set('shadow', null);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã xóa bóng đổ', 'success');
}

function applyTextStroke() {
  const activeObj = fabricCanvas.getActiveObject();
  
  if (!activeObj || (activeObj.type !== 'i-text' && activeObj.type !== 'textbox')) {
    showNotification('Vui lòng chọn text để chỉnh sửa', 'warning');
    return;
  }
  
  const strokeColor = document.getElementById('text-stroke-color').value;
  const strokeWidth = document.getElementById('text-stroke-width').value;
  
  document.getElementById('stroke-width-value').textContent = strokeWidth;
  
  activeObj.set({
    stroke: strokeColor,
    strokeWidth: parseInt(strokeWidth)
  });
  
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã áp dụng viền chữ', 'success');
}

function applyTextTemplate(templateName) {
  const activeObj = fabricCanvas.getActiveObject();
  
  if (!activeObj || (activeObj.type !== 'i-text' && activeObj.type !== 'textbox')) {
    showNotification('Vui lòng chọn text để chỉnh sửa', 'warning');
    return;
  }
  
  const templates = {
    heading: {
      fontSize: 32,
      fontWeight: 'bold',
      fontFamily: 'Arial',
      fill: '#000000',
      textAlign: 'left'
    },
    subtitle: {
      fontSize: 20,
      fontWeight: 'normal',
      fontStyle: 'italic',
      fontFamily: 'Georgia',
      fill: '#333333',
      textAlign: 'left'
    },
    body: {
      fontSize: 16,
      fontWeight: 'normal',
      fontFamily: 'Arial',
      fill: '#000000',
      textAlign: 'left'
    },
    highlight: {
      fontSize: 24,
      fontWeight: 'bold',
      fontFamily: 'Impact',
      fill: '#e11d48',
      textAlign: 'center',
      shadow: {
        color: 'rgba(225, 29, 72, 0.3)',
        blur: 10,
        offsetX: 3,
        offsetY: 3
      }
    }
  };
  
  const template = templates[templateName];
  if (template) {
    activeObj.set(template);
    fabricCanvas.renderAll();
    saveState();
    showNotification(`Đã áp dụng mẫu: ${templateName}`, 'success');
  }
}

// Update text controls when selecting text
fabricCanvas.on('selection:created', updateTextControls);
fabricCanvas.on('selection:updated', updateTextControls);

function updateTextControls(e) {
  const activeObj = e.selected ? e.selected[0] : fabricCanvas.getActiveObject();
  
  if (!activeObj || (activeObj.type !== 'i-text' && activeObj.type !== 'textbox')) {
    return;
  }
  
  // Update controls with current text properties
  const fontFamily = document.getElementById('text-font-family');
  const fontSize = document.getElementById('text-font-size');
  const fontWeight = document.getElementById('text-font-weight');
  const textColor = document.getElementById('text-color');
  const textColorHex = document.getElementById('text-color-hex');
  const lineHeight = document.getElementById('text-line-height');
  
  if (fontFamily) fontFamily.value = activeObj.fontFamily || 'Arial';
  if (fontSize) {
    fontSize.value = activeObj.fontSize || 16;
    document.getElementById('font-size-value').textContent = activeObj.fontSize || 16;
  }
  if (fontWeight) fontWeight.value = activeObj.fontWeight || 'normal';
  if (textColor) textColor.value = activeObj.fill || '#000000';
  if (textColorHex) textColorHex.value = activeObj.fill || '#000000';
  if (lineHeight) {
    lineHeight.value = activeObj.lineHeight || 1.2;
    document.getElementById('line-height-value').textContent = activeObj.lineHeight || 1.2;
  }
}


// ========================================
// EXPORT OPTIONS
// ========================================

// Toggle custom size inputs
document.addEventListener('DOMContentLoaded', () => {
  const customSizeCheckbox = document.getElementById('export-custom-size');
  const customSizeInputs = document.getElementById('custom-size-inputs');
  
  if (customSizeCheckbox && customSizeInputs) {
    customSizeCheckbox.addEventListener('change', (e) => {
      customSizeInputs.style.display = e.target.checked ? 'block' : 'none';
    });
  }
  
  // Update quality value display
  const qualitySlider = document.getElementById('export-quality');
  const qualityValue = document.getElementById('quality-value');
  
  if (qualitySlider && qualityValue) {
    qualitySlider.addEventListener('input', (e) => {
      qualityValue.textContent = e.target.value;
    });
  }
});


// ========================================
// SHAPES & ELEMENTS FUNCTIONS
// ========================================

function addShape(shapeType) {
  if (!fabricCanvas) {
    showNotification('Vui lòng tải ảnh trước', 'warning');
    return;
  }
  
  let shape;
  const centerX = fabricCanvas.width / 2;
  const centerY = fabricCanvas.height / 2;
  
  switch(shapeType) {
    case 'rectangle':
      shape = new fabric.Rect({
        left: centerX - 50,
        top: centerY - 50,
        width: 100,
        height: 100,
        fill: '#667eea',
        stroke: '#ffffff',
        strokeWidth: 2
      });
      break;
      
    case 'circle':
      shape = new fabric.Circle({
        left: centerX - 50,
        top: centerY - 50,
        radius: 50,
        fill: '#667eea',
        stroke: '#ffffff',
        strokeWidth: 2
      });
      break;
      
    case 'triangle':
      shape = new fabric.Triangle({
        left: centerX - 50,
        top: centerY - 50,
        width: 100,
        height: 100,
        fill: '#667eea',
        stroke: '#ffffff',
        strokeWidth: 2
      });
      break;
      
    case 'star':
      // Create star using polygon
      const points = [];
      const spikes = 5;
      const outerRadius = 50;
      const innerRadius = 25;
      
      for (let i = 0; i < spikes * 2; i++) {
        const radius = i % 2 === 0 ? outerRadius : innerRadius;
        const angle = (Math.PI / spikes) * i;
        points.push({
          x: radius * Math.sin(angle),
          y: -radius * Math.cos(angle)
        });
      }
      
      shape = new fabric.Polygon(points, {
        left: centerX - 50,
        top: centerY - 50,
        fill: '#667eea',
        stroke: '#ffffff',
        strokeWidth: 2
      });
      break;
  }
  
  if (shape) {
    fabricCanvas.add(shape);
    fabricCanvas.setActiveObject(shape);
    fabricCanvas.renderAll();
    saveState();
    showNotification('Đã thêm hình ' + shapeType, 'success');
  }
}

function addIcon(iconType) {
  if (!fabricCanvas) {
    showNotification('Vui lòng tải ảnh trước', 'warning');
    return;
  }
  
  const centerX = fabricCanvas.width / 2;
  const centerY = fabricCanvas.height / 2;
  
  // Create text-based icon using Bootstrap Icons font
  const iconMap = {
    'heart': { icon: '♥', color: '#e11d48' },
    'star': { icon: '★', color: '#f59e0b' },
    'arrow': { icon: '→', color: '#3b82f6' },
    'emoji': { icon: '☺', color: '#10b981' }
  };
  
  const iconData = iconMap[iconType];
  if (iconData) {
    const icon = new fabric.Text(iconData.icon, {
      left: centerX - 25,
      top: centerY - 25,
      fontSize: 50,
      fill: iconData.color,
      fontFamily: 'Arial'
    });
    
    fabricCanvas.add(icon);
    fabricCanvas.setActiveObject(icon);
    fabricCanvas.renderAll();
    saveState();
    showNotification('Đã thêm icon ' + iconType, 'success');
  }
}

function addFrame() {
  if (!fabricCanvas) {
    showNotification('Vui lòng tải ảnh trước', 'warning');
    return;
  }
  
  const frame = new fabric.Rect({
    left: 20,
    top: 20,
    width: fabricCanvas.width - 40,
    height: fabricCanvas.height - 40,
    fill: 'transparent',
    stroke: '#ffffff',
    strokeWidth: 10,
    selectable: true
  });
  
  fabricCanvas.add(frame);
  fabricCanvas.setActiveObject(frame);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã thêm khung ảnh', 'success');
}

function addBorder() {
  if (!fabricCanvas) {
    showNotification('Vui lòng tải ảnh trước', 'warning');
    return;
  }
  
  const border = new fabric.Rect({
    left: 0,
    top: 0,
    width: fabricCanvas.width,
    height: fabricCanvas.height,
    fill: 'transparent',
    stroke: '#667eea',
    strokeWidth: 5,
    selectable: false,
    evented: false
  });
  
  fabricCanvas.add(border);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã thêm viền', 'success');
}


// ========================================
// ADVANCED EDITING FUNCTIONS
// ========================================

function flipHorizontal() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj) {
    showNotification('Vui lòng chọn object để lật', 'warning');
    return;
  }
  
  activeObj.set('flipX', !activeObj.flipX);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã lật ngang', 'success');
}

function flipVertical() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj) {
    showNotification('Vui lòng chọn object để lật', 'warning');
    return;
  }
  
  activeObj.set('flipY', !activeObj.flipY);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã lật dọc', 'success');
}

function removeBackground() {
  showNotification('Chức năng xóa nền AI cần API key từ remove.bg hoặc tương tự', 'info');
  // TODO: Integrate with remove.bg API or similar service
  // Example: https://www.remove.bg/api
}

function magicEraser() {
  showNotification('Chức năng Magic Eraser cần AI model phức tạp', 'info');
  // TODO: Implement using AI-based inpainting
}

function cloneStamp() {
  showNotification('Chức năng Clone Stamp đang phát triển', 'info');
  // TODO: Implement clone stamp tool
}

function perspectiveTransform() {
  showNotification('Chức năng Perspective Transform đang phát triển', 'info');
  // TODO: Implement perspective transformation
}


// ========================================
// POSITION & ALIGNMENT FUNCTIONS
// ========================================

function alignTop() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj) {
    showNotification('Vui lòng chọn object', 'warning');
    return;
  }
  
  activeObj.set('top', 0);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã căn trên', 'success');
}

function alignBottom() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj) {
    showNotification('Vui lòng chọn object', 'warning');
    return;
  }
  
  activeObj.set('top', fabricCanvas.height - activeObj.height * activeObj.scaleY);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã căn dưới', 'success');
}

function alignLeft() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj) {
    showNotification('Vui lòng chọn object', 'warning');
    return;
  }
  
  activeObj.set('left', 0);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã căn trái', 'success');
}

function alignRight() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj) {
    showNotification('Vui lòng chọn object', 'warning');
    return;
  }
  
  activeObj.set('left', fabricCanvas.width - activeObj.width * activeObj.scaleX);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã căn phải', 'success');
}

function alignCenterHorizontal() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj) {
    showNotification('Vui lòng chọn object', 'warning');
    return;
  }
  
  activeObj.set('left', (fabricCanvas.width - activeObj.width * activeObj.scaleX) / 2);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã căn giữa ngang', 'success');
}

function alignCenterVertical() {
  const activeObj = fabricCanvas.getActiveObject();
  if (!activeObj) {
    showNotification('Vui lòng chọn object', 'warning');
    return;
  }
  
  activeObj.set('top', (fabricCanvas.height - activeObj.height * activeObj.scaleY) / 2);
  fabricCanvas.renderAll();
  saveState();
  showNotification('Đã căn giữa dọc', 'success');
}


// ========================================
// ENHANCED EXPORT FUNCTIONS
// ========================================

function exportWithOptions() {
  if (!fabricCanvas || images.length === 0) {
    showNotification('Chưa có ảnh để xuất', 'warning');
    return;
  }
  
  // Cancel crop mode if active
  if (isCropMode) {
    cancelCrop();
  }
  
  // Get export options
  const format = document.getElementById('export-format')?.value || 'png';
  const quality = parseInt(document.getElementById('export-quality')?.value || 100) / 100;
  const transparent = document.getElementById('export-transparent')?.checked || false;
  const customSize = document.getElementById('export-custom-size')?.checked || false;
  
  let width = fabricCanvas.width;
  let height = fabricCanvas.height;
  
  if (customSize) {
    const customWidth = parseInt(document.getElementById('export-width')?.value);
    const customHeight = parseInt(document.getElementById('export-height')?.value);
    
    if (customWidth && customHeight) {
      width = customWidth;
      height = customHeight;
    }
  }
  
  // Hide crop rectangles and deselect objects
  const objects = fabricCanvas.getObjects();
  const cropRects = objects.filter(obj => obj.cropRect);
  cropRects.forEach(rect => rect.visible = false);
  
  fabricCanvas.discardActiveObject();
  fabricCanvas.renderAll();
  
  // Set background color if not transparent
  const originalBg = fabricCanvas.backgroundColor;
  if (!transparent && format === 'png') {
    fabricCanvas.backgroundColor = '#ffffff';
  }
  
  // Calculate multiplier for custom size
  const multiplier = customSize ? Math.min(width / fabricCanvas.width, height / fabricCanvas.height) : 2;
  
  // Export based on format
  let dataURL;
  if (format === 'pdf') {
    showNotification('Export PDF đang phát triển', 'info');
    return;
  } else {
    const mimeType = format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
    dataURL = fabricCanvas.toDataURL({
      format: format === 'jpg' ? 'jpeg' : format,
      quality: quality,
      multiplier: multiplier,
      enableRetinaScaling: false
    });
  }
  
  // Restore original background
  fabricCanvas.backgroundColor = originalBg;
  
  // Restore crop rectangles visibility
  cropRects.forEach(rect => rect.visible = true);
  fabricCanvas.renderAll();
  
  // Download
  const img = images[activeIndex];
  const fileName = `${img.code || 'image'}_${Date.now()}.${format}`;
  
  const link = document.createElement('a');
  link.download = fileName;
  link.href = dataURL;
  link.click();
  
  showNotification(`Đã xuất ${format.toUpperCase()} thành công!`, 'success');
}

// Update exportCurrentImage to use new options
const originalExportCurrentImage = exportCurrentImage;
exportCurrentImage = function() {
  exportWithOptions();
};


// ========================================
// SAVE/LOAD PROJECT FUNCTIONS
// ========================================

function saveProject() {
  if (images.length === 0) {
    showNotification('Chưa có dự án để lưu', 'warning');
    return;
  }
  
  const project = {
    version: '2.0.0',
    timestamp: new Date().toISOString(),
    images: images,
    canvasSettings: canvasSettings,
    activeIndex: activeIndex,
    canvasState: fabricCanvas ? fabricCanvas.toJSON() : null
  };
  
  const projectJSON = JSON.stringify(project, null, 2);
  const blob = new Blob([projectJSON], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.download = `mocthịnh_project_${Date.now()}.json`;
  link.href = url;
  link.click();
  
  URL.revokeObjectURL(url);
  showNotification('Đã lưu dự án thành công!', 'success');
}

function loadProject() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';
  
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const project = JSON.parse(event.target.result);
        
        // Validate project
        if (!project.version || !project.images) {
          throw new Error('Invalid project file');
        }
        
        // Load project data
        images = project.images || [];
        canvasSettings = project.canvasSettings || { width: 1280, height: 720 };
        activeIndex = project.activeIndex || 0;
        
        // Re-initialize canvas with new settings
        initFabricCanvas();
        
        // Render all
        renderAll();
        
        // Load canvas state if available
        if (project.canvasState && fabricCanvas) {
          fabricCanvas.loadFromJSON(project.canvasState, () => {
            fabricCanvas.renderAll();
            restoreObjects();
            updateLayersList();
          });
        }
        
        showNotification('Đã mở dự án thành công!', 'success');
      } catch (error) {
        console.error('Load project error:', error);
        showNotification('Lỗi khi mở dự án: ' + error.message, 'error');
      }
    };
    
    reader.readAsText(file);
  };
  
  input.click();
}

function connectGoogleDrive() {
  showNotification('Chức năng Google Drive cần Google API key và OAuth', 'info');
  // TODO: Implement Google Drive API integration
  // Requires: Google API Client Library, OAuth 2.0 setup
}

function saveToGoogleDrive() {
  showNotification('Vui lòng kết nối Google Drive trước', 'warning');
  // TODO: Implement after Google Drive connection
}

function loadFromGoogleDrive() {
  showNotification('Vui lòng kết nối Google Drive trước', 'warning');
  // TODO: Implement after Google Drive connection
}


function selectMainImage() {
  if (!fabricCanvas || !mainImageObj) return;
  fabricCanvas.setActiveObject(mainImageObj);
  fabricCanvas.renderAll();
  updateControls();
  updateLayersList();
}
