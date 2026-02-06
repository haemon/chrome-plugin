// 弹出窗口主逻辑

/** 转义 HTML 防止 XSS（用于历史列表等动态内容） */
function escapeHtml(str) {
    if (str == null) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

class PopupController {
    constructor() {
        this.isRecording = false;
        this.isPaused = false;
        this.currentTabId = null;
        this.timer = null;
        this.startTime = null;
        
        this.init();
    }

    async init() {
        await this.getCurrentTab();
        await this.loadSettings();
        await this.checkRecordingStatus();
        this.initEventListeners();
        this.initTimer();
        this.loadHistory();
    }

    // 获取当前标签页
    async getCurrentTab() {
        try {
            const [tab] = await chrome.tabs.query({ 
                active: true, 
                currentWindow: true 
            });
            this.currentTabId = tab ? tab.id : null;
        } catch (error) {
            console.error('获取标签页失败:', error);
            this.currentTabId = null;
        }
    }

    // 加载设置
    async loadSettings() {
        try {
            const settings = await chrome.storage.local.get(['recorderSettings']);
            const defaultSettings = {
                autoScreenshot: true,
                recordClicks: true,
                recordInputs: true,
                recordNavigation: true,
                recordErrors: true,
                highlightElement: true,
                imageQuality: '0.7',
                maxSteps: 1000,
                maxSessions: 50,
                screenshotDelay: 300,
                storageQuota: 100,
                autoSave: true,
                enableHotkeys: true
            };

            this.settings = { ...defaultSettings, ...settings.recorderSettings };

            // 更新UI
            document.getElementById('autoScreenshot').checked = this.settings.autoScreenshot;
            document.getElementById('recordClicks').checked = this.settings.recordClicks;
            document.getElementById('recordInputs').checked = this.settings.recordInputs;
            document.getElementById('recordNavigation').checked = this.settings.recordNavigation;
            document.getElementById('recordErrors').checked = this.settings.recordErrors;
            document.getElementById('highlightElement').checked = this.settings.highlightElement;
            document.getElementById('imageQuality').value = this.settings.imageQuality;
            document.getElementById('maxSteps').value = this.settings.maxSteps;
            document.getElementById('maxSessions').value = this.settings.maxSessions;
            document.getElementById('screenshotDelay').value = this.settings.screenshotDelay;
            document.getElementById('storageQuota').value = this.settings.storageQuota;
            document.getElementById('autoSave').checked = this.settings.autoSave;
            document.getElementById('enableHotkeys').checked = this.settings.enableHotkeys;
        } catch (error) {
            console.error('加载设置失败:', error);
        }
    }

    // 检查录制状态
    async checkRecordingStatus() {
        if (!this.currentTabId) return;

        try {
            const response = await chrome.tabs.sendMessage(this.currentTabId, {
                type: 'GET_RECORDING_STATUS'
            });

            if (response) {
                this.isRecording = response.isRecording;
                this.isPaused = response.isPaused;
                this.startTime = new Date(response.startTime);
                this.updateUI();
                this.updateStepCount(response.stepCount || 0);
            }
        } catch (error) {
            // 可能是content script未加载
            console.log('无法获取录制状态，可能未开始录制');
        }
    }

    // 初始化事件监听器
    initEventListeners() {
        // 录制控制
        document.getElementById('startBtn').addEventListener('click', () => this.startRecording());
        document.getElementById('pauseBtn').addEventListener('click', () => this.togglePause());
        document.getElementById('stopBtn').addEventListener('click', () => this.stopRecording());
        document.getElementById('screenshotBtn').addEventListener('click', () => this.takeScreenshot());
        document.getElementById('noteBtn').addEventListener('click', () => this.showNoteDialog());
        document.getElementById('clearBtn').addEventListener('click', () => this.clearRecording());

        // 导出按钮
        document.getElementById('exportWord').addEventListener('click', () => this.exportDocument('word'));
        document.getElementById('exportPDF').addEventListener('click', () => this.exportDocument('pdf'));
        document.getElementById('exportMarkdown').addEventListener('click', () => this.exportDocument('markdown'));
        document.getElementById('exportHTML').addEventListener('click', () => this.exportDocument('html'));

        // 设置
        const settingCheckboxes = [
            'autoScreenshot', 'recordClicks', 'recordInputs',
            'recordNavigation', 'recordErrors', 'highlightElement'
        ];
        settingCheckboxes.forEach(id => {
            document.getElementById(id).addEventListener('change', (e) => 
                this.saveSetting(id, e.target.checked));
        });
        document.getElementById('imageQuality').addEventListener('change', (e) => 
            this.saveSetting('imageQuality', e.target.value));

        // 导出选项
        document.getElementById('includeScreenshots').addEventListener('change', (e) => 
            this.saveSetting('includeScreenshots', e.target.checked));
        document.getElementById('includeMetadata').addEventListener('change', (e) => 
            this.saveSetting('includeMetadata', e.target.checked));
        document.getElementById('compressImages').addEventListener('change', (e) => 
            this.saveSetting('compressImages', e.target.checked));

        // 历史记录
        document.getElementById('refreshHistory').addEventListener('click', () => this.loadHistory());

        // 页脚按钮
        document.getElementById('helpBtn').addEventListener('click', () => this.showHelp());
        document.getElementById('settingsBtn').addEventListener('click', () => this.showSettingsDialog());
        document.getElementById('aboutBtn').addEventListener('click', () => this.showAboutDialog());

        // 对话框按钮
        document.getElementById('noteCancel').addEventListener('click', () => this.hideNoteDialog());
        document.getElementById('noteSave').addEventListener('click', () => this.saveNote());
        document.getElementById('settingsCancel').addEventListener('click', () => this.hideSettingsDialog());
        document.getElementById('settingsSave').addEventListener('click', () => this.saveSettings());
        document.getElementById('settingsReset').addEventListener('click', () => this.resetSettings());
        document.getElementById('aboutClose').addEventListener('click', () => this.hideAboutDialog());

        // 监听content script的消息
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
            if (message.type === 'STEP_ADDED') {
                this.updateStepCount(message.stepCount);
            } else if (message.type === 'RECORDING_STARTED') {
                this.isRecording = true;
                this.isPaused = false;
                this.startTime = message.startTime != null ? new Date(message.startTime) : new Date();
                this.updateUI();
            } else if (message.type === 'RECORDING_STOPPED') {
                this.isRecording = false;
                this.isPaused = false;
                this.updateUI();
                this.loadHistory();
            }
        });
    }

    // 初始化计时器
    initTimer() {
        if (this.timer) clearInterval(this.timer);
        this.timer = setInterval(() => this.updateTimer(), 1000);
    }

    // 开始录制
    async startRecording() {
        if (!this.currentTabId) {
            alert('无法获取当前标签页');
            return;
        }

        try {
            // 注入内容脚本（exporter.js 需在 recorder.js 之前，因 recorder 依赖 DocumentExporter）
            await chrome.scripting.executeScript({
                target: { tabId: this.currentTabId },
                files: ['exporter.js', 'recorder.js']
            });

            const sessionName = prompt('请输入会话名称（可选）:', 
                `录制_${new Date().toLocaleDateString()}_${new Date().toLocaleTimeString()}`);

            const response = await chrome.tabs.sendMessage(this.currentTabId, {
                type: 'START_RECORDING',
                sessionName: sessionName || undefined,
                settings: this.settings
            });

            if (response.success) {
                this.isRecording = true;
                this.isPaused = false;
                this.startTime = new Date();
                this.updateUI();
                this.updateSessionInfo(response.session?.name);
                this.showNotification('录制已开始', 'success');
            }
        } catch (error) {
            console.error('开始录制失败:', error);
            this.showNotification('开始录制失败，请刷新页面后重试', 'error');
        }
    }

    // 切换暂停/继续
    async togglePause() {
        if (!this.currentTabId) return;

        try {
            const response = await chrome.tabs.sendMessage(this.currentTabId, {
                type: this.isPaused ? 'RESUME_RECORDING' : 'PAUSE_RECORDING'
            });

            if (response.success) {
                this.isPaused = !this.isPaused;
                this.updateUI();
                this.showNotification(this.isPaused ? '录制已暂停' : '录制已继续', 'info');
            }
        } catch (error) {
            console.error('切换录制状态失败:', error);
        }
    }

    // 停止录制
    async stopRecording() {
        if (!this.currentTabId) return;

        try {
            const response = await chrome.tabs.sendMessage(this.currentTabId, {
                type: 'STOP_RECORDING'
            });

            if (response.success) {
                this.isRecording = false;
                this.isPaused = false;
                this.updateUI();
                this.showNotification('录制已停止', 'info');
                
                // 保存会话
                if (this.settings.autoSave) {
                    await this.saveSession(response.session);
                }
            }
        } catch (error) {
            console.error('停止录制失败:', error);
        }
    }

    // 手动截图
    async takeScreenshot() {
        if (!this.currentTabId) return;

        try {
            const response = await chrome.tabs.sendMessage(this.currentTabId, {
                type: 'TAKE_SCREENSHOT'
            });

            if (response.success) {
                this.showNotification('截图已保存', 'success');
            }
        } catch (error) {
            console.error('截图失败:', error);
        }
    }

    // 显示备注对话框
    showNoteDialog() {
        document.getElementById('noteDialog').style.display = 'flex';
        document.getElementById('noteText').focus();
    }

    // 隐藏备注对话框
    hideNoteDialog() {
        document.getElementById('noteDialog').style.display = 'none';
        document.getElementById('noteText').value = '';
    }

    // 保存备注
    async saveNote() {
        const noteText = document.getElementById('noteText').value.trim();
        if (!noteText) {
            alert('请输入备注内容');
            return;
        }

        if (this.currentTabId) {
            try {
                const response = await chrome.tabs.sendMessage(this.currentTabId, {
                    type: 'ADD_NOTE',
                    note: noteText
                });

                if (response.success) {
                    this.showNotification('备注已添加', 'success');
                    this.hideNoteDialog();
                }
            } catch (error) {
                console.error('添加备注失败:', error);
            }
        }
    }

    // 清空录制
    async clearRecording() {
        if (!confirm('确定要清空当前录制内容吗？')) return;

        if (this.currentTabId) {
            try {
                const response = await chrome.tabs.sendMessage(this.currentTabId, {
                    type: 'CLEAR_RECORDING'
                });

                if (response.success) {
                    this.updateStepCount(0);
                    this.showNotification('录制内容已清空', 'info');
                }
            } catch (error) {
                console.error('清空录制失败:', error);
            }
        }
    }

    // 导出文档
    async exportDocument(format) {
        if (!this.currentTabId) return;

        const includeScreenshots = document.getElementById('includeScreenshots').checked;
        const includeMetadata = document.getElementById('includeMetadata').checked;
        const compressImages = document.getElementById('compressImages').checked;

        try {
            // 显示导出进度
            this.showNotification('正在生成文档...', 'info');

            const response = await chrome.tabs.sendMessage(this.currentTabId, {
                type: 'EXPORT_DOCUMENT',
                format,
                options: {
                    includeScreenshots,
                    includeMetadata,
                    compressImages
                }
            });

            if (response.success) {
                // 下载文件
                const blob = new Blob([response.content], { type: response.mimeType });
                const url = URL.createObjectURL(blob);
                
                chrome.downloads.download({
                    url: url,
                    filename: response.filename,
                    saveAs: true
                }, (downloadId) => {
                    if (chrome.runtime.lastError) {
                        console.error('下载失败:', chrome.runtime.lastError);
                        this.showNotification('导出失败，请重试', 'error');
                    } else {
                        this.showNotification('文档导出成功', 'success');
                    }
                    URL.revokeObjectURL(url);
                });
            } else {
                this.showNotification('导出失败：' + response.error, 'error');
            }
        } catch (error) {
            console.error('导出失败:', error);
            this.showNotification('导出失败，请重试', 'error');
        }
    }

    // 加载历史记录
    async loadHistory() {
        try {
            const result = await chrome.storage.local.get(['recorderSessions']);
            const sessions = result.recorderSessions || [];
            const historyList = document.getElementById('historyList');

            if (sessions.length === 0) {
                historyList.innerHTML = '<div class="empty-history">暂无历史记录</div>';
                return;
            }

            // 按时间倒序排列
            sessions.sort((a, b) => new Date(b.startTime) - new Date(a.startTime));

            historyList.innerHTML = sessions.slice(0, 10).map((session, index) => `
                <div class="history-item" data-session-id="${escapeHtml(session.id)}">
                    <div class="session-title">
                        <span>${escapeHtml(session.name)}</span>
                        <span class="session-steps">${session.steps?.length || 0}步</span>
                    </div>
                    <div class="session-meta">
                        <span>${new Date(session.startTime).toLocaleDateString()}</span>
                        <span>${new Date(session.startTime).toLocaleTimeString()}</span>
                    </div>
                </div>
            `).join('');

            // 添加点击事件
            document.querySelectorAll('.history-item').forEach(item => {
                item.addEventListener('click', (e) => this.loadSession(e.currentTarget.dataset.sessionId));
            });
        } catch (error) {
            console.error('加载历史记录失败:', error);
        }
    }

    // 加载历史会话（暂不支持恢复录制，仅支持查看列表与导出）
    async loadSession(sessionId) {
        this.showNotification('暂不支持加载历史会话，仅支持查看列表。您可导出为文档后查看。', 'info');
    }

    // 显示帮助
    showHelp() {
        alert(`
操作记录器使用说明：

1. 开始录制：点击"开始录制"按钮
2. 暂停/继续：录制过程中可暂停和继续
3. 手动截图：点击"截图"按钮
4. 添加备注：点击"备注"按钮添加文字说明
5. 导出文档：录制完成后选择导出格式

快捷键：
Ctrl+Shift+S: 开始/停止录制
Ctrl+Shift+P: 暂停/继续
Ctrl+Shift+C: 手动截图
        `);
    }

    // 显示设置对话框
    showSettingsDialog() {
        document.getElementById('settingsDialog').style.display = 'flex';
    }

    // 隐藏设置对话框
    hideSettingsDialog() {
        document.getElementById('settingsDialog').style.display = 'none';
    }

    // 显示关于对话框
    showAboutDialog() {
        document.getElementById('aboutDialog').style.display = 'flex';
    }

    // 隐藏关于对话框
    hideAboutDialog() {
        document.getElementById('aboutDialog').style.display = 'none';
    }

    // 保存设置
    async saveSettings() {
        const settings = {
            maxSteps: parseInt(document.getElementById('maxSteps').value) || 1000,
            maxSessions: parseInt(document.getElementById('maxSessions').value) || 50,
            screenshotDelay: parseInt(document.getElementById('screenshotDelay').value) || 300,
            storageQuota: parseInt(document.getElementById('storageQuota').value) || 100,
            autoSave: document.getElementById('autoSave').checked,
            enableHotkeys: document.getElementById('enableHotkeys').checked
        };

        this.settings = { ...this.settings, ...settings };
        await this.saveSettingObj(this.settings);
        this.hideSettingsDialog();
        this.showNotification('设置已保存', 'success');
    }

    // 重置设置
    async resetSettings() {
        if (confirm('确定要重置所有设置为默认值吗？')) {
            await chrome.storage.local.remove(['recorderSettings']);
            await this.loadSettings();
            this.showNotification('设置已重置', 'success');
        }
    }

    // 保存单个设置
    async saveSetting(key, value) {
        this.settings[key] = value;
        await this.saveSettingObj(this.settings);
    }

    // 保存设置对象
    async saveSettingObj(settings) {
        try {
            await chrome.storage.local.set({ recorderSettings: settings });
            
            // 同步到content script
            if (this.currentTabId && this.isRecording) {
                await chrome.tabs.sendMessage(this.currentTabId, {
                    type: 'UPDATE_SETTINGS',
                    settings: settings
                });
            }
        } catch (error) {
            console.error('保存设置失败:', error);
        }
    }

    // 更新UI状态
    updateUI() {
        const statusIndicator = document.getElementById('statusIndicator');
        const statusText = document.getElementById('statusText');
        const startBtn = document.getElementById('startBtn');
        const pauseBtn = document.getElementById('pauseBtn');
        const stopBtn = document.getElementById('stopBtn');

        if (this.isRecording) {
            if (this.isPaused) {
                statusIndicator.className = 'status-indicator status-paused';
                statusText.textContent = '录制已暂停';
                pauseBtn.querySelector('.btn-icon').textContent = '▶';
                pauseBtn.querySelector('.btn-text').textContent = '继续';
            } else {
                statusIndicator.className = 'status-indicator status-recording';
                statusText.textContent = '录制中...';
                pauseBtn.querySelector('.btn-icon').textContent = '⏸';
                pauseBtn.querySelector('.btn-text').textContent = '暂停';
            }
            startBtn.disabled = true;
            pauseBtn.disabled = false;
            stopBtn.disabled = false;
        } else {
            statusIndicator.className = 'status-indicator status-ready';
            statusText.textContent = '准备就绪';
            startBtn.disabled = false;
            pauseBtn.disabled = true;
            stopBtn.disabled = true;
        }
    }

    // 更新步骤计数
    updateStepCount(count) {
        document.getElementById('stepCount').textContent = `${count} 步`;
    }

    // 更新会话信息
    updateSessionInfo(name) {
        document.getElementById('sessionName').textContent = name || '未命名会话';
        document.getElementById('sessionTime').textContent = 
            this.startTime ? this.startTime.toLocaleTimeString() : '--:--:--';
    }

    // 更新计时器
    updateTimer() {
        if (this.startTime && this.isRecording && !this.isPaused) {
            const now = new Date();
            const duration = Math.floor((now - this.startTime) / 1000);
            
            const hours = Math.floor(duration / 3600);
            const minutes = Math.floor((duration % 3600) / 60);
            const seconds = duration % 60;
            
            const timeStr = [
                hours.toString().padStart(2, '0'),
                minutes.toString().padStart(2, '0'),
                seconds.toString().padStart(2, '0')
            ].join(':');
            
            document.getElementById('sessionDuration').textContent = timeStr;
        }
    }

    // 保存会话
    async saveSession(session) {
        try {
            const result = await chrome.storage.local.get(['recorderSessions']);
            const sessions = result.recorderSessions || [];
            
            // 添加到历史记录
            sessions.push(session);
            
            // 限制历史记录数量
            const maxSessions = this.settings.maxSessions || 50;
            const trimmedSessions = sessions.slice(-maxSessions);
            
            await chrome.storage.local.set({ recorderSessions: trimmedSessions });
            
            // 更新UI
            this.loadHistory();
        } catch (error) {
            console.error('保存会话失败:', error);
        }
    }

    // 显示通知
    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 12px 20px;
            background: ${type === 'success' ? '#27ae60' : type === 'error' ? '#e74c3c' : '#3498db'};
            color: white;
            border-radius: 6px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            z-index: 10000;
            animation: slideIn 0.3s ease-out;
        `;

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease-out';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.parentNode.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }

    // 添加通知样式
    addNotificationStyles() {
        if (!document.getElementById('notification-styles')) {
            const style = document.createElement('style');
            style.id = 'notification-styles';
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
    }
}

// 初始化弹出窗口
document.addEventListener('DOMContentLoaded', () => {
    const popupController = new PopupController();
    
    // 添加通知样式
    popupController.addNotificationStyles();
    
    // 保存实例到全局以便调试
    window.popupController = popupController;
});