// 后台服务工作者
console.log('操作记录器后台服务启动');

// 监听扩展安装或更新
chrome.runtime.onInstalled.addListener((details) => {
    console.log('扩展安装/更新:', details.reason);
    
    if (details.reason === 'install') {
        // 首次安装
        initializeStorage();
        showWelcomePage();
    } else if (details.reason === 'update') {
        // 更新
        console.log('扩展已更新到新版本');
    }
});

// 初始化存储
async function initializeStorage() {
    const defaultSettings = {
        autoScreenshot: true,
        recordClicks: true,
        recordInputs: true,
        recordNavigation: true,
        recordErrors: true,
        highlightElement: true,
        imageQuality: 0.7,
        maxSteps: 1000,
        maxSessions: 50,
        screenshotDelay: 300,
        storageQuota: 100,
        autoSave: true,
        enableHotkeys: true,
        includeScreenshots: true,
        includeMetadata: true,
        compressImages: true
    };

    await chrome.storage.local.set({
        recorderSettings: defaultSettings,
        recorderSessions: [],
        lastInitialized: new Date().toISOString()
    });

    console.log('存储初始化完成');
}

// 显示欢迎页面
function showWelcomePage() {
    chrome.tabs.create({
        url: chrome.runtime.getURL('welcome.html')
    });
}

// 监听来自content script的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('后台收到消息:', message.type, '来自:', sender.tab?.id);
    
    // 处理不同类型的消息
    switch (message.type) {
        case 'RECORDING_STARTED':
            handleRecordingStarted(message, sender);
            break;
            
        case 'RECORDING_STOPPED':
            handleRecordingStopped(message, sender);
            break;
            
        case 'STEP_ADDED':
            handleStepAdded(message, sender);
            break;
            
        case 'EXPORT_REQUEST':
            handleExportRequest(message, sender, sendResponse);
            return true; // 异步响应
            
        default:
            console.log('未处理的消息类型:', message.type);
    }
});

// 处理录制开始
function handleRecordingStarted(message, sender) {
    console.log('录制开始:', message.sessionName);
    
    // 更新扩展图标状态（消息可能来自非 tab 环境，需判空）
    updateIconState('recording', sender.tab?.id ?? null);
    
    // 发送通知
    sendNotification('录制已开始', `正在录制: ${message.sessionName}`);
}

// 处理录制停止
function handleRecordingStopped(message, sender) {
    console.log('录制停止:', message.session?.name);
    
    // 更新扩展图标状态（消息可能来自非 tab 环境，需判空）
    updateIconState('default', sender.tab?.id ?? null);
    
    // 发送通知
    sendNotification('录制已停止', `已完成录制: ${message.session?.name}`);
    
    // 保存会话
    if (message.session) {
        saveSession(message.session);
    }
}

// 处理步骤添加
function handleStepAdded(message, sender) {
    // 可以在这里添加步骤计数或其他处理
    // console.log('步骤添加:', message.step.type);
}

// 处理导出请求
async function handleExportRequest(message, sender, sendResponse) {
    console.log('导出请求:', message.format);
    
    try {
        // 这里可以添加额外的导出逻辑
        // 比如：文件处理、压缩等
        
        sendResponse({
            success: true,
            message: '导出请求已处理'
        });
    } catch (error) {
        console.error('导出处理失败:', error);
        sendResponse({
            success: false,
            error: error.message
        });
    }
}

// 更新扩展图标状态
function updateIconState(state, tabId = null) {
    const iconSizes = [16, 48, 128];
    const icons = {};
    
    iconSizes.forEach(size => {
        if (state === 'recording') {
            icons[size] = `icons/icon${size}_recording.png`;
        } else {
            icons[size] = `icons/icon${size}.png`;
        }
    });
    
    if (tabId) {
        chrome.action.setIcon({
            tabId: tabId,
            path: icons
        });
    } else {
        chrome.action.setIcon({ path: icons });
    }
    
    // 更新徽章
    if (state === 'recording') {
        chrome.action.setBadgeText({
            tabId: tabId,
            text: '●'
        });
        chrome.action.setBadgeBackgroundColor({
            tabId: tabId,
            color: '#FF0000'
        });
    } else {
        chrome.action.setBadgeText({
            tabId: tabId,
            text: ''
        });
    }
}

// 发送通知
function sendNotification(title, message) {
    chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: title,
        message: message,
        priority: 1
    });
}

// 保存会话到历史记录
async function saveSession(session) {
    try {
        const result = await chrome.storage.local.get(['recorderSessions', 'recorderSettings']);
        const sessions = result.recorderSessions || [];
        const settings = result.recorderSettings || {};
        
        // 添加到历史记录
        sessions.push(session);
        
        // 限制历史记录数量
        const maxSessions = settings.maxSessions || 50;
        const trimmedSessions = sessions.slice(-maxSessions);
        
        await chrome.storage.local.set({ recorderSessions: trimmedSessions });
        
        console.log('会话已保存到历史记录:', session.name);
    } catch (error) {
        console.error('保存会话失败:', error);
    }
}

// 清理旧数据
async function cleanupOldData() {
    try {
        const result = await chrome.storage.local.get(['recorderSessions', 'recorderSettings']);
        const sessions = result.recorderSessions || [];
        const settings = result.recorderSettings || {};
        
        const maxSessions = settings.maxSessions || 50;
        if (sessions.length > maxSessions) {
            const trimmedSessions = sessions.slice(-maxSessions);
            await chrome.storage.local.set({ recorderSessions: trimmedSessions });
            console.log('清理旧数据完成，保留', trimmedSessions.length, '个会话');
        }
    } catch (error) {
        console.error('清理数据失败:', error);
    }
}

// 定期清理（保存 timer id，SW 重建时自动释放，无需 clearInterval）
const cleanupTimerId = setInterval(cleanupOldData, 24 * 60 * 60 * 1000); // 每天清理一次

// 监听标签页更新
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete') {
        // 页面加载完成，可以在这里注入内容脚本
        console.log('页面加载完成:', tab.url);
    }
});

// 监听快捷键命令（需在 manifest 的 commands 中声明后才可用）
if (typeof chrome !== 'undefined' && chrome.commands && chrome.commands.onCommand) {
    chrome.commands.onCommand.addListener((command) => {
        console.log('快捷键命令:', command);
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs.length === 0) return;
            const tab = tabs[0];
            switch (command) {
                case 'start-stop-recording':
                    chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_RECORDING' });
                    break;
                case 'toggle-pause':
                    chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_PAUSE' });
                    break;
                case 'take-screenshot':
                    chrome.tabs.sendMessage(tab.id, { type: 'TAKE_SCREENSHOT' });
                    break;
            }
        });
    });
}

// 监听存储变化
chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local') {
        console.log('存储变化:', Object.keys(changes));
    }
});

// 错误处理（Service Worker 环境无 process，使用 self）
self.onunhandledrejection = (event) => {
    console.error('未处理的Promise拒绝:', event.reason);
};
self.onerror = (message, source, lineno, colno, error) => {
    console.error('未捕获的异常:', error || message);
};

console.log('操作记录器后台服务已就绪');