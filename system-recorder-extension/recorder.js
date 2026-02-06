// 操作记录器核心类
class OperationRecorder {
    constructor() {
        this.steps = [];
        this.isRecording = false;
        this.isPaused = false;
        this.currentSession = null;
        this.eventListeners = [];
        this.highlightElement = null;
        this.settings = this.loadDefaultSettings();
        this.init();
    }

    // 初始化
    init() {
        this.loadSettings();
        this.setupGlobalErrorHandler();
        this.setupPageUnloadHandler();
    }

    // 加载默认设置
    loadDefaultSettings() {
        return {
            autoScreenshot: true,
            recordClicks: true,
            recordInputs: true,
            recordNavigation: true,
            recordErrors: true,
            highlightElement: true,
            imageQuality: 0.7,
            maxSteps: 1000,
            screenshotDelay: 300,
            includeScreenshots: true,
            includeMetadata: true,
            compressImages: true
        };
    }

    // 加载设置
    async loadSettings() {
        try {
            const settings = await chrome.storage.local.get(['recorderSettings']);
            if (settings.recorderSettings) {
                this.settings = { ...this.settings, ...settings.recorderSettings };
            }
        } catch (error) {
            console.error('加载设置失败:', error);
        }
    }

    // 设置全局错误处理器
    setupGlobalErrorHandler() {
        const originalOnerror = window.onerror;
        window.onerror = (message, source, lineno, colno, error) => {
            if (this.isRecording && !this.isPaused && this.settings.recordErrors) {
                this.addStep('错误', `JavaScript错误: ${message}`, {
                    source,
                    lineno,
                    colno,
                    stack: error?.stack
                });
            }
            
            if (originalOnerror) {
                return originalOnerror(message, source, lineno, colno, error);
            }
        };
    }

    // 设置页面卸载处理器
    setupPageUnloadHandler() {
        window.addEventListener('beforeunload', () => {
            if (this.isRecording && !this.isPaused) {
                this.addStep('系统', '页面即将关闭');
                this.stopRecording();
            }
        });
    }

    // 开始录制
    async startRecording(sessionName = null) {
        if (this.isRecording) {
            return { success: false, error: '已经在录制中' };
        }

        this.isRecording = true;
        this.isPaused = false;
        this.steps = [];
        
        this.currentSession = {
            id: Date.now().toString(),
            name: sessionName || `录制_${new Date().toLocaleDateString()}_${new Date().toLocaleTimeString()}`,
            startTime: new Date(),
            url: window.location.href,
            title: document.title,
            userAgent: navigator.userAgent,
            steps: []
        };

        await this.setupEventListeners();
        
        this.addStep('系统', '开始录制操作', {
            url: window.location.href,
            title: document.title
        });

        // 发送开始录制消息
        this.sendMessage('RECORDING_STARTED', {
            sessionName: this.currentSession.name,
            startTime: this.currentSession.startTime,
            stepCount: this.steps.length
        });

        // 当前页面内直接显示 toast（content 与 recorder 同页，消息不会回传）
        if (typeof window.showToast === 'function') {
            window.showToast('录制已开始', 'success');
        }

        return {
            success: true,
            session: this.currentSession
        };
    }

    // 设置事件监听器
    async setupEventListeners() {
        this.removeEventListeners();
        
        const events = [
            { type: 'click', handler: this.handleClick.bind(this) },
            { type: 'dblclick', handler: this.handleDoubleClick.bind(this) },
            { type: 'change', handler: this.handleChange.bind(this) },
            { type: 'input', handler: this.handleInput.bind(this) },
            { type: 'submit', handler: this.handleSubmit.bind(this) },
            { type: 'focus', handler: this.handleFocus.bind(this) },
            { type: 'blur', handler: this.handleBlur.bind(this) },
            { type: 'keydown', handler: this.handleKeyDown.bind(this) },
            { type: 'keyup', handler: this.handleKeyUp.bind(this) },
            { type: 'contextmenu', handler: this.handleContextMenu.bind(this) }
        ];

        events.forEach(({ type, handler }) => {
            const wrappedHandler = (e) => this.wrapEventHandler(e, type, handler);
            document.addEventListener(type, wrappedHandler, true);
            this.eventListeners.push({ type, handler: wrappedHandler });
        });

        // 监听页面跳转
        if (this.settings.recordNavigation) {
            this.setupNavigationListener();
        }
    }

