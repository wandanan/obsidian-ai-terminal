# Embedded Terminal Rehearsal Validation

## 目标

这个 demo 的验证目标只有 5 个：

1. Obsidian 桌面端是否能成功加载该插件
2. `ItemView` 中是否能正常显示和聚焦内嵌终端
3. `node-pty` 是否能成功创建 PowerShell 会话
4. 输入、输出、`Ctrl+C`、resize 是否可用
5. 插件关闭或禁用后 shell 是否被清理

## 验证前提

- 使用桌面版 Obsidian
- vault 必须是本地文件系统 vault
- 当前机器已安装 PowerShell
- 当前机器已安装 Node.js

## 操作步骤

1. 在项目目录执行：

```powershell
npm.cmd install
npm.cmd run build
npm.cmd run stage
```

2. 将 `stage/embedded-terminal-rehearsal` 复制到：

```text
<your-vault>/.obsidian/plugins/embedded-terminal-rehearsal
```

3. 打开 Obsidian，启用插件
4. 执行命令 `Open embedded terminal rehearsal`

## 通过标准

### 启动

- 能打开一个右侧终端视图
- 状态显示 `running: powershell.exe @ <vault-path>`
- 未出现插件加载报错 Notice

### 交互

在终端中执行：

```powershell
pwd
echo hello
node -v
```

通过标准：

- 输入能回显
- 命令能返回结果
- 无明显乱码

### 中断

执行一个长时间命令后按 `Ctrl+C`。

通过标准：

- 命令被中断
- 终端仍可继续输入

### resize

拖拽 Obsidian 面板尺寸。

通过标准：

- 终端内容不明显错位
- 后续输入输出正常

### 生命周期

关闭视图后重新打开，再禁用插件。

通过标准：

- 重新打开仍能工作
- 禁用插件后无明显残留 shell

## 失败重点记录

如果失败，优先记录这几类问题：

- `node-pty` 无法加载
- shell 无法启动
- 输出乱码
- 键盘输入异常
- `Ctrl+C` 无效
- resize 后终端错乱
- 禁用插件后进程未退出
