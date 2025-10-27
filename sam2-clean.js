// SAM2 (Segment Anything Model 2) Integration - Clean Version
// Version: 3.0 - 2024-01-27
// 使用 IIFE 避免全域變數衝突

(function() {
    'use strict';
    
    console.log('🔄 載入 SAM2 Clean v3.0...');

// SAM2 核心類別
class SAM2Segmentation {
    constructor() {
        this.session = null;
        this.modelLoaded = false;
        this.imageEmbedding = null;
        this.segments = [];
        this.selectedSegment = null;
        this.originalImage = null;
    }

    // 使用 Canvas API 進行簡易分割 (替代方案)
    async simpleSegmentation(canvas, x, y) {
        const ctx = canvas.getContext('2d');
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        
        // 使用魔術棒算法 (Flood Fill)
        const targetColor = this.getPixelColor(imageData, x, y);
        const mask = this.floodFill(imageData, x, y, targetColor, 30);
        
        return mask;
    }

    getPixelColor(imageData, x, y) {
        const index = (y * imageData.width + x) * 4;
        return {
            r: imageData.data[index],
            g: imageData.data[index + 1],
            b: imageData.data[index + 2],
            a: imageData.data[index + 3]
        };
    }

    colorDistance(c1, c2) {
        return Math.sqrt(
            Math.pow(c1.r - c2.r, 2) +
            Math.pow(c1.g - c2.g, 2) +
            Math.pow(c1.b - c2.b, 2)
        );
    }

    floodFill(imageData, startX, startY, targetColor, tolerance) {
        const { width, height } = imageData;
        const visited = new Uint8Array(width * height);
        const mask = new Uint8Array(width * height);
        const stack = [[startX, startY]];
        
        while (stack.length > 0) {
            const [x, y] = stack.pop();
            
            if (x < 0 || x >= width || y < 0 || y >= height) continue;
            
            const index = y * width + x;
            if (visited[index]) continue;
            
            const currentColor = this.getPixelColor(imageData, x, y);
            if (this.colorDistance(currentColor, targetColor) > tolerance) continue;
            
            visited[index] = 1;
            mask[index] = 255;
            
            stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        }
        
        return { data: mask, width, height };
    }

    // 將遮罩繪製到 Canvas
    drawMask(canvas, mask, color = 'rgba(0, 255, 0, 0.5)') {
        const ctx = canvas.getContext('2d');
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = mask.width;
        tempCanvas.height = mask.height;
        const tempCtx = tempCanvas.getContext('2d');
        
        const imageData = tempCtx.createImageData(mask.width, mask.height);
        const rgb = this.parseColor(color);
        
        for (let i = 0; i < mask.data.length; i++) {
            if (mask.data[i] > 0) {
                const pixelIndex = i * 4;
                imageData.data[pixelIndex] = rgb.r;
                imageData.data[pixelIndex + 1] = rgb.g;
                imageData.data[pixelIndex + 2] = rgb.b;
                imageData.data[pixelIndex + 3] = rgb.a;
            }
        }
        
        tempCtx.putImageData(imageData, 0, 0);
        ctx.drawImage(tempCanvas, 0, 0, canvas.width, canvas.height);
    }

    parseColor(color) {
        const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (match) {
            return {
                r: parseInt(match[1]),
                g: parseInt(match[2]),
                b: parseInt(match[3]),
                a: match[4] ? Math.floor(parseFloat(match[4]) * 255) : 255
            };
        }
        return { r: 0, g: 255, b: 0, a: 128 };
    }

    // 提取邊界框
    extractBoundingBox(mask) {
        let minX = mask.width, minY = mask.height;
        let maxX = 0, maxY = 0;
        
        for (let y = 0; y < mask.height; y++) {
            for (let x = 0; x < mask.width; x++) {
                if (mask.data[y * mask.width + x] > 0) {
                    minX = Math.min(minX, x);
                    minY = Math.min(minY, y);
                    maxX = Math.max(maxX, x);
                    maxY = Math.max(maxY, y);
                }
            }
        }
        
        return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    }

    // 保存分割區塊
    saveSegment(mask, bbox, originalCanvas) {
        const segment = {
            id: Date.now(),
            mask: mask,
            bbox: bbox,
            imageData: this.extractSegmentImage(originalCanvas, mask, bbox),
            shapeType: this.detectShapeType(mask, bbox),
            controlPoints: this.generateControlPoints(bbox),
            deformation: { skewX: 0, skewY: 0, perspective: [0, 0, 0, 0] },
            properties: {
                brightness: 100,
                contrast: 100,
                saturation: 100,
                hue: 0,
                blur: 0,
                opacity: 100
            }
        };
        
        this.segments.push(segment);
        
        // 從原始圖像中移除這個區域
        this.removeSegmentFromOriginal(this.originalImage, mask, bbox);
        
        return segment;
    }

    // 偵測形狀類型
    detectShapeType(mask, bbox) {
        const area = this.calculateMaskArea(mask);
        const rectArea = bbox.width * bbox.height;
        const circularity = this.calculateCircularity(mask, bbox);
        
        if (circularity > 0.85) return 'circle';
        if (area / rectArea > 0.9) return 'rect';
        return 'polygon';
    }

    calculateMaskArea(mask) {
        let area = 0;
        for (let i = 0; i < mask.data.length; i++) {
            if (mask.data[i] > 0) area++;
        }
        return area;
    }

    calculateCircularity(mask, bbox) {
        const centerX = bbox.x + bbox.width / 2;
        const centerY = bbox.y + bbox.height / 2;
        const radius = Math.min(bbox.width, bbox.height) / 2;
        
        let insideCircle = 0, totalMask = 0;
        
        for (let y = bbox.y; y < bbox.y + bbox.height; y++) {
            for (let x = bbox.x; x < bbox.x + bbox.width; x++) {
                const dist = Math.sqrt(Math.pow(x - centerX, 2) + Math.pow(y - centerY, 2));
                const maskIndex = y * mask.width + x;
                
                if (mask.data[maskIndex] > 0) {
                    totalMask++;
                    if (dist <= radius) insideCircle++;
                }
            }
        }
        
        return totalMask > 0 ? insideCircle / totalMask : 0;
    }

    // 生成控制點
    generateControlPoints(bbox) {
        const { x, y, width, height } = bbox;
        return {
            topLeft: { x, y },
            topRight: { x: x + width, y },
            bottomLeft: { x, y: y + height },
            bottomRight: { x: x + width, y: y + height },
            topMid: { x: x + width / 2, y },
            bottomMid: { x: x + width / 2, y: y + height },
            leftMid: { x, y: y + height / 2 },
            rightMid: { x: x + width, y: y + height / 2 },
            center: { x: x + width / 2, y: y + height / 2 }
        };
    }

    // 提取分割區塊的圖像
    extractSegmentImage(canvas, mask, bbox) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = bbox.width;
        tempCanvas.height = bbox.height;
        const tempCtx = tempCanvas.getContext('2d');
        
        const ctx = canvas.getContext('2d');
        const sourceData = ctx.getImageData(bbox.x, bbox.y, bbox.width, bbox.height);
        const maskData = new Uint8ClampedArray(sourceData.data);
        
        // 應用遮罩：只保留分割區域的像素
        for (let y = 0; y < bbox.height; y++) {
            for (let x = 0; x < bbox.width; x++) {
                const maskIndex = (bbox.y + y) * mask.width + (bbox.x + x);
                const pixelIndex = (y * bbox.width + x) * 4;
                
                // 如果不在遮罩內，設為完全透明
                if (mask.data[maskIndex] === 0) {
                    maskData[pixelIndex + 3] = 0;
                }
            }
        }
        
        const imageData = new ImageData(maskData, bbox.width, bbox.height);
        tempCtx.putImageData(imageData, 0, 0);
        
        return tempCanvas;
    }

    // 從原圖中移除分割區域（用於避免重疊）
    removeSegmentFromOriginal(canvas, mask, bbox) {
        const ctx = canvas.getContext('2d');
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        
        // 將分割區域設為透明
        for (let y = 0; y < bbox.height; y++) {
            for (let x = 0; x < bbox.width; x++) {
                const maskIndex = (bbox.y + y) * mask.width + (bbox.x + x);
                
                if (mask.data[maskIndex] > 0) {
                    const canvasIndex = ((bbox.y + y) * canvas.width + (bbox.x + x)) * 4;
                    imageData.data[canvasIndex + 3] = 0; // 設為透明
                }
            }
        }
        
        ctx.putImageData(imageData, 0, 0);
    }

    updateSegmentProperties(segmentId, properties) {
        const segment = this.segments.find(s => s.id === segmentId);
        if (!segment) return;
        Object.assign(segment.properties, properties);
        return segment;
    }

    updateControlPoint(segment, pointName, newX, newY) {
        segment.controlPoints[pointName] = { x: newX, y: newY };
        this.updateDeformation(segment);
    }

    updateDeformation(segment) {
        const cp = segment.controlPoints;
        const originalBbox = segment.bbox;
        
        const topWidth = cp.topRight.x - cp.topLeft.x;
        const bottomWidth = cp.bottomRight.x - cp.bottomLeft.x;
        const leftHeight = cp.bottomLeft.y - cp.topLeft.y;
        const rightHeight = cp.bottomRight.y - cp.topRight.y;
        
        segment.deformation.skewX = (bottomWidth - topWidth) / originalBbox.width;
        segment.deformation.skewY = (rightHeight - leftHeight) / originalBbox.height;
        segment.deformation.perspective = [
            cp.topLeft.x - originalBbox.x,
            cp.topLeft.y - originalBbox.y,
            cp.bottomRight.x - (originalBbox.x + originalBbox.width),
            cp.bottomRight.y - (originalBbox.y + originalBbox.height)
        ];
    }

    applyFilters(segment) {
        const canvas = document.createElement('canvas');
        canvas.width = segment.imageData.width;
        canvas.height = segment.imageData.height;
        const ctx = canvas.getContext('2d');
        
        const { brightness, contrast, saturation, hue, blur, opacity } = segment.properties;
        
        ctx.filter = [
            `brightness(${brightness}%)`,
            `contrast(${contrast}%)`,
            `saturate(${saturation}%)`,
            `hue-rotate(${hue}deg)`,
            `blur(${blur}px)`,
            `opacity(${opacity}%)`
        ].join(' ');
        
        ctx.drawImage(segment.imageData, 0, 0);
        
        return canvas;
    }

    mergeSegments(canvas) {
        const ctx = canvas.getContext('2d');
        
        // 完全清空畫布
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // 如果有原始圖像，繪製它（這個原始圖已經移除了分割區域）
        if (this.originalImage) {
            ctx.drawImage(this.originalImage, 0, 0);
        }
        
        // 繪製所有分割區塊（編輯後的版本）
        this.segments.forEach(segment => {
            this.drawTransformedSegment(ctx, segment);
        });
    }

    // 保存原始圖像（在第一次分割時調用）
    saveOriginalImage(canvas) {
        if (this.originalImage) return; // 已經保存過，不要重複保存
        
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(canvas, 0, 0);
        this.originalImage = tempCanvas;
    }

    // 更新原始圖像（移除分割區域後）
    updateOriginalImage(canvas) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(canvas, 0, 0);
        this.originalImage = tempCanvas;
    }

    drawTransformedSegment(ctx, segment) {
        const filteredCanvas = this.applyFilters(segment);
        const cp = segment.controlPoints;
        
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        
        // 使用控制點計算變形
        const x1 = cp.topLeft.x;
        const y1 = cp.topLeft.y;
        const x2 = cp.topRight.x;
        const y2 = cp.topRight.y;
        const x3 = cp.bottomLeft.x;
        const y3 = cp.bottomLeft.y;
        
        // 計算變換
        const dx = x2 - x1;
        const dy = y2 - y1;
        const angle = Math.atan2(dy, dx);
        const scaleX = Math.sqrt(dx * dx + dy * dy) / segment.bbox.width;
        
        const leftHeight = Math.sqrt(Math.pow(x3 - x1, 2) + Math.pow(y3 - y1, 2));
        const scaleY = leftHeight / segment.bbox.height;
        
        ctx.translate(x1, y1);
        ctx.rotate(angle);
        ctx.scale(scaleX, scaleY);
        
        // 繪製濾鏡後的圖像
        ctx.drawImage(filteredCanvas, 0, 0);
        
        ctx.restore();
    }

    removeSegment(segmentId) {
        const index = this.segments.findIndex(s => s.id === segmentId);
        if (index !== -1) {
            this.segments.splice(index, 1);
        }
    }

    selectSegment(x, y) {
        for (let i = this.segments.length - 1; i >= 0; i--) {
            const segment = this.segments[i];
            const bbox = segment.bbox;
            
            if (x >= bbox.x && x <= bbox.x + bbox.width && 
                y >= bbox.y && y <= bbox.y + bbox.height) {
                
                const maskIndex = y * segment.mask.width + x;
                
                if (segment.mask.data[maskIndex] > 0) {
                    this.selectedSegment = segment;
                    console.log(`✓ 選中區塊 #${segment.id}`);
                    return segment;
                }
            }
        }
        return null;
    }

    drawSelectionBorder(canvas, segment) {
        const ctx = canvas.getContext('2d');
        const cp = segment.controlPoints;
        
        ctx.strokeStyle = '#00ff00';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 5]);
        ctx.beginPath();
        ctx.moveTo(cp.topLeft.x, cp.topLeft.y);
        ctx.lineTo(cp.topRight.x, cp.topRight.y);
        ctx.lineTo(cp.bottomRight.x, cp.bottomRight.y);
        ctx.lineTo(cp.bottomLeft.x, cp.bottomLeft.y);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        
        const pointNames = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight', 
                           'topMid', 'bottomMid', 'leftMid', 'rightMid', 'center'];
        
        pointNames.forEach(name => {
            const point = cp[name];
            ctx.fillStyle = name.includes('Mid') || name === 'center' ? '#FFD700' : '#00ff00';
            ctx.beginPath();
            ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();
        });
        
        ctx.fillStyle = '#00ff00';
        ctx.font = 'bold 14px Arial';
        ctx.fillText(`形狀: ${this.getShapeTypeName(segment.shapeType)}`, 
                     cp.topLeft.x, cp.topLeft.y - 10);
    }

    getShapeTypeName(type) {
        const names = { 'rect': '矩形', 'circle': '圓形', 'polygon': '多邊形' };
        return names[type] || type;
    }

    getControlPointAt(segment, x, y, threshold = 10) {
        const cp = segment.controlPoints;
        
        for (let name in cp) {
            const point = cp[name];
            const dist = Math.sqrt((point.x - x) ** 2 + (point.y - y) ** 2);
            if (dist <= threshold) {
                return name;
            }
        }
        
        return null;
    }

    saveOriginalImage(canvas) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(canvas, 0, 0);
        this.originalImage = tempCanvas;
    }

    // 更新原始圖像（移除分割區域後）
    updateOriginalImage(canvas) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(canvas, 0, 0);
        this.originalImage = tempCanvas;
    }