    // 包装事件处理器
    wrapEventHandler(event, eventType, handler) {
        if (!this.isRecording || this.isPaused) return;
        
        try {
            handler(event);
        } catch (error) {
            console.error(`处理事件 ${eventType} 失败:`, error);
        }
    }

    // 处理点击事件
    async handleClick(event) {
        if (!this.settings.recordClicks) return;
        if (event.target.tagName === 'SCRIPT' || event.target.tagName === 'STYLE') return;

        const elementInfo = this.getElementInfo(event.target);
        const details = {
            position: { x: event.clientX, y: event.clientY },
            button: event.button,
            ctrlKey: event.ctrlKey,
            altKey: event.altKey,
            shiftKey: event.shiftKey,
            metaKey: event.metaKey
        };

        const step = this.createStep('点击', `点击 ${elementInfo.description}`, {
            eventType: 'click',
            target: elementInfo,
            details
        });

        // 高亮元素
        if (this.settings.highlightElement) {
            this.highlightTargetElement(event.target);
        }

        // 自动截图
        if (this.settings.autoScreenshot) {
            await this.captureScreenshotForStep(step, event.target);
        }

        this.addStepToSession(step);
    }

    // 处理双击事件
    async handleDoubleClick(event) {
        if (!this.settings.recordClicks) return;

        const elementInfo = this.getElementInfo(event.target);
        const step = this.createStep('双击', `双击 ${elementInfo.description}`, {
            eventType: 'dblclick',
            target: elementInfo
        });

        this.addStepToSession(step);
    }

    // 处理变更事件
    async handleChange(event) {
        if (!this.settings.recordInputs) return;

        const element = event.target;
        const elementInfo = this.getElementInfo(element);
        const details = {
            value: element.value,
            previousValue: element.getAttribute('data-old-value'),
            type: element.type,
            checked: element.checked
        };

        element.setAttribute('data-old-value', element.value);

        const step = this.createStep('变更', `${elementInfo.description} 值变为: "${this.truncateText(element.value, 100)}"`, {
            eventType: 'change',
            target: elementInfo,
            details
        });

        // 自动截图
        if (this.settings.autoScreenshot) {
            await this.captureScreenshotForStep(step, element);
        }

        this.addStepToSession(step);
    }

    // 处理输入事件
    async handleInput(event) {
        if (!this.settings.recordInputs) return;

        const element = event.target;
        if (element.tagName === 'INPUT' && element.type === 'password') return; // 跳过密码输入

        const elementInfo = this.getElementInfo(element);
        const details = {
            value: element.value,
            previousValue: element.getAttribute('data-input-old-value'),
            type: element.type
        };

        element.setAttribute('data-input-old-value', element.value);

        const step = this.createStep('输入', `在 ${elementInfo.description} 中输入内容`, {
            eventType: 'input',
            target: elementInfo,
            details
        });

        this.addStepToSession(step);
    }

    // 处理表单提交
    async handleSubmit(event) {
        const elementInfo = this.getElementInfo(event.target);
        const step = this.createStep('提交', `提交表单 ${elementInfo.description}`, {
            eventType: 'submit',
            target: elementInfo
        });

        // 自动截图
        if (this.settings.autoScreenshot) {
            await this.captureScreenshotForStep(step, event.target);
        }

        this.addStepToSession(step);
    }

    // 处理焦点事件
    handleFocus(event) {
        const elementInfo = this.getElementInfo(event.target);
        const step = this.createStep('焦点', `聚焦到 ${elementInfo.description}`, {
            eventType: 'focus',
            target: elementInfo
        });

        this.addStepToSession(step);
    }

