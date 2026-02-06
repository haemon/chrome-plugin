// 文档导出器
class DocumentExporter {
    constructor() {
        this.formats = {
            markdown: this.exportMarkdown.bind(this),
            pdf: this.exportPDF.bind(this),
            word: this.exportWord.bind(this),
            html: this.exportHTML.bind(this)
        };
    }

    // 导出文档
    async export(session, format, options = {}) {
        if (!this.formats[format]) {
            throw new Error(`不支持格式: ${format}`);
        }

        try {
            return await this.formats[format](session, options);
        } catch (error) {
            console.error(`导出${format}失败:`, error);
            throw error;
        }
    }

    // 导出Markdown
    async exportMarkdown(session, options) {
        let content = `# ${session.name}\n\n`;
        
        // 元数据
        if (options.includeMetadata !== false) {
            content += this.generateMetadataMarkdown(session);
        }
        
        content += `---\n\n`;

        // 步骤
        session.steps.forEach((step, index) => {
            content += this.generateStepMarkdown(step, index + 1, options);
            content += `---\n\n`;
        });

        return {
            content: content,
            filename: `${this.sanitizeFilename(session.name)}.md`,
            mimeType: 'text/markdown'
        };
    }

    // 生成Markdown元数据
    generateMetadataMarkdown(session) {
        let metadata = '';
        
        metadata += `**录制时间:** ${new Date(session.startTime).toLocaleString()}\n`;
        if (session.endTime) {
            metadata += `**结束时间:** ${new Date(session.endTime).toLocaleString()}\n`;
            const duration = Math.round(session.duration / 1000);
            metadata += `**持续时间:** ${this.formatDuration(duration)}\n`;
        }
        metadata += `**总步骤数:** ${session.totalSteps || session.steps.length}\n`;
        metadata += `**页面URL:** ${session.url}\n`;
        metadata += `**页面标题:** ${session.title}\n\n`;
        
        return metadata;
    }

    // 生成步骤Markdown
    generateStepMarkdown(step, stepNumber, options) {
        let stepContent = `## 步骤 ${stepNumber}: ${step.type}\n\n`;
        
        stepContent += `**时间:** ${step.timestamp.toLocaleTimeString()}\n\n`;
        stepContent += `**描述:** ${step.description}\n\n`;

        // 元素信息
        if (step.data?.target) {
            stepContent += this.generateTargetMarkdown(step.data.target);
        }

        // 事件详情
        if (step.data?.details) {
            stepContent += `**详情:**\n\`\`\`json\n${JSON.stringify(step.data.details, null, 2)}\n\`\`\`\n\n`;
        }

        // 截图
        if (options.includeScreenshots !== false && step.data?.screenshot) {
            stepContent += this.generateScreenshotMarkdown(step.data.screenshot, stepNumber);
        }

        return stepContent;
    }

    // 生成目标元素Markdown
    generateTargetMarkdown(target) {
        let targetInfo = `**元素信息:**\n`;
        targetInfo += `- 标签: \`${target.tagName}\`\n`;
        if (target.id) targetInfo += `- ID: \`${target.id}\`\n`;
        if (target.className) targetInfo += `- 类名: \`${target.className}\`\n`;
        if (target.name) targetInfo += `- 名称: \`${target.name}\`\n`;
        if (target.type) targetInfo += `- 类型: \`${target.type}\`\n`;
        if (target.value) targetInfo += `- 值: \`${target.value}\`\n`;
        if (target.text) targetInfo += `- 文本: ${target.text}\n`;
        if (target.selector) targetInfo += `- 选择器: \`${target.selector}\`\n`;
        if (target.position) {
            targetInfo += `- 位置: X=${target.position.x}, Y=${target.position.y}\n`;
            targetInfo += `- 尺寸: ${target.position.width}×${target.position.height}\n`;
        }
        targetInfo += `\n`;
        
        return targetInfo;
    }

    // 生成截图Markdown
    generateScreenshotMarkdown(screenshotData, stepNumber) {
        // 如果是data URL，直接嵌入
        if (screenshotData.startsWith('data:image')) {
            return `**截图:**\n![步骤${stepNumber}截图](${screenshotData})\n\n`;
        }
        return '';
    }