// 初始化
window.sam2 = new SAM2Segmentation();

console.log('✅ SAM2 Clean v3.0 已載入完成！');

// UI 狀態
let segmentMode = 'segment';
let currentSegment = null;
let draggingPoint = null;
let isDragging = false;

// 創建屬性編輯面板
function createPropertyPanel() {
    const panel = document.createElement('div');
    panel.id = 'segmentPropertyPanel';
    panel.style.cssText = `
        position: fixed;
        right: 20px;
        top: 100px;
        width: 320px;
        background: white;
        border-radius: 10px;
        box-shadow: 0 4px 20px rgba(0,0,0,0.3);
        padding: 20px;
        display: none;
        z-index: 1000;
        max-height: 80vh;
        overflow-y: auto;
    `;
    
    panel.innerHTML = `
        <h3 style="margin-top: 0;">🎨 區塊形狀編輯</h3>
        <div style="background: #f0f0f0; padding: 10px; border-radius: 5px; margin-bottom: 15px;">
            <strong>💡 操作說明：</strong><br>
            <small>
            • <span style="color: #00ff00;">●</span> 綠點 = 角點 (變梯形)<br>
            • <span style="color: #FFD700;">●</span> 金點 = 邊中點 (調整寬高)<br>
            • <span style="color: #FFD700;">●</span> 中心點 = 移動整體<br>
            • 拖拉控制點改變形狀
            </small>
        </div>
        <div class="property-group">
            <label>形狀類型: <span id="shapeType">-</span></label>
        </div>
        <div class="property-group">
            <button id="resetShape" class="btn btn-info" style="width: 100%;">🔄 重置形狀</button>
        </div>
        <hr style="margin: 15px 0;">
        <h4>濾鏡效果</h4>
        <div class="property-group">
            <label>亮度: <span id="brightnessValue">100</span>%</label>
            <input type="range" id="brightness" min="0" max="200" value="100">
        </div>
        <div class="property-group">
            <label>對比度: <span id="contrastValue">100</span>%</label>
            <input type="range" id="contrast" min="0" max="200" value="100">
        </div>
        <div class="property-group">
            <label>飽和度: <span id="saturationValue">100</span>%</label>
            <input type="range" id="saturation" min="0" max="200" value="100">
        </div>
        <div class="property-group">
            <label>色相: <span id="hueValue">0</span>°</label>
            <input type="range" id="hue" min="0" max="360" value="0">
        </div>
        <div class="property-group">
            <label>模糊: <span id="blurValue">0</span>px</label>
            <input type="range" id="blur" min="0" max="20" value="0">
        </div>
        <div class="property-group">
            <label>透明度: <span id="opacityValue">100</span>%</label>
            <input type="range" id="opacity" min="0" max="100" value="100">
        </div>
        <div style="margin-top: 20px; display: flex; gap: 10px;">
            <button id="applyProperties" class="btn btn-success" style="flex: 1;">✓ 套用</button>
            <button id="deleteSegment" class="btn btn-danger" style="flex: 1;">🗑 刪除</button>
        </div>
        <button id="mergeAllSegments" class="btn btn-primary" style="width: 100%; margin-top: 10px;">🔗 合併完成</button>
    `;
    
    document.body.appendChild(panel);
    return panel;
}