    // 处理失去焦点事件
    handleBlur(event) {
        const elementInfo = this.getElementInfo(event.target);
        const step = this.createStep('焦点', `离开 ${elementInfo.description}`, {
            eventType: 'blur',
            target: elementInfo
        });

        this.addStepToSession(step);
    }

    // 处理按键按下
    handleKeyDown(event) {
        // 跳过修饰键
        if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;

        const elementInfo = this.getElementInfo(event.target);
        const details = {
            key: event.key,
            code: event.code,
            ctrlKey: event.ctrlKey,
            altKey: event.altKey,
            shiftKey: event.shiftKey,
            metaKey: event.metaKey
        };

        const step = this.createStep('按键', `按下 ${event.key} 键`, {
            eventType: 'keydown',
            target: elementInfo,
            details
        });

        this.addStepToSession(step);
    }

    // 处理按键释放
    handleKeyUp(event) {
        // 特殊按键处理
        if (event.key === 'Enter') {
            const elementInfo = this.getElementInfo(event.target);
            const step = this.createStep('按键', `按下回车键`, {
                eventType: 'keyup',
                target: elementInfo
            });
            this.addStepToSession(step);
        }
    }

    // 处理右键菜单
    handleContextMenu(event) {
        const elementInfo = this.getElementInfo(event.target);
        const step = this.createStep('右键', `在 ${elementInfo.description} 上点击右键`, {
            eventType: 'contextmenu',
            target: elementInfo
        });

        this.addStepToSession(step);
    }

    // 设置导航监听器
    setupNavigationListener() {
        // 监听pushState和replaceState
        const originalPushState = history.pushState;
        const originalReplaceState = history.replaceState;

        history.pushState = function(...args) {
            originalPushState.apply(this, args);
            if (window.operationRecorder?.isRecording && !window.operationRecorder.isPaused) {
                window.operationRecorder.handleNavigation('pushState', args);
            }
        };

        history.replaceState = function(...args) {
            originalReplaceState.apply(this, args);
            if (window.operationRecorder?.isRecording && !window.operationRecorder.isPaused) {
                window.operationRecorder.handleNavigation('replaceState', args);
            }
        };

        // 监听hashchange
        window.addEventListener('hashchange', () => {
            if (this.isRecording && !this.isPaused) {
                this.handleNavigation('hashchange');
            }
        });

        // 监听popstate
        window.addEventListener('popstate', () => {
            if (this.isRecording && !this.isPaused) {
                this.handleNavigation('popstate');
            }
        });
    }

    // 处理导航
    async handleNavigation(type, args = null) {
        const step = this.createStep('导航', `页面导航: ${type}`, {
            eventType: type,
            url: window.location.href,
            details: args ? JSON.stringify(args) : null
        });

        // 导航时自动截图
        if (this.settings.autoScreenshot) {
            await this.captureScreenshotForStep(step);
        }

        this.addStepToSession(step);
    }

    // 创建步骤
    createStep(type, description, data = null) {
        return {
            id: Date.now() + Math.random().toString(36).slice(2, 11),
            timestamp: new Date(),
            type,
            description,
            data
        };
    }

    // 添加步骤到会话
    addStepToSession(step) {
        this.steps.push(step);
        this.currentSession.steps.push(step);

        // 限制步骤数量
        const maxSteps = this.settings.maxSteps || 1000;
        if (this.steps.length > maxSteps) {
            this.steps = this.steps.slice(-maxSteps);
            this.currentSession.steps = this.currentSession.steps.slice(-maxSteps);
        }

        // 发送步骤更新消息
        this.sendMessage('STEP_ADDED', {
            step,
            stepCount: this.steps.length
        });

        // 保存到存储
        this.saveToStorage();
    }

    // 添加步骤（公开方法）
    addStep(type, description, data = null) {
        const step = this.createStep(type, description, data);
        this.addStepToSession(step);
        return step;
    }

