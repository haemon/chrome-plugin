// 内容脚本 - 在页面上下文中运行
console.log('操作记录器内容脚本已加载');

// 监听来自popup或background的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('收到消息:', message.type);
    
    // 确保recorder已加载
    if (!window.operationRecorder) {
        console.log('操作记录器未初始化');
        sendResponse({ success: false, error: '操作记录器未初始化' });
        return true;
    }

    const recorder = window.operationRecorder;

    switch (message.type) {
        case 'START_RECORDING':
            recorder.startRecording(message.sessionName)
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        case 'STOP_RECORDING':
            recorder.stopRecording()
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        case 'PAUSE_RECORDING':
            recorder.pauseRecording()
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        case 'RESUME_RECORDING':
            recorder.resumeRecording()
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        case 'TAKE_SCREENSHOT':
            recorder.takeScreenshot()
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        case 'ADD_NOTE':
            recorder.addNote(message.note)
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        case 'CLEAR_RECORDING':
            recorder.clearRecording()
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        case 'GET_RECORDING_STATUS':
            sendResponse(recorder.getRecordingStatus());
            break;

        case 'UPDATE_SETTINGS':
            recorder.updateSettings(message.settings)
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        case 'EXPORT_DOCUMENT':
            recorder.exportDocument(message.format, message.options)
                .then(response => sendResponse(response))
                .catch(error => sendResponse({ success: false, error: error.message }));
            break;

        default:
            sendResponse({ success: false, error: '未知的消息类型' });
    }

    return true; // 保持消息通道开放
});

// 监听页面加载完成
document.addEventListener('DOMContentLoaded', () => {
    console.log('页面加载完成，操作记录器准备就绪');
    
    // 初始化快捷键（如果设置允许）
    setTimeout(() => {
        initializeHotkeys();
    }, 1000);
});

// 初始化快捷键
function initializeHotkeys() {
    document.addEventListener('keydown', (event) => {
        // 检查是否是热键组合
        if (event.ctrlKey && event.shiftKey) {
            switch (event.key.toLowerCase()) {
                case 's':
                    event.preventDefault();
                    toggleRecording();
                    break;
                case 'p':
                    event.preventDefault();
                    togglePause();
                    break;
                case 'c':
                    event.preventDefault();
                    takeScreenshot();
                    break;
            }
        }
    });
}

// 切换录制状态
async function toggleRecording() {
    if (!window.operationRecorder) return;
    
    const recorder = window.operationRecorder;
    if (recorder.isRecording) {
        await recorder.stopRecording();
    } else {
        await recorder.startRecording();
    }
}

// 切换暂停状态
async function togglePause() {
    if (!window.operationRecorder) return;
    
    const recorder = window.operationRecorder;
    if (!recorder.isRecording) return;
    
    if (recorder.isPaused) {
        await recorder.resumeRecording();
    } else {
        await recorder.pauseRecording();
    }
}

// 手动截图
async function takeScreenshot() {
    if (!window.operationRecorder) return;
    
    const recorder = window.operationRecorder;
    if (!recorder.isRecording) return;
    
    await recorder.takeScreenshot();
}

// 向用户显示提示
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.textContent = message;
    toast.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 12px 24px;
        background: ${type === 'success' ? '#27ae60' : type === 'error' ? '#e74c3c' : '#3498db'};
        color: white;
        border-radius: 6px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 999999;
        animation: slideIn 0.3s ease-out;
        font-family: -apple-system, BlinkMacSystemFont, sans-serif;
        font-size: 14px;
    `;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slideOut 0.3s ease-out';
        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 300);
    }, 3000);
}

// 添加CSS动画
if (!document.getElementById('toast-animations')) {
    const style = document.createElement('style');
    style.id = 'toast-animations';
    style.textContent = `
        @keyframes slideIn {
            from {
                transform: translateX(100%);
                opacity: 0;
            }
            to {
                transform: translateX(0);
                opacity: 1;
            }
        }
        @keyframes slideOut {
            from {
                transform: translateX(0);
                opacity: 1;
            }
            to {
                transform: translateX(100%);
                opacity: 0;
            }
        }
    `;
    document.head.appendChild(style);
}

// 监听录制事件并显示提示
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'RECORDING_STARTED') {
        showToast('录制已开始', 'success');
    } else if (message.type === 'RECORDING_STOPPED') {
        showToast('录制已停止', 'info');
    } else if (message.type === 'STEP_ADDED') {
        // 可选：显示步骤添加提示
    }
});