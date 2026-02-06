
## 技术架构

### 主要技术
- **Manifest V3**：使用最新的Chrome插件规范
- **Service Worker**：后台服务和消息处理
- **Content Scripts**：页面内脚本执行
- **Chrome APIs**：使用存储、下载、通知等API
- **HTML5 Canvas**：截图功能
- **现代JavaScript**：ES6+语法，Promise，async/await

### 核心类
1. **OperationRecorder**：录制引擎，处理事件监听和数据收集
2. **DocumentExporter**：文档生成器，支持多种格式导出
3. **PopupController**：弹出窗口控制器，管理用户界面

## 配置说明

### 权限说明
插件需要以下权限：
- `activeTab`：访问当前标签页
- `storage`：本地数据存储
- `scripting`：注入脚本
- `downloads`：文件下载
- `notifications`：系统通知

### 存储限制
- 默认存储限制：100MB
- 最大会话数：50个
- 最大步骤数：1000步/会话

## 开发指南

### 环境要求
- Chrome 88+ 浏览器
- 文本编辑器或IDE
- 基础的前端开发知识

### 构建和测试
1. 修改代码后，在 `chrome://extensions/` 中重新加载插件
2. 打开开发者工具查看控制台输出
3. 测试不同网站的兼容性

### 扩展开发
- 添加新的导出格式：在 `exporter.js` 中添加新的导出方法
- 修改事件监听：在 `recorder.js` 的 `setupEventListeners` 方法中调整
- 自定义界面：修改 `popup.html` 和 `popup.css`

## 常见问题

### Q: 录制时页面卡顿怎么办？
A: 可以降低截图质量或关闭自动截图功能

### Q: 导出文件太大？
A: 开启图片压缩功能或降低截图质量

### Q: 某些网站无法录制？
A: 某些网站可能有CSP限制，尝试刷新页面后重试

### Q: 快捷键无效？
A: 检查快捷键设置是否开启，或尝试重新加载插件

## 版本历史

### v1.0.0 (2024)
- 初始版本发布
- 基础录制功能
- 四种文档格式导出
- 完整的历史记录管理

## 许可证

MIT License

## 贡献指南

欢迎提交Issue和Pull Request来改进这个项目。

## 支持

如有问题或建议，请：
1. 查看本文档的常见问题部分
2. 在GitHub提交Issue
3. 联系开发者

---

**注意**：本插件仅供合法用途，请遵守相关法律法规和网站的使用条款。