// 更新屬性顯示
function updatePropertyDisplay(segment) {
    const properties = segment.properties;
    
    const elements = {
        brightnessValue: document.getElementById('brightnessValue'),
        brightness: document.getElementById('brightness'),
        contrastValue: document.getElementById('contrastValue'),
        contrast: document.getElementById('contrast'),
        saturationValue: document.getElementById('saturationValue'),
        saturation: document.getElementById('saturation'),
        hueValue: document.getElementById('hueValue'),
        hue: document.getElementById('hue'),
        blurValue: document.getElementById('blurValue'),
        blur: document.getElementById('blur'),
        opacityValue: document.getElementById('opacityValue'),
        opacity: document.getElementById('opacity'),
        shapeType: document.getElementById('shapeType')
    };
    
    if (!elements.brightness) return;
    
    elements.brightnessValue.textContent = properties.brightness;
    elements.brightness.value = properties.brightness;
    elements.contrastValue.textContent = properties.contrast;
    elements.contrast.value = properties.contrast;
    elements.saturationValue.textContent = properties.saturation;
    elements.saturation.value = properties.saturation;
    elements.hueValue.textContent = properties.hue;
    elements.hue.value = properties.hue;
    elements.blurValue.textContent = properties.blur;
    elements.blur.value = properties.blur;
    elements.opacityValue.textContent = properties.opacity;
    elements.opacity.value = properties.opacity;
    
    if (elements.shapeType) {
        elements.shapeType.textContent = window.sam2.getShapeTypeName(segment.shapeType);
    }
}