    // 导出HTML
    async exportHTML(session, options) {
        let html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${this.escapeHtml(session.name)}</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            line-height: 1.6;
            color: #333;
            max-width: 1200px;
            margin: 0 auto;
            padding: 20px;
            background: #f8f9fa;
        }
        .header {
            background: white;
            padding: 30px;
            border-radius: 10px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            margin-bottom: 20px;
        }
        .session-title {
            font-size: 24px;
            font-weight: bold;
            color: #2c3e50;
            margin-bottom: 10px;
        }
        .metadata {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 10px;
            margin-top: 20px;
            font-size: 14px;
            color: #666;
        }
        .step {
            background: white;
            padding: 20px;
            border-radius: 8px;
            margin-bottom: 15px;
            box-shadow: 0 1px 5px rgba(0,0,0,0.1);
            border-left: 4px solid #3498db;
        }
        .step-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 10px;
        }
        .step-number {
            background: #3498db;
            color: white;
            padding: 4px 12px;
            border-radius: 20px;
            font-weight: bold;
            font-size: 14px;
        }
        .step-type {
            color: #2c3e50;
            font-weight: 600;
        }
        .step-time {
            color: #7f8c8d;
            font-size: 13px;
        }
        .step-description {
            margin: 10px 0;
            font-size: 16px;
        }
        .element-info {
            background: #f8f9fa;
            padding: 15px;
            border-radius: 6px;
            margin: 10px 0;
            font-size: 14px;
        }
        .element-info h4 {
            margin-top: 0;
            color: #2c3e50;
        }
        .element-details {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
            gap: 5px;
        }
        .screenshot {
            max-width: 100%;
            border: 1px solid #ddd;
            border-radius: 6px;
            margin: 10px 0;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        }
        .code-block {
            background: #2c3e50;
            color: #ecf0f1;
            padding: 15px;
            border-radius: 6px;
            font-family: 'Courier New', monospace;
            font-size: 13px;
            overflow-x: auto;
            margin: 10px 0;
        }
    </style>
