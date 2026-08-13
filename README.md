# 自动关机

一个 Windows 桌面自动关机工具，使用 Electron + React + TypeScript 开发，样式使用 Less。

## 功能

- 倒计时定时：30 分钟到 8 小时的快捷选项，也支持自定义分钟数
- 指定时间：在设定的本地时间执行
- 关机 / 重启两种操作
- 一键取消，状态实时倒计时
- 最小化到系统托盘，关闭窗口后定时任务仍然保留
- 重启应用后自动恢复未过期的定时任务

## 技术栈

- Electron 43
- React 18 + TypeScript
- Vite 7
- Less
- electron-builder（Windows NSIS 安装包）

## 开发

```bash
npm install
npm run dev
```

`npm run dev` 会启动 Vite 开发服务器并打开 Electron 窗口，渲染层地址为 `http://127.0.0.1:5173`。

## 检查与构建

```bash
npm run typecheck
npm test
npm run build
npm run dist
```

- `npm run typecheck`：TypeScript 类型检查
- `npm test`：运行 Node 内置测试（通过 tsx 加载 TypeScript 测试文件）
- `npm run build`：构建渲染层到 `dist/`
- `npm run dist`：生成 Windows 安装包到 `build-output/`

安装包路径：

```text
build-output/自动关机 Setup 1.0.0.exe
```

免安装版本位于：

```text
build-output/win-unpacked/自动关机.exe
```

## 实现说明

主进程通过 `C:\Windows\System32\shutdown.exe` 执行系统级定时：

- 定时关机：`shutdown /s /t <秒>`
- 定时重启：`shutdown /r /t <秒>`
- 取消：`shutdown /a`

应用退出或重启不会影响 Windows 已经接受的定时任务。当前安装包未配置应用图标和代码签名，首次运行可能出现 SmartScreen 提示。