// 綁定事件
document.addEventListener('DOMContentLoaded', () => {
    const sam2Btn = document.getElementById('sam2Btn');
    const canvas = document.getElementById('canvas');
    
    if (!sam2Btn || !canvas) {
        console.log('⚠️ 未找到必要的 DOM 元素');
        return;
    }
    
    const propertyPanel = createPropertyPanel();
    
    // 添加 CSS
    const style = document.createElement('style');
    style.textContent = `
        .property-group {
            margin-bottom: 15px;
        }
        .property-group label {
            display: block;
            margin-bottom: 5px;
            font-weight: bold;
        }
        .property-group input[type="range"] {
            width: 100%;
        }
    `;
    document.head.appendChild(style);
    
    // SAM2 按鈕事件
    if (sam2Btn) {
        sam2Btn.addEventListener('click', () => {
            if (segmentMode === 'segment') {
                segmentMode = 'segment-active';
                const btnText = document.getElementById('sam2BtnText') || sam2Btn;
                btnText.textContent = '點擊圖片分割';
                sam2Btn.style.background = '#FF9800';
                
                // 第一次啟動時保存原始圖像
                if (canvas.width > 0 && canvas.height > 0 && !window.sam2.originalImage) {
                    window.sam2.saveOriginalImage(canvas);
                    console.log('📸 已保存原始圖像');
                }
                
                canvas.style.cursor = 'crosshair';
                console.log('✅ SAM2 分割模式已啟用！');
            } else if (segmentMode === 'segment-active') {
                segmentMode = 'segment';
                const btnText = document.getElementById('sam2BtnText') || sam2Btn;
                btnText.textContent = 'SAM2 分割';
                sam2Btn.style.background = '#2196F3';
                canvas.style.cursor = 'default';
                
                if (propertyPanel) {
                    propertyPanel.style.display = 'none';
                }
                currentSegment = null;
                console.log('❌ SAM2 分割模式已關閉');
            }
        });
    }
    
    // 畫布點擊事件
    canvas.addEventListener('click', async (e) => {
        if (segmentMode !== 'segment-active') return;
        if (isDragging) {
            isDragging = false;
            return;
        }
        
        const rect = canvas.getBoundingClientRect();
        const x = Math.floor(e.clientX - rect.left);
        const y = Math.floor(e.clientY - rect.top);
        
        console.log(`點擊座標: (${x}, ${y})`);
        
        // 先檢查是否點擊控制點
        if (currentSegment) {
            const pointName = window.sam2.getControlPointAt(currentSegment, x, y, 15);
            if (pointName) {
                console.log(`點擊了控制點: ${pointName}，請拖拉來調整`);
                return;
            }
        }
        
        // 檢查是否點擊現有區塊
        const selectedSeg = window.sam2.selectSegment(x, y);
        
        if (selectedSeg) {
            currentSegment = selectedSeg;
            propertyPanel.style.display = 'block';
            updatePropertyDisplay(selectedSeg);
            
            window.sam2.mergeSegments(canvas);
            window.sam2.drawSelectionBorder(canvas, selectedSeg);
            
            console.log(`✅ 已選中區塊 #${selectedSeg.id} (${window.sam2.getShapeTypeName(selectedSeg.shapeType)})`);
            console.log('💡 可以拖拉控制點改變形狀');
        } else {
            // 執行新分割
            console.log(`🔍 執行分割於座標: (${x}, ${y})...`);
            
            const mask = await window.sam2.simpleSegmentation(canvas, x, y);
            
            if (mask) {
                const bbox = window.sam2.extractBoundingBox(mask);
                
                if (bbox.width < 5 || bbox.height < 5) {
                    console.log('❌ 分割區域太小');
                    return;
                }
                
                // 創建分割區塊（從當前畫布提取）
                const segment = window.sam2.saveSegment(mask, bbox, canvas);
                
                console.log(`✅ 新區塊 #${segment.id} (${window.sam2.getShapeTypeName(segment.shapeType)})`);
                
                // 顯示綠色遮罩提示
                window.sam2.drawMask(canvas, mask, 'rgba(0, 255, 0, 0.3)');
                
                setTimeout(() => {
                    // 重繪：原圖（已移除分割區域）+ 所有編輯後的區塊
                    window.sam2.mergeSegments(canvas);
                    console.log('💡 再次點擊此區塊可以選取並編輯');
                }, 1000);
            } else {
                console.log('❌ 分割失敗');
            }
        }
    });
    
    // 滑鼠按下事件
    canvas.addEventListener('mousedown', (e) => {
        if (segmentMode !== 'segment-active' || !currentSegment) return;
        
        const rect = canvas.getBoundingClientRect();
        const x = Math.floor(e.clientX - rect.left);
        const y = Math.floor(e.clientY - rect.top);
        
        const pointName = window.sam2.getControlPointAt(currentSegment, x, y);
        
        if (pointName) {
            draggingPoint = pointName;
            isDragging = true;
            canvas.style.cursor = 'move';
            e.preventDefault();
            console.log(`開始拖拉控制點: ${pointName}`);
        }
    });
    
    // 滑鼠移動事件
    canvas.addEventListener('mousemove', (e) => {
        const rect = canvas.getBoundingClientRect();
        const x = Math.floor(e.clientX - rect.left);
        const y = Math.floor(e.clientY - rect.top);
        
        if (!isDragging || !draggingPoint || !currentSegment) {
            if (segmentMode === 'segment-active' && currentSegment) {
                const pointName = window.sam2.getControlPointAt(currentSegment, x, y, 15);
                if (pointName) {
                    canvas.style.cursor = 'move';
                } else {
                    canvas.style.cursor = 'crosshair';
                }
            }
            return;
        }
        
        // 更新控制點位置
        if (draggingPoint === 'center') {
            const dx = x - currentSegment.controlPoints.center.x;
            const dy = y - currentSegment.controlPoints.center.y;
            
            Object.keys(currentSegment.controlPoints).forEach(key => {
                currentSegment.controlPoints[key].x += dx;
                currentSegment.controlPoints[key].y += dy;
            });
        } else {
            window.sam2.updateControlPoint(currentSegment, draggingPoint, x, y);
        }
        
        window.sam2.mergeSegments(canvas);
        window.sam2.drawSelectionBorder(canvas, currentSegment);
        
        e.preventDefault();
    });
    
    // 滑鼠放開事件
    canvas.addEventListener('mouseup', () => {
        if (isDragging) {
            isDragging = false;
            draggingPoint = null;
            canvas.style.cursor = 'crosshair';
            console.log('拖拉結束');
        }
    });
    
    canvas.addEventListener('mouseleave', () => {
        if (isDragging) {
            isDragging = false;
            draggingPoint = null;
            canvas.style.cursor = 'crosshair';
        }
    });
    
    // 屬性滑桿事件
    ['brightness', 'contrast', 'saturation', 'hue', 'blur', 'opacity'].forEach(prop => {
        const slider = document.getElementById(prop);
        const valueSpan = document.getElementById(prop + 'Value');
        
        if (slider) {
            slider.addEventListener('input', (e) => {
                valueSpan.textContent = e.target.value;
            });
        }
    });
    
    // 套用屬性
    document.getElementById('applyProperties')?.addEventListener('click', () => {
        if (!currentSegment) return;
        
        const properties = {
            brightness: parseInt(document.getElementById('brightness').value),
            contrast: parseInt(document.getElementById('contrast').value),
            saturation: parseInt(document.getElementById('saturation').value),
            hue: parseInt(document.getElementById('hue').value),
            blur: parseInt(document.getElementById('blur').value),
            opacity: parseInt(document.getElementById('opacity').value)
        };
        
        window.sam2.updateSegmentProperties(currentSegment.id, properties);
        window.sam2.mergeSegments(canvas);
        window.sam2.drawSelectionBorder(canvas, currentSegment);
        
        console.log('✓ 屬性已套用！');
    });
    
    // 重置形狀
    document.getElementById('resetShape')?.addEventListener('click', () => {
        if (!currentSegment) return;
        
        if (confirm('確定要重置此區塊的形狀嗎？')) {
            currentSegment.controlPoints = window.sam2.generateControlPoints(currentSegment.bbox);
            window.sam2.updateDeformation(currentSegment);
            window.sam2.mergeSegments(canvas);
            window.sam2.drawSelectionBorder(canvas, currentSegment);
            
            console.log('✓ 形狀已重置！');
        }
    });
    
    // 刪除區塊
    document.getElementById('deleteSegment')?.addEventListener('click', () => {
        if (!currentSegment) return;
        
        if (confirm('確定要刪除此區塊嗎？')) {
            window.sam2.removeSegment(currentSegment.id);
            window.sam2.mergeSegments(canvas);
            propertyPanel.style.display = 'none';
            currentSegment = null;
            console.log('✓ 區塊已刪除！');
        }
    });
    
    // 合併所有區塊
    document.getElementById('mergeAllSegments')?.addEventListener('click', () => {
        const segmentCount = window.sam2.segments.length;
        
        if (segmentCount === 0) {
            alert('⚠️ 沒有區塊可以合併！\n請先分割圖片並編輯區塊。');
            return;
        }
        
        if (confirm(`確定要合併 ${segmentCount} 個區塊嗎？\n合併後將清除所有控制點和選取框。`)) {
            // 最終繪製合併
            const ctx = canvas.getContext('2d');
            
            // 創建臨時畫布保存最終結果
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = canvas.width;
            tempCanvas.height = canvas.height;
            const tempCtx = tempCanvas.getContext('2d');
            
            // 繪製原始圖像
            if (window.sam2.originalImage) {
                tempCtx.drawImage(window.sam2.originalImage, 0, 0);
            }
            
            // 繪製所有編輯後的區塊
            window.sam2.segments.forEach(segment => {
                const filteredCanvas = window.sam2.applyFilters(segment);
                const cp = segment.controlPoints;
                
                tempCtx.save();
                tempCtx.globalCompositeOperation = 'source-over';
                
                const x1 = cp.topLeft.x;
                const y1 = cp.topLeft.y;
                const x2 = cp.topRight.x;
                const y2 = cp.topRight.y;
                const x3 = cp.bottomLeft.x;
                const y3 = cp.bottomLeft.y;
                
                const dx = x2 - x1;
                const dy = y2 - y1;
                const angle = Math.atan2(dy, dx);
                const scaleX = Math.sqrt(dx * dx + dy * dy) / segment.bbox.width;
                const leftHeight = Math.sqrt(Math.pow(x3 - x1, 2) + Math.pow(y3 - y1, 2));
                const scaleY = leftHeight / segment.bbox.height;
                
                tempCtx.translate(x1, y1);
                tempCtx.rotate(angle);
                tempCtx.scale(scaleX, scaleY);
                tempCtx.drawImage(filteredCanvas, 0, 0);
                
                tempCtx.restore();
            });
            
            // 清空主畫布並繪製最終結果
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(tempCanvas, 0, 0);
            
            // 清除所有區塊資料
            window.sam2.segments = [];
            window.sam2.originalImage = null;
            
            // 隱藏編輯面板
            propertyPanel.style.display = 'none';
            currentSegment = null;
            
            // 關閉分割模式
            segmentMode = 'segment';
            const btnText = document.getElementById('sam2BtnText') || sam2Btn;
            btnText.textContent = 'SAM2 分割';
            sam2Btn.style.background = '#2196F3';
            canvas.style.cursor = 'default';
            
            alert(`✓ 已成功合併 ${segmentCount} 個區塊！\n\n圖片已合成，您現在可以使用「💾 下載圖片」保存結果。`);
            console.log(`✅ 合併完成！已合成 ${segmentCount} 個區塊，所有控制點已清除`);
        }
    });
});

console.log(`
╔════════════════════════════════════════╗
║  SAM2 智能分割系統 v3.0 已就緒         ║
║  點擊「🤖 SAM2 分割」開始使用          ║
╚════════════════════════════════════════╝
`);

})();