</head>
<body>
    <div class="header">
        <h1 class="session-title">${this.escapeHtml(session.name)}</h1>
        ${this.generateMetadataHTML(session, options)}
    </div>
    
    <div class="steps-container">
        ${this.generateStepsHTML(session, options)}
    </div>
    
    <script>
        // 添加交互功能
        document.addEventListener('DOMContentLoaded', function() {
            // 点击截图可放大查看
            document.querySelectorAll('.screenshot').forEach(img => {
                img.addEventListener('click', function() {
                    const overlay = document.createElement('div');
                    overlay.style.cssText = \`
                        position: fixed;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        background: rgba(0,0,0,0.9);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        z-index: 10000;
                        cursor: pointer;
                    \`;
                    
                    const fullImg = document.createElement('img');
                    fullImg.src = this.src;
                    fullImg.style.cssText = \`
                        max-width: 90%;
                        max-height: 90%;
                        object-fit: contain;
                    \`;
                    
                    overlay.appendChild(fullImg);
                    overlay.addEventListener('click', () => overlay.remove());
                    document.body.appendChild(overlay);
                });
            });
            
            // 复制代码块
            document.querySelectorAll('.code-block').forEach(block => {
                const copyBtn = document.createElement('button');
                copyBtn.textContent = '复制';
                copyBtn.style.cssText = \`
                    position: absolute;
                    top: 5px;
                    right: 5px;
                    background: #3498db;
                    color: white;
                    border: none;
                    padding: 4px 8px;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 12px;
                \`;
                copyBtn.addEventListener('click', () => {
                    const text = block.textContent;
                    navigator.clipboard.writeText(text).then(() => {
                        copyBtn.textContent = '已复制';
                        setTimeout(() => copyBtn.textContent = '复制', 2000);
                    });
                });
                block.style.position = 'relative';
                block.appendChild(copyBtn);
            });
        });
    </script>
</body>
</html>`;

        return {
            content: html,
            filename: `${this.sanitizeFilename(session.name)}.html`,
            mimeType: 'text/html'
        };
    }

    // 生成HTML元数据
    generateMetadataHTML(session, options) {
        if (options.includeMetadata === false) return '';
        
        let metadata = '<div class="metadata">';
        
        metadata += `<div><strong>录制时间:</strong> ${new Date(session.startTime).toLocaleString()}</div>`;
        if (session.endTime) {
            metadata += `<div><strong>结束时间:</strong> ${new Date(session.endTime).toLocaleString()}</div>`;
            const duration = Math.round(session.duration / 1000);
            metadata += `<div><strong>持续时间:</strong> ${this.formatDuration(duration)}</div>`;
        }
        metadata += `<div><strong>总步骤数:</strong> ${session.totalSteps || session.steps.length}</div>`;
        metadata += `<div><strong>页面URL:</strong><br><small>${session.url}</small></div>`;
        metadata += `<div><strong>页面标题:</strong><br><small>${this.escapeHtml(session.title)}</small></div>`;
        
        metadata += '</div>';
        return metadata;
    }

    // 生成HTML步骤
    generateStepsHTML(session, options) {
        return session.steps.map((step, index) => {
            let stepHTML = `<div class="step">
                <div class="step-header">
                    <div>
                        <span class="step-number">步骤 ${index + 1}</span>
                        <span class="step-type">${this.escapeHtml(step.type)}</span>
                    </div>
                    <div class="step-time">${step.timestamp.toLocaleTimeString()}</div>
                </div>
                <div class="step-description">${this.escapeHtml(step.description)}</div>`;
            
            // 元素信息
            if (step.data?.target) {
                stepHTML += this.generateTargetHTML(step.data.target);
            }
            
            // 事件详情
            if (step.data?.details) {
                stepHTML += `<div class="code-block">${JSON.stringify(step.data.details, null, 2)}</div>`;
            }
            
            // 截图
            if (options.includeScreenshots !== false && step.data?.screenshot) {
                stepHTML += `<img src="${step.data.screenshot}" class="screenshot" alt="步骤${index + 1}截图">`;
            }
            
            stepHTML += '</div>';
            return stepHTML;
        }).join('\n');
    }

    // 生成HTML目标元素
    generateTargetHTML(target) {
        let html = `<div class="element-info">
            <h4>元素信息</h4>
            <div class="element-details">`;
        
        html += `<div><strong>标签:</strong> ${this.escapeHtml(target.tagName)}</div>`;
        if (target.id) html += `<div><strong>ID:</strong> ${this.escapeHtml(target.id)}</div>`;
        if (target.className) html += `<div><strong>类名:</strong> ${this.escapeHtml(target.className)}</div>`;
        if (target.name) html += `<div><strong>名称:</strong> ${this.escapeHtml(target.name)}</div>`;
        if (target.type) html += `<div><strong>类型:</strong> ${this.escapeHtml(target.type)}</div>`;
        if (target.value) html += `<div><strong>值:</strong> ${this.escapeHtml(target.value)}</div>`;
        if (target.text) html += `<div><strong>文本:</strong> ${this.escapeHtml(target.text)}</div>`;
        if (target.selector) html += `<div><strong>选择器:</strong> <code>${this.escapeHtml(target.selector)}</code></div>`;
        if (target.position) {
            html += `<div><strong>位置:</strong> X=${target.position.x}, Y=${target.position.y}</div>`;
            html += `<div><strong>尺寸:</strong> ${target.position.width}×${target.position.height}</div>`;
        }
        
        html += '</div></div>';
        return html;
    }

    // 导出PDF
    async exportPDF(session, options) {
        try {
            // 这里使用PDF库生成PDF
            // 由于PDF生成较复杂，这里返回一个简化版本
            // 实际实现需要使用pdf-lib等库
            
            const htmlContent = await this.exportHTML(session, options);
            const pdfContent = await this.generatePDFFromHTML(htmlContent.content);
            
            return {
                content: pdfContent,
                filename: `${this.sanitizeFilename(session.name)}.pdf`,
                mimeType: 'application/pdf'
            };
        } catch (error) {
            // 如果PDF生成失败，返回错误信息
            throw new Error('PDF生成失败: ' + error.message);
        }
    }

    // 从HTML生成PDF（简化版）
    async generatePDFFromHTML(htmlContent) {
        // 这里应该使用pdf-lib或jsPDF等库
        // 由于复杂性，这里返回一个占位符
        // 实际项目中需要实现完整的PDF生成逻辑
        
        return new Blob([htmlContent], { type: 'application/pdf' });
    }

    // 导出Word
    async exportWord(session, options) {
        try {
            // 这里使用docx库生成Word文档
            // 由于复杂性，这里返回一个简化版本
            
            const docxContent = await this.generateDOCX(session, options);
            
            return {
                content: docxContent,
                filename: `${this.sanitizeFilename(session.name)}.docx`,
                mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            };
        } catch (error) {
            throw new Error('Word文档生成失败: ' + error.message);
        }
    }

    // 生成DOCX（简化版）
    async generateDOCX(session, options) {
        // 这里应该使用docx库
        // 实际项目中需要实现完整的Word生成逻辑
        
        // 暂时返回Markdown内容作为占位符
        const markdown = await this.exportMarkdown(session, options);
        return markdown.content;
    }

    // 辅助方法
    sanitizeFilename(filename) {
        return filename.replace(/[<>:"/\\|?*]+/g, '_').replace(/\s+/g, '_');
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    formatDuration(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;
        
        const parts = [];
        if (hours > 0) parts.push(`${hours}小时`);
        if (minutes > 0) parts.push(`${minutes}分钟`);
        if (secs > 0 || parts.length === 0) parts.push(`${secs}秒`);
        
        return parts.join(' ');
    }
}