    // 手动截图
    async takeScreenshot() {
        if (!this.isRecording || this.isPaused) {
            return { success: false, error: '未在录制中' };
        }

        try {
            const screenshot = await this.captureScreenshot();
            const step = this.addStep('截图', '手动截图', {
                screenshot: screenshot
            });

            return { success: true, step };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    // 为步骤截图
    async captureScreenshotForStep(step, element = null) {
        try {
            // 添加延迟以确保元素状态更新
            await new Promise(resolve => 
                setTimeout(resolve, this.settings.screenshotDelay || 300)
            );

            const screenshot = await this.captureScreenshot(element);
            if (screenshot) {
                if (!step.data) step.data = {};
                step.data.screenshot = screenshot;
            }
        } catch (error) {
            console.error('截图失败:', error);
        }
    }

    // 截图
    async captureScreenshot(element = null) {
        try {
            let canvas;
            
            if (element && element.nodeType === Node.ELEMENT_NODE) {
                // 元素截图
                canvas = await html2canvas(element, {
                    backgroundColor: null,
                    scale: this.settings.imageQuality || 0.7,
                    logging: false,
                    useCORS: true,
                    allowTaint: true
                });
            } else {
                // 全屏截图
                canvas = await html2canvas(document.body, {
                    backgroundColor: '#ffffff',
                    scale: this.settings.imageQuality || 0.7,
                    logging: false,
                    useCORS: true,
                    allowTaint: true,
                    windowWidth: document.documentElement.scrollWidth,
                    windowHeight: document.documentElement.scrollHeight
                });
            }

            let dataUrl = canvas.toDataURL('image/png');
            
            // 压缩图片
            if (this.settings.compressImages && dataUrl.length > 100000) { // 大于100KB
                dataUrl = await this.compressImage(dataUrl);
            }

            return dataUrl;
        } catch (error) {
            console.error('截图失败:', error);
            return null;
        }
    }

    // 压缩图片
    async compressImage(dataUrl, quality = 0.7) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                
                // 计算压缩尺寸
                let width = img.width;
                let height = img.height;
                const maxDimension = 1920;
                
                if (width > maxDimension || height > maxDimension) {
                    if (width > height) {
                        height = Math.round((height * maxDimension) / width);
                        width = maxDimension;
                    } else {
                        width = Math.round((width * maxDimension) / height);
                        height = maxDimension;
                    }
                }
                
                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);
                
                const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
                resolve(compressedDataUrl);
            };
            img.onerror = () => resolve(dataUrl);
            img.src = dataUrl;
        });
    }

    // 高亮目标元素
    highlightTargetElement(element) {
        // 移除之前的高亮
        if (this.highlightElement) {
            this.highlightElement.remove();
            this.highlightElement = null;
        }

        if (!element || !element.getBoundingClientRect) return;

        const rect = element.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;

        const highlight = document.createElement('div');
        highlight.style.cssText = `
            position: fixed;
            left: ${rect.left + window.scrollX}px;
            top: ${rect.top + window.scrollY}px;
            width: ${rect.width}px;
            height: ${rect.height}px;
            border: 3px solid #ff0000;
            background-color: rgba(255, 0, 0, 0.1);
            pointer-events: none;
            z-index: 999999;
            box-shadow: 0 0 10px rgba(255, 0, 0, 0.5);
            transition: all 0.3s ease;
        `;

        document.body.appendChild(highlight);
        this.highlightElement = highlight;

        // 3秒后移除高亮
        setTimeout(() => {
            if (this.highlightElement === highlight) {
                highlight.style.opacity = '0';
                setTimeout(() => {
                    if (highlight.parentNode) {
                        highlight.parentNode.removeChild(highlight);
                    }
                    if (this.highlightElement === highlight) {
                        this.highlightElement = null;
                    }
                }, 300);
            }
        }, 3000);
    }

    // 获取元素信息
    getElementInfo(element) {
        if (!element || element.nodeType !== Node.ELEMENT_NODE) {
            return { tagName: 'UNKNOWN', description: '未知元素' };
        }

        const tagName = element.tagName.toLowerCase();
        const id = element.id ? `#${element.id}` : '';
        const classes = element.className ? 
            `.${element.className.trim().split(/\s+/).join('.')}` : '';
        
        let description = tagName;
        if (id) description += id;
        if (classes && classes.length < 50) description += classes;
        
        // 尝试获取更有意义的描述
        const text = this.getVisibleText(element);
        if (text && text.length < 100) {
            description += ` "${text}"`;
        }

        return {
            tagName: element.tagName,
            id: element.id,
            className: element.className,
            name: element.name,
            value: element.value,
            type: element.type,
            placeholder: element.placeholder,
            text: this.truncateText(text, 200),
            description: description,
            xpath: this.getXPath(element),
            selector: this.getCssSelector(element),
            position: this.getElementPosition(element)
        };
    }

    // 获取可见文本
    getVisibleText(element) {
        if (!element) return '';
        
        // 如果是表单元素，返回value
        if (element.value !== undefined) {
            return element.value;
        }
        
        // 如果是图片，返回alt
        if (element.tagName === 'IMG' && element.alt) {
            return element.alt;
        }
        
        // 如果是链接，返回文本或href
        if (element.tagName === 'A') {
            return element.textContent?.trim() || element.href;
        }
        
        // 尝试获取可见文本
        const text = element.textContent?.trim();
        if (text && text.length > 0) {
            return text;
        }
        
        return '';
    }

    // 获取元素位置
    getElementPosition(element) {
        if (!element || !element.getBoundingClientRect) return null;
        
        const rect = element.getBoundingClientRect();
        return {
            x: Math.round(rect.left + window.scrollX),
            y: Math.round(rect.top + window.scrollY),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
        };
    }

    // 获取XPath
    getXPath(element) {
        if (!element) return null;
        if (element.id) {
            const escapedId = String(element.id).replace(/"/g, '\\"');
            return `//*[@id="${escapedId}"]`;
        }

        const segments = [];
        while (element && element.nodeType === Node.ELEMENT_NODE) {
            let index = 0;
            let sibling = element.previousSibling;
            
            while (sibling) {
                if (sibling.nodeType === Node.ELEMENT_NODE && 
                    sibling.tagName === element.tagName) {
                    index++;
                }
                sibling = sibling.previousSibling;
            }
            
            const tagName = element.tagName.toLowerCase();
            const segment = index ? `${tagName}[${index + 1}]` : tagName;
            segments.unshift(segment);
            
            element = element.parentNode;
        }
        
        return segments.length ? `/${segments.join('/')}` : null;
    }

    // 获取CSS选择器
    getCssSelector(element) {
        if (!element) return null;
        if (element.id) return `#${element.id}`;
        
        const path = [];
        while (element && element.nodeType === Node.ELEMENT_NODE) {
            let selector = element.tagName.toLowerCase();
            
            if (element.className) {
                const classes = element.className.trim().split(/\s+/);
                if (classes.length > 0) {
                    selector += '.' + classes.join('.');
                }
            }
            
            // 添加属性选择器
            const attributes = ['name', 'type', 'placeholder', 'title', 'alt'];
            for (const attr of attributes) {
                if (element[attr]) {
                    const val = String(element[attr]).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
                    selector += `[${attr}="${val}"]`;
                    break;
                }
            }
            
            path.unshift(selector);
            element = element.parentNode;
        }
        
        return path.join(' > ');
    }

    // 截断文本
    truncateText(text, maxLength) {
        if (!text || text.length <= maxLength) return text;
        return text.slice(0, maxLength) + '...';
    }

    // 暂停录制
    pauseRecording() {
        if (!this.isRecording || this.isPaused) {
            return { success: false, error: '未在录制中或已暂停' };
        }

        this.isPaused = true;
        this.addStep('系统', '录制暂停');
        
        return { success: true };
    }

    // 继续录制
    resumeRecording() {
        if (!this.isRecording || !this.isPaused) {
            return { success: false, error: '未在录制中或未暂停' };
        }

        this.isPaused = false;
        this.addStep('系统', '录制继续');
        
        return { success: true };
    }

    // 停止录制
    stopRecording() {
        if (!this.isRecording) {
            return { success: false, error: '未在录制中' };
        }

        this.isRecording = false;
        this.isPaused = false;
        
        this.removeEventListeners();
        
        this.currentSession.endTime = new Date();
        this.currentSession.duration = this.currentSession.endTime - this.currentSession.startTime;
        this.currentSession.totalSteps = this.steps.length;
        
        this.addStep('系统', '录制结束');
        
        // 发送停止录制消息
        this.sendMessage('RECORDING_STOPPED', {
            session: this.currentSession
        });

        // 当前页面内直接显示 toast
        if (typeof window.showToast === 'function') {
            window.showToast('录制已停止', 'info');
        }

        return {
            success: true,
            session: this.currentSession
        };
    }

    // 移除事件监听器
    removeEventListeners() {
        this.eventListeners.forEach(({ type, handler }) => {
            document.removeEventListener(type, handler, true);
        });
        this.eventListeners = [];
        
        // 移除高亮
        if (this.highlightElement) {
            this.highlightElement.remove();
            this.highlightElement = null;
        }
    }

    // 添加备注
    addNote(note) {
        if (!this.isRecording || this.isPaused) {
            return { success: false, error: '未在录制中' };
        }

        if (!note || note.trim() === '') {
            return { success: false, error: '备注内容不能为空' };
        }

        const step = this.addStep('备注', note.trim());
        return { success: true, step };
    }

    // 清空录制
    clearRecording() {
        this.steps = [];
        if (this.currentSession) {
            this.currentSession.steps = [];
        }
        
        this.sendMessage('RECORDING_CLEARED');
        return { success: true };
    }

    // 获取录制状态
    getRecordingStatus() {
        return {
            isRecording: this.isRecording,
            isPaused: this.isPaused,
            startTime: this.currentSession?.startTime,
            stepCount: this.steps.length,
            session: this.currentSession
        };
    }

    // 更新设置
    updateSettings(settings) {
        this.settings = { ...this.settings, ...settings };
        return { success: true };
    }

    // 导出文档
    async exportDocument(format, options = {}) {
        if (!this.currentSession || this.currentSession.steps.length === 0) {
            return { success: false, error: '没有可导出的内容' };
        }

        try {
            const exporter = new DocumentExporter();
            const result = await exporter.export(
                this.currentSession, 
                format, 
                { ...this.settings, ...options }
            );

            return {
                success: true,
                ...result
            };
        } catch (error) {
            console.error('导出失败:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    // 发送消息
    sendMessage(type, data = {}) {
        try {
            chrome.runtime.sendMessage({
                type,
                ...data,
                timestamp: new Date()
            });
        } catch (error) {
            console.error('发送消息失败:', error);
        }
    }

    // 保存到存储
    async saveToStorage() {
        try {
            // 只保存最近的步骤以避免存储过大
            const dataToSave = {
                steps: this.steps.slice(-100),
                currentSession: this.currentSession
            };

            await chrome.storage.local.set({ 
                recorderData: dataToSave,
                lastSaveTime: new Date().toISOString()
            });
        } catch (error) {
            console.error('保存到存储失败:', error);
        }
    }
}

// 初始化全局实例
window.operationRecorder = new OperationRecorder();

// 导出API
window.OperationRecorderAPI = {
    startRecording: (sessionName) => window.operationRecorder.startRecording(sessionName),
    stopRecording: () => window.operationRecorder.stopRecording(),
    pauseRecording: () => window.operationRecorder.pauseRecording(),
    resumeRecording: () => window.operationRecorder.resumeRecording(),
    takeScreenshot: () => window.operationRecorder.takeScreenshot(),
    addNote: (note) => window.operationRecorder.addNote(note),
    clearRecording: () => window.operationRecorder.clearRecording(),
    getStatus: () => window.operationRecorder.getRecordingStatus(),
    exportDocument: (format, options) => window.operationRecorder.exportDocument(format, options)
};